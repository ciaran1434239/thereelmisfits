// Read-only experiment. Never import this into ingestion or publication.
import { evaluateReview, type Evaluation, type StoredReview } from "./evaluate.ts";
import { extractReview, verifyReview, retryVerdictEvidence } from "./model.ts";
import { resolveTarget } from "./resolve.ts";
import { candidateMultiReview, containsExactWords, identityIssue, televisionCue, words, type Extraction, type Source } from "./policy.ts";

export function repairMovieIdentity(p: Extraction, source: Source, transcript: string): Extraction | null {
  // Only restore literal evidence; never change the extracted identity.
  // Require the title in both the upload title and spoken caption text. An
  // upload label alone cannot establish what a critic actually reviewed.
  if (identityIssue(p.identity, source, transcript) !== "unverified_identity_evidence" ||
      p.identity.medium !== "movie" || p.identity.scope !== "whole" ||
      !p.identity.title || p.identity.season !== null || p.identity.episode != null ||
      typeof p.recommend !== "boolean" || p.basis === "none" ||
      candidateMultiReview(source) ||
      !/\breview\b/i.test(source.title) || source.title.length > 240 ||
      televisionCue(p.identity.evidence ?? "") ||
      !containsExactWords(source.title, p.identity.title) ||
      !containsExactWords(transcript, p.identity.title) ||
      /(?:\.{3}|…)/.test(source.title)) return null;
  const repaired = { ...p, identity: { ...p.identity, evidence: source.title } };
  return identityIssue(repaired.identity, source, transcript) === null ? repaired : null;
}

export function repairVerdict(p: Extraction, transcript: string, evidence: string | null): Extraction | null {
  if (p.recommend === null || p.basis === "none" ||
      (p.verdictEvidence && p.verdictEvidence.length <= 240 &&
       words(p.verdictEvidence).length >= (p.basis === "rating" ? 2 : 3) &&
       containsExactWords(transcript, p.verdictEvidence))) return null;
  if (!evidence || evidence.length > 240 || !containsExactWords(transcript, evidence) ||
      words(evidence).length < (p.basis === "rating" ? 2 : 3)) return null;
  if (p.basis === "rating" && !containsExactWords(evidence, p.ratingEvidence)) return null;
  return { ...p, verdictEvidence: evidence };
}

export async function compareEvidenceRecovery(
  source: Source, transcript: string, stored: StoredReview, keys: { ai: string; tmdb: string },
  ops = { extractReview, verifyReview, resolveTarget, retryVerdictEvidence },
  options: { identityOnly?: boolean } = {},
): Promise<{ baseline: Evaluation; candidate: Evaluation | null; repair: string | null }> {
  // Capture the baseline proposal once; use identical inputs in both arms.
  let original: Extraction | null = null;
  const baseline = await evaluateReview(source, transcript, stored, keys, undefined, {
    ...ops,
    extractReview: async (...args) => (original = await ops.extractReview(...args)),
  }, false, false, true);
  const noRetry = { baseline, candidate: null, repair: null };
  if (!original || baseline.kind !== "held") return noRetry;
  const p = original as Extraction;
  let repaired: Extraction | null = null;
  let repair: string | null = null;
  if (baseline.reason === "unverified_identity_evidence") {
    repaired = repairMovieIdentity(p, source, transcript);
    repair = "literal_movie_title";
  } else if (!options.identityOnly && baseline.reason === "verdict_evidence_missing" && p.recommend !== null && p.basis !== "none") {
    const evidence = await ops.retryVerdictEvidence(source, transcript, p, keys.ai);
    repaired = repairVerdict(p, transcript, evidence);
    repair = "literal_verdict_retry";
  }
  if (!repaired) return noRetry;
  // Full production checks, fresh verifier, same target. No write path.
  const candidate = await evaluateReview(source, transcript, stored, keys, undefined,
    { ...ops, extractReview: async () => repaired }, false, false, true);
  return { baseline, candidate, repair };
}
