// One search request per selected channel, never a source verdict. No automatic
// publication, no search-all-channels fanout or retry loop.
export const HISTORICAL_CHANNEL_LIMIT = 6;
export type HistoricalChannel = {
  id: string;
  name: string;
  youtube_channel_id: string;
};
export type HistoricalMovie = {
  id: number;
  title: string;
  release_date: string | null;
};
export type HistoricalCandidate = {
  creatorId: string;
  critic: string;
  videoId: string;
  title: string;
  publishedAt: string;
};
export const validChannel = (v: unknown): v is string =>
  typeof v === "string" && /^UC[\w-]{22}$/.test(v);
export const validMovieId = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v > 0;
export const validCreator = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
export function releaseWindow(day: string | null) {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const time = Date.parse(day + "T00:00:00Z");
  if (
    !Number.isFinite(time) ||
    new Date(time).toISOString().slice(0, 10) !== day
  )
    return null;
  return {
    after: new Date(time - 90 * 86400000).toISOString(),
    before: new Date(time + 365 * 86400000).toISOString(),
  };
}
export async function searchHistoricalFilm(
  movie: HistoricalMovie,
  channels: HistoricalChannel[],
  key: string,
  fetcher: typeof fetch = fetch,
) {
  if (
    !validMovieId(movie.id) ||
    !movie.title.trim() ||
    movie.title.length > 300 ||
    !key ||
    !channels.length ||
    channels.length > HISTORICAL_CHANNEL_LIMIT ||
    new Set(channels.map((c) => c.id)).size !== channels.length ||
    new Set(channels.map((c) => c.youtube_channel_id)).size !==
      channels.length ||
    !channels.every(
      (c) => validCreator(c.id) && validChannel(c.youtube_channel_id),
    )
  )
    throw Error("Invalid historical search");
  const candidates: HistoricalCandidate[] = [],
    searched: string[] = [],
    failed: { creatorId: string; reason: string }[] = [];
  const seen = new Set<string>();
  const window = releaseWindow(movie.release_date);
  for (const c of channels) {
    const query = new URLSearchParams({
      key,
      part: "snippet",
      type: "video",
      order: "relevance",
      maxResults: "10",
      channelId: c.youtube_channel_id,
      q: movie.title,
    });
    if (window) {
      query.set("publishedAfter", window.after);
      query.set("publishedBefore", window.before);
    }
    try {
      const result = await fetcher(
        "https://www.googleapis.com/youtube/v3/search?" + query,
        { cache: "no-store", signal: AbortSignal.timeout(10000) },
      );
      // A quota/auth/rate failure stops the pass, rather than issuing the rest.
      if (!result.ok) {
        const reason = [401, 403, 429].includes(result.status)
          ? "youtube_access_or_quota"
          : "youtube_search_unavailable";
        failed.push({ creatorId: c.id, reason });
        if (reason === "youtube_access_or_quota") break;
        continue;
      }
      const payload = await result.json();
      if (!Array.isArray(payload.items)) throw Error("Invalid results");
      searched.push(c.id);
      for (const item of payload.items) {
        const id = item?.id?.videoId,
          s = item?.snippet;
        if (
          typeof id !== "string" ||
          !/^[\w-]{11}$/.test(id) ||
          seen.has(id) ||
          s?.channelId !== c.youtube_channel_id ||
          typeof s.title !== "string" ||
          !s.title.trim() ||
          typeof s.publishedAt !== "string" ||
          !Number.isFinite(Date.parse(s.publishedAt))
        )
          continue;
        if (
          window &&
          (Date.parse(s.publishedAt) < Date.parse(window.after) ||
            Date.parse(s.publishedAt) >= Date.parse(window.before))
        )
          continue;
        seen.add(id);
        candidates.push({
          creatorId: c.id,
          critic: c.name,
          videoId: id,
          title: s.title.slice(0, 1000),
          publishedAt: s.publishedAt,
        });
      }
    } catch {
      failed.push({ creatorId: c.id, reason: "youtube_search_unavailable" });
    }
  }
  return {
    candidates,
    searched,
    failed,
    unsearched: channels
      .filter(
        (c) =>
          !searched.includes(c.id) && !failed.some((f) => f.creatorId === c.id),
      )
      .map((c) => c.id),
    window,
    requested: channels.length,
  };
}

// The requested catalogue ID is a constraint, never identity evidence.
export function matchesHistoricalTarget(
  movieId: number,
  target: {
    medium: string;
    id: number;
    season: number | null;
    episode?: number | null;
  },
) {
  return (
    target.medium === "movie" &&
    target.id === movieId &&
    target.season === null &&
    target.episode == null
  );
}
