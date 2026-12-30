import { distinctScored, tally } from "../data/critic-score.ts";

export type ScopedReview = {
  id: string | number;
  creator_id: string | null;
  recommend: boolean | null;
  posted_at: string | null;
  quality_status: string;
  season_number?: number | null;
  episode_number?: number | null;
  is_neutral?: boolean;
};

export function scopeKey(
  season?: number | null,
  episode?: number | null,
): string | null {
  if (season == null) return episode == null ? "series" : null;
  if (!Number.isInteger(season) || season < 1) return null;
  if (episode == null) return "s" + season;
  if (!Number.isInteger(episode) || episode < 1) return null;
  return "s" + season + "e" + episode;
}

export function scopeLabel(season?: number | null, episode?: number | null) {
  return season == null
    ? "Whole series"
    : episode == null
      ? "Season " + season
      : "Season " + season + ", episode " + episode;
}

export function verifiedNeutral(row: {
  quality_status: string;
  recommend: boolean | null;
  is_neutral?: boolean;
}) {
  return (
    row.quality_status === "verified" &&
    row.recommend === null &&
    row.is_neutral === true
  );
}

// The latest verified verdict per critic and exact target wins, including neutral.
// A neutral update is not a negative vote and cannot leave an older binary vote in place.
export function scopedReviews<T extends ScopedReview>(rows: T[], key: string) {
  const latest = new Map<string, T>();
  for (const row of rows) {
    if (
      row.quality_status !== "verified" ||
      scopeKey(row.season_number, row.episode_number) !== key ||
      !row.creator_id ||
      (typeof row.recommend !== "boolean" && !verifiedNeutral(row))
    )
      continue;
    const old = latest.get(row.creator_id);
    const date = Date.parse(row.posted_at ?? "") || 0;
    const oldDate = Date.parse(old?.posted_at ?? "") || 0;
    if (
      !old ||
      date > oldDate ||
      (date === oldDate && String(row.id) > String(old.id))
    )
      latest.set(row.creator_id, row);
  }
  const visible = [...latest.values()].sort(
    (a, b) =>
      (Date.parse(b.posted_at ?? "") || 0) -
      (Date.parse(a.posted_at ?? "") || 0),
  );
  const votes = distinctScored(visible, (r) => ({
    target: key,
    creator: r.creator_id,
  }));
  return {
    visible,
    neutral: visible.filter(verifiedNeutral).length,
    ...tally(votes),
  };
}
