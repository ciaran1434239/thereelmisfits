import { distinctScored, scorePercentage } from "./critic-score.ts";
export function verdictKicker(pct: number, count: number) {
  if (count < 5) return "Early verdicts";
  if (pct === 0) return "Not one like";
  if (pct < 40) return "Thumbs down";
  if (pct <= 60) return "Comments section broken";
  if (pct < 75) return "Thumbs up";
  if (pct < 100) return "Smash that like button";
  return "Zero dislikes";
}

export function headline(title: string, pct: number, count: number) {
  const kicker = verdictKicker(pct, count);
  if (count >= 5 && pct >= 40 && pct <= 60)
    return title + " breaks the comments section";
  if (count >= 5 && ((pct >= 1 && pct < 40) || (pct > 60 && pct < 75)))
    return kicker + " for " + title;
  return kicker + ": " + title;
}

export type Vote = {
  movie_id: number;
  posted_at: string | null;
  recommend: boolean | null;
  title: string;
  backdrop: string | null;
  creator?: {
    id: string;
    name: string;
    handle: string | null;
    avatarUrl: string | null;
  } | null;
  youtubeVideoId?: string | null;
  reviewId?: string;
};
export type Film = {
  id: number;
  title: string;
  backdrop: string | null;
  count: number;
  yes: number;
  month: number;
  recentCount: number;
  recentYes: number;
  recentPct: number;
  recentLatest: number;
  pct: number;
  latest: number;
};

export function summarize(votes: Vote[], now: number) {
  const films = new Map<number, Film>();
  const scored = distinctScored(
    votes.map((v, i) => ({ ...v, id: v.reviewId ?? String(i) })),
    (v) => ({
      target: String(v.movie_id),
      creator: v.creator === undefined ? "synthetic:" + v.id : v.creator?.id,
    }),
  );
  for (const v of scored) {
    const f = films.get(v.movie_id) ?? {
      id: v.movie_id,
      title: v.title,
      backdrop: v.backdrop,
      count: 0,
      yes: 0,
      month: 0,
      recentCount: 0,
      recentYes: 0,
      recentPct: 0,
      recentLatest: 0,
      pct: 0,
      latest: 0,
    };
    const date = Date.parse(v.posted_at ?? "") || 0;
    f.latest = Math.max(date, f.latest);
    if (date >= now - 30 * 86400000 && date <= now) f.month++;
    if (date >= now - 90 * 86400000 && date <= now) {
      f.recentCount++;
      if (v.recommend) f.recentYes++;
      f.recentLatest = Math.max(date, f.recentLatest);
    }
    f.count++;
    if (v.recommend) f.yes++;
    films.set(f.id, f);
  }
  for (const f of films.values()) {
    f.pct =
      scorePercentage(f.yes, f.count) ?? Math.round((100 * f.yes) / f.count);
    f.recentPct = f.recentCount
      ? Math.round((100 * f.recentYes) / f.recentCount)
      : 0;
  }
  return [...films.values()].sort((a, b) => b.latest - a.latest || a.id - b.id);
}

export function rankFilmCharts(films: Film[]) {
  const popular = films
    .filter((f) => f.month > 0)
    .sort((a, b) => b.month - a.month || b.latest - a.latest || a.id - b.id);
  const best = films
    .filter((f) => f.recentCount >= 5 && f.recentPct >= 70)
    .sort(
      (a, b) =>
        b.recentPct - a.recentPct ||
        b.recentCount - a.recentCount ||
        b.recentLatest - a.recentLatest ||
        a.id - b.id,
    );
  return { popular, best };
}

export function charts(films: Film[], pin?: number) {
  const { popular, best: rankedBest } = rankFilmCharts(films);
  const best = rankedBest.slice(0, 5);
  const debate = (f: Film) => f.count >= 5 && f.yes > 0 && f.yes < f.count;
  const hero =
    films.find((f) => f.id === pin) ??
    popular.find(debate) ??
    popular.find((f) => f.count >= 5) ??
    films.find(debate) ??
    popular[0] ??
    films[0];
  const clash = films
    .filter(
      (f) => f.id !== hero?.id && f.count >= 5 && f.pct >= 40 && f.pct <= 60,
    )
    .sort(
      (a, b) =>
        b.month - a.month ||
        Math.abs(a.pct - 50) - Math.abs(b.pct - 50) ||
        b.count - a.count,
    );
  const excluded = new Set(
    [hero, ...best, ...clash.slice(0, 3)].map((f) => f?.id),
  );
  const picks = films.filter(
    (f) => !excluded.has(f.id) && f.count >= 5 && f.pct >= 75,
  );
  return { popular: popular.slice(0, 5), best, hero, clash, picks };
}

export function videoId(id: string | null) {
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

// Rank existing excerpts without rewriting a critic's words or changing the verdict.
export function excerptScore(text: string | null, recommend?: boolean) {
  if (
    !text ||
    text.length < 18 ||
    /https?:|subscribe|patreon|^#|sponsored by/i.test(text)
  )
    return 0;
  if (/^I did enjoy myself[.!]? I had a good time[.!]?$/i.test(text.trim()))
    return 0;
  const base =
    (text.length <= 165 ? 3 : 1) +
    (/\b(performance|ending|action|script|cast|pacing|story|best|worst|brilliant|hilarious|thrilling|awful|spectacular|disaster|funniest|fantastic|loved|hated)\b/i.test(
      text,
    )
      ? 4
      : 0) +
    (text.length >= 45 ? 1 : 0);
  if (!recommend) return base;
  // Favor clear, unqualified praise on the positive side of the debate.
  // Keep the original excerpt and the negative-side ranking unchanged.
  const enthusiastic =
    /\b(finest|in awe|incredible achievement|extraordinary|phenomenal|extremely happy|masterpiece|absolutely loved|magnificent|outstanding|brilliant)\b/i.test(
      text,
    );
  const qualified =
    /\b(but|however|although|weakest|least favorite|least favourite|not perfect|disappoint\w*|flaws?|problems?|issues?)\b/i.test(
      text,
    );
  return Math.max(
    1,
    base +
      (enthusiastic ? 8 : 0) -
      (qualified ? 8 : 0) +
      (text.length <= 115 ? 2 : 0) +
      (/\bin awe\b/i.test(text) ? 2 : 0),
  );
}

export function hiddenGems(films: Film[], used: Set<number>, limit = 4) {
  return films
    .filter(
      (f) => !used.has(f.id) && f.count >= 5 && f.count <= 10 && f.pct >= 80,
    )
    .sort((a, b) => b.pct - a.pct || b.count - a.count || b.latest - a.latest)
    .slice(0, limit);
}
export function criticallyPanned(films: Film[], used: Set<number>, limit = 4) {
  return films
    .filter((f) => !used.has(f.id) && f.recentCount >= 5 && f.recentPct < 40)
    .sort(
      (a, b) =>
        a.recentPct - b.recentPct ||
        b.recentCount - a.recentCount ||
        b.recentLatest - a.recentLatest,
    )
    .slice(0, limit);
}
