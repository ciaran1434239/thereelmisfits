// Local preview only: the stored verdict is historical, not a reference label.
export type RecoveryCase = {
  id: string;
  videoId: string;
  videoTitle: string;
  critic: string;
  creatorId: string;
  target: string;
  targetId: number | null;
  medium: string;
  season: number | null;
  episode: number | null;
  storedVerdict: "recommend" | "skip" | "neutral" | "unclear";
  reason: string;
};
export type RecoveryResult = {
  engine?: string;
  kind: "verified" | "held" | "error" | "missing";
  reason: string;
  result?: {
    recommend: boolean | null;
    isNeutral: boolean;
    snippet?: string | null;
  };
  inspection?: { scopeChanged?: boolean };
};
export type HumanJudgment = {
  verdict:
    | "recommend"
    | "skip"
    | "neutral"
    | "wrong_target"
    | "not_review"
    | "unclear";
  note: string;
  recordedBeforePreview: boolean;
  checkedAt: string;
};
export const BATCH_SIZE = 3;
export const CURRENT_RECOVERY_ENGINE = "review-engine-v7.2-scope-preview";
export const RECOVERY_REPORT_VERSION = "withheld-recovery-v1";
// Changed target/scope/source/old verdict invalidates a local preview.
export const recoveryKey = (r: RecoveryCase) =>
  JSON.stringify([
    r.id,
    r.videoId,
    r.creatorId,
    r.medium,
    r.targetId,
    r.season,
    r.episode,
    r.storedVerdict,
    r.reason,
  ]);
export const DEFAULT_RECOVERY_CHANNEL = "Double Toasted";

// Alternate the prior positive and negative verdicts. Unknowns come last.
// Neither the stored vote nor its polarity is a truth label.
export function orderedRecoveryCases(rows: RecoveryCase[]) {
  // The actual reported incidents first; alternate prior polarity even here.
  const priorities = [
    "Dune: Part Three",
    "The Hunger Games: Sunrise on the Reaping",
    "Werwulf",
    "The Debut",
  ];
  const rank = (r: RecoveryCase) =>
    priorities.includes(r.target)
      ? priorities.indexOf(r.target)
      : priorities.length;
  const sorted = [...rows].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      a.videoTitle.localeCompare(b.videoTitle) ||
      a.id.localeCompare(b.id),
  );
  const pos = sorted.filter((r) => r.storedVerdict === "recommend");
  const neg = sorted.filter((r) => r.storedVerdict === "skip");
  const other = sorted.filter(
    (r) => r.storedVerdict !== "recommend" && r.storedVerdict !== "skip",
  );
  const interleaved: RecoveryCase[] = [];
  for (let n = 0; n < Math.max(pos.length, neg.length); n++) {
    if (neg[n]) interleaved.push(neg[n]!);
    if (pos[n]) interleaved.push(pos[n]!);
  }
  return [...interleaved, ...other];
}
export function nextRecoveryBatch(
  rows: RecoveryCase[],
  results: Record<string, RecoveryResult>,
  retryFailures = false,
) {
  return orderedRecoveryCases(rows)
    .filter((r) => {
      const report = results[recoveryKey(r)];
      return retryFailures
        ? report?.kind === "missing" || report?.kind === "error"
        : !report;
    })
    .slice(0, BATCH_SIZE);
}
// A versioned retest replaces the current result only after a response arrives.
// Earlier results remain available for before/after comparison.
export function nextRecoveryRetestBatch(
  rows: RecoveryCase[],
  results: Record<string, RecoveryResult>,
) {
  return orderedRecoveryCases(rows)
    .filter((r) => {
      const report = results[recoveryKey(r)];
      return !!report && report.engine !== CURRENT_RECOVERY_ENGINE;
    })
    .slice(0, BATCH_SIZE);
}
export function currentRecoveryResults<T extends RecoveryResult>(
  results: Record<string, T>,
) {
  return Object.fromEntries(
    Object.entries(results).filter(
      ([, result]) => result.engine === CURRENT_RECOVERY_ENGINE,
    ),
  );
}

export function proposedVerdict(report: RecoveryResult | undefined) {
  if (
    report?.kind !== "verified" ||
    !report.result ||
    report.inspection?.scopeChanged
  )
    return null;
  return report.result.isNeutral
    ? "neutral"
    : report.result.recommend === true
      ? "recommend"
      : report.result.recommend === false
        ? "skip"
        : null;
}
export function recoverySummary(
  rows: RecoveryCase[],
  results: Record<string, RecoveryResult>,
  judgments: Record<string, HumanJudgment>,
) {
  const summary = {
    total: rows.length,
    checked: 0,
    eligibleBinary: 0,
    eligibleNeutral: 0,
    scopeCorrection: 0,
    held: 0,
    unavailable: 0,
    independentCompared: 0,
    independentAgreed: 0,
    independentDisagreed: 0,
    independentHeldEligible: 0,
    humanJudged: 0,
  };
  for (const row of rows) {
    const r = results[recoveryKey(row)],
      h = judgments[recoveryKey(row)],
      p = proposedVerdict(r);
    if (h) summary.humanJudged++;
    if (!r) continue;
    summary.checked++;
    if (r.kind === "verified" && r.inspection?.scopeChanged)
      summary.scopeCorrection++;
    else if (p === "neutral") summary.eligibleNeutral++;
    else if (p) summary.eligibleBinary++;
    else if (r.kind === "held") summary.held++;
    else summary.unavailable++;
    // Only a human judgment recorded before viewing candidate output is an
    // independent comparison. No performance number from historical votes.
    if (h?.recordedBeforePreview && p) {
      summary.independentCompared++;
      if (h.verdict === p) summary.independentAgreed++;
      else summary.independentDisagreed++;
    } else if (
      h?.recordedBeforePreview &&
      !p &&
      r.kind === "held" &&
      ["recommend", "skip", "neutral"].includes(h.verdict)
    ) {
      summary.independentHeldEligible++;
    }
  }
  return summary;
}
