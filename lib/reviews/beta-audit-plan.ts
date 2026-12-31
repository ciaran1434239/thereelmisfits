import { distinctScored } from "../data/critic-score.ts";
import { excerptScore, videoId } from "../data/home-rules.ts";
import { displayQuote } from "../data/review-integrity.ts";

type Film = { id: number; title: string };
export function betaAuditFilms(charts: {
  hero?: Film;
  popular: Film[];
  clash: Film[];
  best: Film[];
}) {
  const unique = new Map<number, Film>();
  for (const film of [
    charts.hero,
    ...charts.popular.slice(0, 5),
    ...charts.clash.slice(0, 3),
    ...charts.best.slice(0, 5),
  ]) {
    if (film && !unique.has(film.id)) unique.set(film.id, film);
  }
  return [...unique.values()];
}
type Row = {
  id: string;
  movie_id: number;
  creator_id: string | null;
  youtube_video_id: string | null;
  posted_at: string | null;
  recommend: boolean | null;
  quality_status: string;
  is_manual_override: boolean | null;
  snippet: string | null;
};
function rank(r: Row) {
  return (
    excerptScore(
      displayQuote(r.snippet, r.recommend, 180),
      r.recommend ?? undefined,
    ) + (videoId(r.youtube_video_id) ? 2 : 0)
  );
}
export function betaAuditPlan<T extends Row>(
  films: Film[],
  rows: T[],
  limit = 24,
) {
  const ids = new Set(films.map((f) => f.id));
  const distinct = distinctScored(
    rows.filter(
      (r) =>
        ids.has(r.movie_id) &&
        ["legacy", "verified"].includes(r.quality_status),
    ),
    (r) => ({ target: String(r.movie_id), creator: r.creator_id }),
  );
  const queues = films.map((f) => {
    const voters = distinct.filter((r) => r.movie_id === f.id);
    // Match the homepage's quote ranking within each vote direction.
    const ordered = voters
      .filter(
        (r) =>
          r.quality_status === "legacy" &&
          r.is_manual_override === false &&
          videoId(r.youtube_video_id),
      )
      .sort(
        (a, b) =>
          rank(b) - rank(a) ||
          (Date.parse(b.posted_at ?? "") || 0) -
            (Date.parse(a.posted_at ?? "") || 0) ||
          a.id.localeCompare(b.id),
      );
    const yes = ordered.filter((r) => r.recommend === true),
      no = ordered.filter((r) => r.recommend === false);
    const queue: T[] = [];
    while (yes.length || no.length) {
      const a = yes.shift(),
        b = no.shift();
      if (a) queue.push(a);
      if (b) queue.push(b);
    }
    return {
      film: f,
      legacyVotes: voters.filter((r) => r.quality_status === "legacy").length,
      verifiedVotes: voters.filter((r) => r.quality_status === "verified")
        .length,
      queue,
    };
  });
  const selected: T[] = [];
  const seen = new Set<string>();
  const add = (r: T | undefined) => {
    if (
      r?.youtube_video_id &&
      !seen.has(r.youtube_video_id) &&
      selected.length < Math.max(0, Math.min(24, Math.floor(limit)))
    ) {
      seen.add(r.youtube_video_id);
      selected.push(r);
    }
  };
  // First pass: both sides of each visible film, not twenty votes from one movie.
  for (const q of queues) {
    add(q.queue.shift());
    add(q.queue.shift());
  }
  // Remaining capacity rotates through titles rather than favouring polarity.
  while (
    queues.some((q) => q.queue.length) &&
    selected.length < Math.max(0, Math.min(24, Math.floor(limit)))
  )
    for (const q of queues) add(q.queue.shift());
  return {
    films: queues.map(({ film, legacyVotes, verifiedVotes }) => ({
      ...film,
      legacyVotes,
      verifiedVotes,
    })),
    selected,
  };
}
