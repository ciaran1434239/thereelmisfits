import { distinctScored } from "./critic-score.ts";
import type { Vote } from "./home-rules";

export const CRITIC_MINIMUM = 20;
const WINDOW_MS = 90 * 86400000;
export type Critic = NonNullable<Vote["creator"]> & {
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
    const date = Date.parse(v.posted_at ?? "");
    if (Number.isFinite(date) && date <= now) {
      if (date >= now - WINDOW_MS) c.recent++;
      const reviewId = v.reviewId ?? "";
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
    add(lowest, "Hardest to please");
    add(highest, "Most generous");
  }
  if (activity.length > 1) add(activity[0], "Most active lately");
  for (const c of activity) add(c, null);
  return selected;
}

export function weeklyCriticPicks(
  votes: Vote[],
  now: number,
  excluded: Set<number>,
) {
  // A critic who later changes their verdict should not still have the old
  // recommendation displayed as a current pick.
  const currentVotes = distinctScored(
    votes.map((v, i) => ({ ...v, id: v.reviewId ?? String(i) })),
    (v) => ({
      target: String(v.movie_id),
      creator: v.creator?.id,
    }),
  );
  const active = summarizeCritics(currentVotes, now).filter(
    (c) => c.count >= CRITIC_MINIMUM && c.recent > 0,
  );
  const candidates = active
    .map((critic) => {
      const recent = currentVotes
        .filter(
          (v) =>
            v.creator?.id === critic.id &&
            v.recommend === true &&
            !excluded.has(v.movie_id) &&
            Date.parse(v.posted_at ?? "") >= now - WINDOW_MS &&
            Date.parse(v.posted_at ?? "") <= now,
        )
        .sort(
          (a, b) =>
            Date.parse(b.posted_at ?? "") - Date.parse(a.posted_at ?? "") ||
            a.movie_id - b.movie_id,
        );
      const picks = recent
        .filter(
          (v, i) =>
            recent.findIndex((other) => other.movie_id === v.movie_id) === i,
        )
        .slice(0, 3);
      return { critic, picks };
    })
    .filter((c) => c.picks.length >= 3)
    .sort((a, b) => a.critic.id.localeCompare(b.critic.id));
  const week = Math.floor((now + 3 * 86400000) / (7 * 86400000)); // UTC Monday
  // Lead launch week with a recognizable eligible channel, then rotate.
  const launch = Math.floor(
    (Date.parse("2026-12-30") + 3 * 86400000) / (7 * 86400000),
  );
  const preferred = [
    "jeremyjahns",
    "thecriticaldrinker",
    "danmurrell",
    "seanchandler",
    "seanchandlertalksabout",
    "nerdrotic",
  ];
  const first = preferred
    .map((handle) =>
      candidates.findIndex(
        (c) => c.critic.handle?.toLowerCase().replace(/^@/, "") === handle,
      ),
    )
    .find((i) => i >= 0);
  const index = first ?? 0;
  const offset =
    (((week - launch) % candidates.length) + candidates.length) %
    candidates.length;
  return candidates.length
    ? (candidates[(index + offset) % candidates.length] ?? null)
    : null;
}
