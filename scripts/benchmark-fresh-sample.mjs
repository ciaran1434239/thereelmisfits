// A private, repeatable holdout sample drawn from existing review metadata.
// Never uses stored scores, snippets or model output to select the sample.
import { createHash } from "node:crypto";
export const COHORT = "fresh-v5";
export const PER_KIND = 25;
const rank = (v) =>
  createHash("sha256")
    .update(COHORT + ":" + v)
    .digest("hex");
const relation = (r) => (Array.isArray(r) ? r[0] : r);
export function selectFreshSample(rows, excluded) {
  const seen = new Set(excluded);
  const groups = { movie: new Map(), tv: new Map() };
  for (const r of [...rows].sort((a, b) =>
    rank(a.youtube_video_id ?? "").localeCompare(
      rank(b.youtube_video_id ?? ""),
    ),
  )) {
    if (
      !/^[\w-]{11}$/.test(r.youtube_video_id) ||
      seen.has(r.youtube_video_id) ||
      r.game_id != null ||
      (r.movie_id != null) === (r.show_id != null)
    )
      continue;
    const kind = r.movie_id != null ? "movie" : "tv";
    const target = relation(kind === "movie" ? r.movies : r.shows);
    const creator = relation(r.creators);
    if (!target?.title || !creator?.youtube_channel_id || !r.id) continue;
    if (!groups[kind].has(creator.youtube_channel_id))
      groups[kind].set(creator.youtube_channel_id, []);
    groups[kind].get(creator.youtube_channel_id).push({
      id: r.id,
      youtube_video_id: r.youtube_video_id,
      video: r.title ?? "",
      matched_title: target.title,
      kind,
      storedId: kind === "movie" ? r.movie_id : r.show_id,
      storedSeason: kind === "tv" ? (r.season_number ?? null) : null,
      storedReleaseDate:
        kind === "movie" ? target.release_date : target.first_air_date,
      critic: creator.name,
      storedChannelId: creator.youtube_channel_id,
      cohort: COHORT,
    });
    seen.add(r.youtube_video_id);
  }
  // Round-robin channels in a fixed order; at most 140 candidates per medium.
  const ordered = Object.fromEntries(
    Object.entries(groups).map(([kind, channels]) => {
      const queues = [...channels.entries()]
        .sort(([a], [b]) => rank(a).localeCompare(rank(b)))
        .map(([, q]) => q);
      const result = [];
      while (result.length < 140 && queues.some((q) => q.length)) {
        for (const q of queues) {
          if (result.length === 140) break;
          if (q.length) result.push(q.shift());
        }
      }
      return [kind, result];
    }),
  );
  if (ordered.movie.length < PER_KIND || ordered.tv.length < PER_KIND)
    throw Error(
      "Insufficient unseen movie or TV reviews to build a balanced holdout.",
    );
  const sample = [];
  for (let i = 0; i < Math.max(ordered.movie.length, ordered.tv.length); i++) {
    for (const kind of ["movie", "tv"]) {
      if (ordered[kind][i])
        sample.push({
          ...ordered[kind][i],
          slot: i < PER_KIND ? "primary" : "reserve",
        });
    }
  }
  return sample;
}
export async function freshSampleFromDatabase(previousSample) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw Error(
      "Configure the site's Supabase URL and server-only service role key in .env.local.",
    );
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const rows = [];
  // Read only. Do not fetch stored verdict labels and the private server key is necessary to sample the entire catalogue after lockdown.
  for (let offset = 0; offset < 20000; offset += 500) {
    const { data, error } = await client
      .from("reviews")
      .select(
        "id,youtube_video_id,title,movie_id,show_id,season_number,game_id,movies(title,release_date),shows(title,first_air_date),creators(name,youtube_channel_id)",
      )
      .order("id", { ascending: true })
      .range(offset, offset + 499);
    if (error)
      throw Error(
        "Unable to read fresh review metadata with the existing site key: " +
          error.message,
      );
    rows.push(...data);
    if (data.length < 500)
      return selectFreshSample(
        rows,
        previousSample.map((r) => r.youtube_video_id),
      );
  }
  throw Error(
    "Review catalogue exceeds the bounded sample query; no partial sample was selected.",
  );
}
