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
  inspection?: { scopeChanged?: boolean; targetChanged?: boolean };
  captionCache?: { status: string };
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
export const REFINEMENT_ENGINE = "review-engine-v7.4-refinement-preview";
export const REMATCH_ENGINE = "review-engine-v7.3-rematch-preview";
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
    report.inspection?.scopeChanged ||
    report.inspection?.targetChanged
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
    targetCorrection: 0,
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
    if (r.kind === "verified" && r.inspection?.targetChanged)
      summary.targetCorrection++;
    else if (r.kind === "verified" && r.inspection?.scopeChanged)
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

// A small, balanced second-stage sample, not a random accuracy benchmark.
// Round-robin across other critics; prefer a different historical polarity
// in each round. Only untouched sources, so no repeat AI spend.
export function crossCriticSample(
  rows: RecoveryCase[],
  results: Record<string, RecoveryResult>,
) {
  const groups = new Map<string, RecoveryCase[]>();
  const seenVideos = new Set(
    rows.filter((r) => results[recoveryKey(r)]).map((r) => r.videoId),
  );
  for (const row of orderedRecoveryCases(rows)) {
    if (
      row.critic === DEFAULT_RECOVERY_CHANNEL ||
      results[recoveryKey(row)] ||
      seenVideos.has(row.videoId)
    )
      continue;
    const group = groups.get(row.creatorId || row.critic) ?? [];
    group.push(row);
    groups.set(row.creatorId || row.critic, group);
  }
  const picked: RecoveryCase[] = [];
  const queues = [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, group]) => group);
  for (let round = 0; round < 2; round++) {
    for (const queue of queues) {
      const remaining = queue.filter((r) => !seenVideos.has(r.videoId));
      if (!remaining.length) continue;
      const previous = picked.find(
        (r) =>
          (r.creatorId || r.critic) ===
          (remaining[0]!.creatorId || remaining[0]!.critic),
      );
      const desired = previous
        ? previous.storedVerdict === "skip"
          ? "recommend"
          : "skip"
        : picked.length % 2 === 0
          ? "skip"
          : "recommend";
      const choice =
        remaining.find((r) => r.storedVerdict === desired) ?? remaining[0]!;
      picked.push(choice);
      seenVideos.add(choice.videoId);
      if (picked.length === 12) return picked;
    }
  }
  return picked;
}

// Separate worklist: spend credits only on previously cached, relevant held
// cases. Don't rerun already verified, non-review, caption failure or mixed
// channel cases. Scope uncertainty is handled in a later controlled pilot.
const rematchReasons = [
  "stored_target_mismatch",
  "catalogue_match_unconfirmed",
  "verdict_evidence_missing",
  "unverified_identity_evidence",
];
export function nextRematchBatch(
  rows: RecoveryCase[],
  baseline: Record<string, RecoveryResult>,
  rematches: Record<string, RecoveryResult>,
) {
  const seen = new Set<string>();
  return orderedRecoveryCases(rows)
    .filter((row) => {
      const key = recoveryKey(row),
        report = baseline[key];
      return (
        row.medium !== "game" &&
        !rematches[key] &&
        report?.engine === CURRENT_RECOVERY_ENGINE &&
        report.kind === "held" &&
        rematchReasons.includes(report.reason) &&
        ["saved", "hit"].includes(report.captionCache?.status ?? "")
      );
    })
    .sort(
      (a, b) =>
        rematchReasons.indexOf(baseline[recoveryKey(a)]!.reason) -
        rematchReasons.indexOf(baseline[recoveryKey(b)]!.reason),
    )
    .filter((row) => {
      if (seen.has(row.videoId)) return false;
      seen.add(row.videoId);
      return true;
    })
    .slice(0, 8);
}
export function rematchSummary(
  rows: RecoveryCase[],
  reports: Record<string, RecoveryResult>,
  engine = REMATCH_ENGINE,
) {
  const summary = {
    checked: 0,
    targetCorrections: 0,
    scopeCorrections: 0,
    sameTargetPassed: 0,
    held: 0,
    unavailable: 0,
  };
  for (const row of rows) {
    const r = reports[recoveryKey(row)];
    if (!r || r.engine !== engine) continue;
    summary.checked++;
    if (r.kind === "verified" && r.result) {
      if (r.inspection?.targetChanged) summary.targetCorrections++;
      else if (r.inspection?.scopeChanged) summary.scopeCorrections++;
      else summary.sameTargetPassed++;
    } else if (r.kind === "held") summary.held++;
    else summary.unavailable++;
  }
  return summary;
}

// Retest only unresolved V7.3 catalogue/evidence cases, not the four passes.
export function nextRefinementBatch(
  rows: RecoveryCase[],
  rematches: Record<string, RecoveryResult>,
  refinements: Record<string, RecoveryResult>,
) {
  const seen = new Set(
    rows.filter((r) => refinements[recoveryKey(r)]).map((r) => r.videoId),
  );
  return orderedRecoveryCases(rows)
    .filter((r) => {
      const key = recoveryKey(r),
        prior = rematches[key];
      if (
        r.medium === "game" ||
        seen.has(r.videoId) ||
        refinements[key] ||
        prior?.engine !== REMATCH_ENGINE ||
        prior.kind !== "held" ||
        !["catalogue_match_unconfirmed", "verdict_evidence_missing"].includes(
          prior.reason,
        ) ||
        !["hit", "saved"].includes(prior.captionCache?.status ?? "")
      )
        return false;
      seen.add(r.videoId);
      return true;
    })
    .slice(0, 6);
}
