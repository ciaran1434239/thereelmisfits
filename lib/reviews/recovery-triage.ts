import type { RecoveryCase, RecoveryResult } from "./recovery-queue.ts";

export const recoveryLanes = [
  ["identity", "Title or scope"],
  ["verdict", "Verdict or attribution"],
  ["source", "Source unavailable"],
  ["not-review", "Possibly not a review"],
  ["other", "Other / needs inspection"],
] as const;
export type RecoveryLane = (typeof recoveryLanes)[number][0];

// Operational routing based on recorded reasons, never a truth label or a
// permission to restore. A fresh diagnostic supersedes the older reason.
export function recoveryLane(
  row: Pick<RecoveryCase, "reason">,
  latest?: RecoveryResult,
): RecoveryLane {
  const reason = (
    latest?.kind === "verified" ? row.reason : (latest?.reason ?? row.reason)
  )
    .toLowerCase()
    .replaceAll("_", " ");
  if (
    /caption|transcript|thumbnail unavailable|video metadata unavailable|provider|rate limit|timeout|extraction unavailable|verification unavailable/.test(
      reason,
    )
  )
    return "source";
  if (
    /not a confirmed review|not a review|multi.topic|multi.title|multi.review|review collection|source topic does not establish|trailer|commentary/.test(
      reason,
    )
  )
    return "not-review";
  if (
    /identity|wrong (?:title|target|release|season|episode)|mismatch|attached to|scope|catalogue|film tv|rematch|version|reassigned|quote assesses|renewal/.test(
      reason,
    )
  )
    return "identity";
  if (
    /verdict|rating|matinee|neutral|lukewarm|recommendation|panel|second.hand|attribution|reviewer|audience conditional|quote/.test(
      reason,
    )
  )
    return "verdict";
  return "other";
}
