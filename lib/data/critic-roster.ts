import type { Vote } from './home-rules';

export const CRITIC_MINIMUM = 20;
const WINDOW_MS = 90 * 86400000;
export type Critic = NonNullable<Vote['creator']> & {
  count: number;
  yes: number;
  pct: number;
  recent: number;
  latest: {
    date: number;
    reviewId: string;
    movieId: number;
    movieTitle: string;
    recommend: boolean;
    youtubeVideoId: string | null;
  } | null;
};
export type FeaturedCritic = Critic & { tag: string | null };

// Rates include all scored film reviews on this site, not every video on the channel.
export function summarizeCritics(votes: Vote[], now: number): Critic[] {
  const critics = new Map<string, Critic>();
  for (const v of votes) {
    if (v.recommend == null || !v.creator?.id || !v.creator.name) continue;
    const c = critics.get(v.creator.id) ?? {
      ...v.creator,
      count: 0,
      yes: 0,
      pct: 0,
      recent: 0,
      latest: null,
    };
    c.count++;
    if (v.recommend) c.yes++;
    const date = Date.parse(v.posted_at ?? '');
    if (Number.isFinite(date) && date <= now) {
      if (date >= now - WINDOW_MS) c.recent++;
      const reviewId = v.reviewId ?? '';
      if (
        !c.latest ||
        date > c.latest.date ||
        (date === c.latest.date && reviewId > c.latest.reviewId)
      ) {
        c.latest = {
          date,
          reviewId,
          movieId: v.movie_id,
          movieTitle: v.title,
          recommend: v.recommend,
          youtubeVideoId: v.youtubeVideoId ?? null,
        };
      }
    }
    critics.set(c.id, c);
  }
  for (const c of critics.values()) c.pct = Math.round((100 * c.yes) / c.count);
  return [...critics.values()];
}

export function selectCritics(critics: Critic[], limit = 6): FeaturedCritic[] {
  const active = critics.filter(
    (c) => c.count >= CRITIC_MINIMUM && c.recent > 0 && c.latest,
  );
  const recentOrder = (a: Critic, b: Critic) =>
    b.recent - a.recent || b.count - a.count || a.id.localeCompare(b.id);
  const activity = [...active].sort(recentOrder);
  // Compare exact rates before rounding; larger samples resolve ties.
  const lowest = [...active].sort(
    (a, b) =>
      a.yes / a.count - b.yes / b.count ||
      b.count - a.count ||
      recentOrder(a, b),
  )[0];
  const highest = [...active].sort(
    (a, b) =>
      b.yes / b.count - a.yes / a.count ||
      b.count - a.count ||
      recentOrder(a, b),
  )[0];
  const selected: FeaturedCritic[] = [];
  const add = (c: Critic | undefined, tag: string | null) => {
    if (
      c &&
      selected.length < limit &&
      !selected.some((item) => item.id === c.id)
    )
      selected.push({ ...c, tag });
  };
  // Don't award superlatives when there is no real comparison.
  if (
    lowest &&
    highest &&
    lowest.yes * highest.count !== highest.yes * lowest.count
  ) {
    add(lowest, 'Hardest to please');
    add(highest, 'Most generous');
  }
  if (activity.length > 1) add(activity[0], 'Most active lately');
  for (const c of activity) add(c, c.recent >= 20 ? 'Frequent reviewer' : null);
  return selected;
}
