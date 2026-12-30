import { MIN_REVIEWS_FOR_VERDICT } from "../utils/consensus-config.ts";

export function scorePercentage(yes: number, total: number): number | null {
  return Number.isInteger(yes) &&
    Number.isInteger(total) &&
    yes >= 0 &&
    yes <= total &&
    total >= MIN_REVIEWS_FOR_VERDICT
    ? Math.round((100 * yes) / total)
    : null;
}

type ScoreRow = {
  recommend: boolean | null;
  posted_at: string | null;
  id?: string | number;
};
type Identity = { creator: string | null | undefined; target: string };
// Group within a single target (film, exact season, or whole series).
// Latest eligible binary review wins; an unscored row is never a negative vote.
export function distinctScored<T extends ScoreRow>(
  rows: T[],
  identity: (row: T) => Identity,
): T[] {
  const selected = new Map<string, T>();
  for (const row of rows) {
    if (typeof row.recommend !== "boolean") continue;
    const { creator, target } = identity(row);
    if (!creator || !target) continue;
    const key = JSON.stringify([target, creator]);
    const old = selected.get(key);
    const date = Date.parse(row.posted_at ?? "") || 0;
    const oldDate = Date.parse(old?.posted_at ?? "") || 0;
    if (
      !old ||
      date > oldDate ||
      (date === oldDate && String(row.id ?? "") > String(old.id ?? ""))
    )
      selected.set(key, row);
  }
  return [...selected.values()];
}

export function tally<T extends ScoreRow>(votes: T[]) {
  const yes = votes.filter((r) => r.recommend === true).length;
  const no = votes.filter((r) => r.recommend === false).length;
  return { yes, no, total: yes + no, pct: scorePercentage(yes, yes + no) };
}
