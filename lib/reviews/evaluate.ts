// One read-only evaluator for production backfill, audit and the benchmark.
// Database writes belong to the caller, never this module.
import { extractReview, verifyReview, type ModelFailure } from "./model.ts";
import {
  adjudicate,
  explicitFirstSeasonScope,
  identityIssue,
  targetIssue,
  type Source,
  type Medium,
  type Extraction,
} from "./policy.ts";
import { incomingGuard } from "./incoming-guard.ts";
import { resolveTarget, resolveTargetDetailed, type CatalogueFailure, type CatalogMatch } from "./resolve.ts";

export type StoredReview = {
  id: number;
  medium: Medium;
  season: number | null;
  channelId: string;
};
type Result = ReturnType<typeof adjudicate>;
export type Evaluation =
  | {
      kind: "verified";
      target: CatalogMatch;
      result: Extract<Result, { status: "verified" }>;
    }
  | {
      kind: "held" | "error" | "missing";
      reason: string;
      target: CatalogMatch | null;
    };

export async function evaluateReview(
  source: Source,
  transcript: string,
  stored: StoredReview,
  keys: { ai: string; tmdb: string },
  model?: string,
  ops: {
    extractReview: (source: Source, transcript: string, key: string, model?: string) => ReturnType<typeof extractReview>;
    resolveTarget: (identity: Extraction["identity"], source: Source, key: string, transcript?: string, candidate?: boolean) => ReturnType<typeof resolveTarget>;
    verifyReview: (source: Source, transcript: string, target: CatalogMatch, proposal: Extraction, key: string, model?: string) => ReturnType<typeof verifyReview>;
  } = { extractReview, resolveTarget, verifyReview },
  candidate = false,
  advanced = false,
  incomingSafety = false,
): Promise<Evaluation> {
  const stop = (
    kind: "held" | "error" | "missing",
    reason: string,
    target: CatalogMatch | null = null,
  ): Evaluation => ({ kind, reason, target });
  if (!Number.isSafeInteger(stored.id) || stored.id <= 0 || !stored.channelId)
    return stop("held", "stored_target_or_creator_invalid");
  if (source.channelId !== stored.channelId)
    return stop("held", "wrong_creator");
  if (!source.thumbnailUrl) return stop("missing", "thumbnail_unavailable");
  if (!transcript)
    return stop("missing", "transcript_missing_unusable_or_too_long");
  const proposal = await ops.extractReview(source, transcript, keys.ai, model);
  if (!proposal) return stop("error", "extraction_unavailable");
  const issue = identityIssue(proposal.identity, source, transcript, candidate);
  if (issue) return stop("held", issue);
  if (incomingSafety) {
    const guard = incomingGuard(proposal, source, transcript);
    if (guard) return stop("held", guard);
  }
  if (advanced && explicitFirstSeasonScope(proposal.identity, transcript))
    return stop("held", "explicit_season_not_series");
  const target = await ops.resolveTarget(
    proposal.identity,
    source,
    keys.tmdb,
    transcript,
    candidate,
  );
  if (!target) return stop("held", "catalogue_match_unconfirmed");
  if (
    target.id !== stored.id ||
    target.medium !== stored.medium ||
    (target.medium === "tv" && target.season !== stored.season)
  )
    return stop("held", "stored_target_mismatch", target);
  const targetProblem = targetIssue(
    proposal.identity,
    source,
    target,
    transcript,
    candidate,
  );
  if (targetProblem) return stop("held", targetProblem, target);
  const verification = await ops.verifyReview(
    source,
    transcript,
    target,
    proposal,
    keys.ai,
    model,
  );
  if (!verification) return stop("error", "verification_unavailable", target);
  const result = adjudicate(
    proposal,
    verification,
    transcript,
    source.channelId,
    candidate,
    advanced,
  );
  if (result.status !== "verified") return stop("held", result.reason, target);
  return { kind: "verified", target, result };
}

// New unscored records only. Benchmark and audit baseline stay unchanged.
export const evaluateIncomingReview = async (
  source: Source,
  transcript: string,
  stored: StoredReview,
  keys: { ai: string; tmdb: string },
) =>
  {
    // Only production incoming jobs need operational failure detail. The
    // historical audit and benchmark retain their existing result contract.
    let failure: ModelFailure | undefined;
    let catalogueFailure: CatalogueFailure | undefined;
    const result = await evaluateReview(
      source, transcript, stored, keys, undefined,
      {
        extractReview: (s, t, k, m) => extractReview(s, t, k, m, f => { failure = f; }),
        resolveTarget: async (identity, s, key, t, candidate) => {
          const lookup = await resolveTargetDetailed(identity, s, key, t, candidate);
          if (lookup.kind === "error") catalogueFailure = lookup.reason;
          return lookup.kind === "matched" ? lookup.target : null;
        },
        verifyReview: (s, t, target, p, k, m) => verifyReview(s, t, target, p, k, m, f => { failure = f; }),
      },
      false, false, true,
    );
    if (result.kind === "held" && result.reason === "catalogue_match_unconfirmed" && catalogueFailure)
      return { kind: "error" as const, reason: catalogueFailure, target: null };
    if (result.kind === "error" && failure) {
      const stage = result.reason === "extraction_unavailable" ? "extraction"
        : result.reason === "verification_unavailable" ? "verification" : null;
      if (stage) return { ...result, reason: stage + "_" + failure };
    }
    return result;
  };
