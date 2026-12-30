import { distinctScored } from "./critic-score";
import {
  PUBLIC_QUALITY_STATUSES,
  displayQuote,
} from "@/lib/data/review-integrity";
import { supabase } from "@/lib/supabase";
import { charts, excerptScore, videoId } from "./home-rules";
import { mapRow, type VerdictItem } from "./verdicts-feed";

export { getCatalogue } from "./film-catalogue";
import { getCatalogue } from "./film-catalogue";

export async function getHomeCharts() {
  const [{ films, critics, votes }, { data: pin }] = await Promise.all([
    getCatalogue(),
    supabase
      .from("editorial_pins")
      .select("movie_id,pinned_until")
      .maybeSingle(),
  ]);
  const active =
    pin?.pinned_until && Date.parse(pin.pinned_until) > Date.now()
      ? pin.movie_id
      : undefined;
  return { films, critics, votes, ...charts(films, active) };
}

export async function takes(id: number) {
  const { data, error } = await supabase
    .from("reviews")
    .select(
      "id,youtube_video_id,posted_at,snippet,verdict_short,score,recommend,movie_id,movies(id,title,backdrop_path),creators(id,name,handle,avatar_url)",
    )
    .in("quality_status", PUBLIC_QUALITY_STATUSES)
    .eq("movie_id", id)
    .not("recommend", "is", null)
    .order("posted_at", { ascending: false, nullsFirst: false });
  if (error) throw error;
  const selected = distinctScored(data, (r) => ({
    target: String(id),
    creator: (Array.isArray(r.creators) ? r.creators[0] : r.creators)?.id,
  }));
  const rows: VerdictItem[] = selected.map(mapRow).filter((r) => !!r.creatorId);
  const rank = (r: VerdictItem) =>
    excerptScore(displayQuote(r.snippet, r.recommend, 180), r.recommend) +
    (videoId(r.youtubeVideoId) ? 2 : 0);
  rows.sort((a, b) => rank(b) - rank(a));
  const first = rows.find((r) => r.recommend) ?? rows[0];
  if (!first) return [];
  const others = rows.filter((r) => r.creatorId !== first.creatorId);
  const second =
    others.find((r) => r.recommend !== first.recommend) ?? others[0];
  return second ? [first, second] : [first];
}
