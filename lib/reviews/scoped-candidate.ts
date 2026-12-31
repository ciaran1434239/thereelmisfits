// Experimental, preview only. This module has no database access or writes.
import { extractScopedReview, verifyScopedReview } from "./model.ts";
import {
  exactScopeIssue,
  adjudicateScoped,
  type ScopedProposal,
  type ScopedVerification,
} from "./scoped-policy.ts";
import { resolveTarget, type CatalogMatch } from "./resolve.ts";
import {
  candidateMultiReview,
  containsExactWords,
  targetIssue,
  MAX_TRANSCRIPT_CHARS,
  words,
  thumbnailForVideo,
  type Source,
} from "./policy.ts";
import {
  assessPreviewRating,
  type ProfileAssessment,
} from "./rating-profiles.ts";
import { focusedCommentary } from "./candidate-pilot.ts";
import type { StoredReview } from "./evaluate.ts";

import { CURRENT_RECOVERY_ENGINE } from "./recovery-queue.ts";
import { resolveV6Target } from "./candidate-v6.ts";
import { weakConditionalRecommendation } from "./coverage-pilot.ts";
export const SCOPED_ENGINE = CURRENT_RECOVERY_ENGINE;
export const SCOPED_MODEL = "gpt-6-luna";
type ScopedStored = StoredReview & { episode?: number | null };
type Result = ReturnType<typeof adjudicateScoped>;
export type ScopedPreview = {
  kind: "verified" | "held" | "error" | "missing";
  reason: string;
  target: CatalogMatch | null;
  result?: Extract<Result, { status: "verified" }>;
  inspection: {
    model: string;
    identity: Pick<
      ScopedProposal["identity"],
      "title" | "medium" | "scope" | "season" | "episode" | "year"
    > | null;
    verdict: ScopedProposal["verdict"] | null;
    scopeEvidence: string | null;
    verdictEvidence: string | null;
    ratingEvidence: string | null;
    verification: ScopedVerification | null;
    scopeChanged: boolean;
    targetChanged?: boolean;
    evidenceRetried?: boolean;
    explicitYearNormalized?: boolean;
    ratingProfile?: ProfileAssessment;
    catalogueYearSearch?: number;
    creditFallback?: boolean;
  };
};
const defaultOps = {
  extract: extractScopedReview,
  resolve: (
    p: ScopedProposal,
    source: Source,
    transcript: string,
    key: string,
    refinement = false,
  ) =>
    resolveTarget(p.identity, source, key, transcript, true, true, refinement),
  verify: verifyScopedReview,
};
export async function inspectScopedCandidate(
  source: Source,
  transcript: string,
  stored: ScopedStored,
  keys: { ai: string; tmdb: string },
  model = SCOPED_MODEL,
  ops = defaultOps,
  rematch = false,
  refinement = false,
  coveragePilot?: { creditResolve?: typeof resolveV6Target },
): Promise<ScopedPreview> {
  const inspection: ScopedPreview["inspection"] = {
    model,
    identity: null,
    verdict: null,
    scopeEvidence: null,
    verdictEvidence: null,
    ratingEvidence: null,
    verification: null,
    scopeChanged: false,
  };
  const stop = (
    kind: ScopedPreview["kind"],
    reason: string,
    target: CatalogMatch | null = null,
  ): ScopedPreview => ({ kind, reason, target, inspection });
  if (!Number.isSafeInteger(stored.id) || stored.id <= 0 || !stored.channelId)
    return stop("held", "stored_target_or_creator_invalid");
  if (source.channelId !== stored.channelId)
    return stop("held", "wrong_creator");
  if (!thumbnailForVideo(source.videoId, source.thumbnailUrl))
    return stop("missing", "thumbnail_unavailable");
  if (!transcript.trim() || transcript.length > MAX_TRANSCRIPT_CHARS)
    return stop("missing", "transcript_missing_unusable_or_too_long");
  if (focusedCommentary(source.title) || candidateMultiReview(source))
    return stop("held", "multi_review_or_commentary");
  let p = await ops.extract(
    source,
    transcript,
    keys.ai,
    model,
    false,
    refinement,
  );
  if (!p) return stop("error", "extraction_unavailable");
  // Only for the separate rematching experiment: a literal title + (year)
  // in the video title can be split into catalogue title and release year.
  // Never strip sequel numbers, guess years, or alter literal identity evidence.
  const normalizeYear = (proposal: ScopedProposal) => {
    const identity = proposal.identity;
    const match = identity.title?.match(/^(.+?)\s*\((19\d{2}|20\d{2})\)$/);
    if (
      !rematch ||
      identity.medium !== "movie" ||
      !match ||
      !containsExactWords(source.title, identity.title) ||
      (identity.year !== null && identity.year !== Number(match[2]))
    )
      return proposal;
    inspection.explicitYearNormalized = true;
    return {
      ...proposal,
      identity: {
        ...identity,
        title: match[1]!.trim(),
        year: Number(match[2]),
      },
    };
  };
  p = normalizeYear(p);
  const supportedVerdict = (proposal: ScopedProposal) =>
    !!proposal.verdictEvidence &&
    proposal.verdictEvidence.length <= 240 &&
    containsExactWords(transcript, proposal.verdictEvidence) &&
    words(proposal.verdictEvidence).length >=
      (proposal.basis === "rating" || proposal.verdict === "neutral" ? 2 : 3);
  // One bounded, source-only retry for missing literal evidence. Never retry
  // unclear opinions or select whichever of two contradictory verdicts passes.
  if (
    rematch &&
    !exactScopeIssue(p.identity, source, transcript) &&
    p.verdict !== "unclear" &&
    p.basis !== "none" &&
    !supportedVerdict(p)
  ) {
    inspection.evidenceRetried = true;
    const retry = await ops.extract(
      source,
      transcript,
      keys.ai,
      model,
      true,
      refinement,
    );
    if (!retry) return stop("error", "evidence_retry_unavailable");
    const next = normalizeYear(retry);
    const a = p.identity,
      b = next.identity;
    if (
      a.title !== b.title ||
      a.medium !== b.medium ||
      a.year !== b.year ||
      a.scope !== b.scope ||
      a.season !== b.season ||
      a.episode !== b.episode ||
      a.status !== b.status ||
      p.verdict !== next.verdict
    )
      return stop("held", "evidence_retry_disagreement");
    p = next;
  }
  const i = p.identity;
  inspection.identity = {
    title: i.title,
    medium: i.medium,
    scope: i.scope,
    season: i.season,
    episode: i.episode,
    year: i.year,
  };
  inspection.verdict = p.verdict;
  const scopeEvidence = i.scopeEvidence;
  inspection.scopeEvidence =
    scopeEvidence &&
    scopeEvidence.length <= 240 &&
    [source.title, source.description, transcript].some((s) =>
      containsExactWords(s, scopeEvidence),
    )
      ? scopeEvidence
      : null;
  inspection.verdictEvidence =
    p.verdictEvidence &&
    p.verdictEvidence.length <= 240 &&
    containsExactWords(transcript, p.verdictEvidence)
      ? p.verdictEvidence
      : null;
  inspection.ratingEvidence =
    p.ratingEvidence &&
    p.ratingEvidence.length <= 240 &&
    containsExactWords(transcript, p.ratingEvidence)
      ? p.ratingEvidence
      : null;
  if (refinement) {
    const profile = assessPreviewRating(source.channelId, p, transcript);
    if (profile) inspection.ratingProfile = profile;
  }
  const issue = exactScopeIssue(i, source, transcript);
  if (issue) return stop("held", issue);
  if (inspection.ratingProfile?.status === "review_required")
    return stop("held", inspection.ratingProfile.reason);
  if (p.verdict === "unclear" || p.basis === "none")
    return stop("held", "no_clear_verdict");
  // A verifier cannot repair missing or fabricated literal evidence. Stop
  // before spending additional model/catalogue credits in this case.
  if (
    !inspection.verdictEvidence ||
    words(inspection.verdictEvidence).length <
      (p.basis === "rating" || p.verdict === "neutral" ? 2 : 3)
  )
    return stop("held", "verdict_evidence_missing");
  if (
    p.basis === "rating" &&
    (!inspection.ratingEvidence ||
      !containsExactWords(
        inspection.verdictEvidence,
        inspection.ratingEvidence,
      ))
  )
    return stop("held", "rating_not_verifiable");
  if (
    coveragePilot &&
    p.verdict === "recommend" &&
    p.basis === "explicit" &&
    !inspection.ratingEvidence &&
    weakConditionalRecommendation(inspection.verdictEvidence)
  )
    return stop("held", "weak_conditional_recommendation");
  let target = await ops.resolve(p, source, transcript, keys.tmdb, refinement);
  // Never replace an independently resolved candidate. The existing V6
  // fallback demands matching literal title, two distinct real film credits,
  // source version checks and an independent verifier before accepting it.
  if (
    !target &&
    coveragePilot &&
    i.medium === "movie" &&
    stored.medium === "movie"
  ) {
    target = await (coveragePilot.creditResolve ?? resolveV6Target)(
      i,
      source,
      keys.tmdb,
      transcript,
      stored,
      async () => null,
    );
    if (target) inspection.creditFallback = true;
  }
  if (!target) return stop("held", "catalogue_match_unconfirmed");
  if (refinement && target.yearSearch !== undefined)
    inspection.catalogueYearSearch = target.yearSearch;
  const targetProblem = targetIssue(i, source, target, transcript, true, true);
  if (targetProblem) return stop("held", targetProblem, target);
  // Ordinary V7.2 remains unchanged. In the opt-in rematch experiment,
  // verify against the exact *resolved* target, never the historical match.
  const targetChanged =
    stored.id !== target.id || stored.medium !== target.medium;
  if (targetChanged && !rematch)
    return stop("held", "stored_target_mismatch", target);
  if (rematch) inspection.targetChanged = targetChanged;
  // Do not propose cross-domain game moves in this movie/TV pilot.
  if (targetChanged && (stored.medium === "game" || target.medium === "game"))
    return stop("held", "game_rematch_not_supported", target);
  // Same TV show, exact scope can differ from historical row. This is a
  // proposed repair visible to the user, never a stored vote or change.
  inspection.scopeChanged =
    stored.season !== target.season ||
    (stored.episode ?? null) !== (target.episode ?? null);
  const v = await ops.verify(
    source,
    transcript,
    target,
    p,
    keys.ai,
    model,
    refinement,
  );
  if (!v) return stop("error", "verification_unavailable", target);
  inspection.verification = v;
  const result = adjudicateScoped(p, v, transcript, source.channelId);
  if (result.status !== "verified") return stop("held", result.reason, target);
  return {
    ...stop(
      "verified",
      targetChanged ? "target_repair_proposed" : "verified",
      target,
    ),
    result,
  };
}
