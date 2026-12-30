// Experimental evaluator. No production caller is switched to this module.
import {
  evaluateReview,
  type StoredReview,
  type Evaluation,
} from "./evaluate.ts";
import { extractCandidateReview, verifyCandidateReview } from "./model.ts";
import { resolveTarget } from "./resolve.ts";
import {
  checkedQuote,
  candidateMultiReview,
  adjudicate,
  isSecondhand,
  type Extraction,
  type Source,
} from "./policy.ts";

const RETRYABLE = new Set([
  "unverified_identity_evidence",
  "title_not_in_source",
  "catalogue_match_unconfirmed",
  "rating_not_verifiable",
  "verdict_evidence_missing",
  "firsthand_verdict_unconfirmed",
  "channel_verdict_unconfirmed",
  "invalid_scope",
  "no_clear_verdict",
]);

export function fallbackQuote(
  proposal: Extraction,
  transcript: string,
): string | null {
  if (
    proposal.basis !== "explicit" ||
    !proposal.verdictEvidence ||
    (/\b(?:episode|season)\b/i.test(proposal.verdictEvidence) &&
      proposal.identity.medium === "movie") ||
    /\[|\]/.test(proposal.verdictEvidence) ||
    isSecondhand(proposal.verdictEvidence)
  )
    return null;
  const evidence = proposal.verdictEvidence.trim();
  return checkedQuote(
    /[.!?]$/.test(evidence) ? evidence : evidence + ".",
    transcript,
  );
}

export async function evaluateCandidate(
  source: Source,
  transcript: string,
  stored: StoredReview,
  keys: { ai: string; tmdb: string },
  model = "gpt-6-luna",
  ops = {
    extract: extractCandidateReview,
    resolve: resolveTarget,
    verify: verifyCandidateReview,
  },
  advanced = false,
): Promise<Evaluation> {
  // Whole-video processing cannot safely attribute individual segments of
  // known multi-review programmes. Stop before spending any AI/TMDB calls.
  if (
    /\bthe merri hour\b/i.test(source.title) ||
    candidateMultiReview(source)
  ) {
    return { kind: "held", reason: "multi_topic_show", target: null };
  }
  let first: Extraction | null = null;
  let proposal: Extraction | null = null;
  let failedReason: string | undefined;
  const run = () =>
    evaluateReview(
      source,
      transcript,
      stored,
      keys,
      model,
      {
        extractReview: async (s, t, key, m) => {
          const e = await ops.extract(s, t, key, m, failedReason);
          if (!e) return null;
          // Do not shop for a verdict when two extraction attempts disagree.
          if (
            first?.recommend != null &&
            e.recommend != null &&
            first.recommend !== e.recommend
          ) {
            proposal = null;
            return { ...e, recommend: null, basis: "none" };
          }
          if (!first) first = e;
          proposal = { ...e, quote: e.quote ?? fallbackQuote(e, t) };
          return proposal;
        },
        resolveTarget: ops.resolve,
        verifyReview: ops.verify,
      },
      true,
      advanced,
    );
  let result = await run();
  if (result.kind === "held" && RETRYABLE.has(result.reason)) {
    failedReason = result.reason;
    result = await run();
  }
  // Recover a representative quote, not an additional verdict. A fresh verifier
  // must independently accept the suggested wording and the same direction.
  if (result.kind === "verified" && !result.result.snippet && proposal) {
    const p: Extraction = proposal;
    const quote = fallbackQuote(p, transcript);
    if (quote && quote !== p.quote) {
      const verified = await ops.verify(
        source,
        transcript,
        result.target,
        { ...p, quote },
        keys.ai,
        model,
      );
      if (verified) {
        const recovered = adjudicate(
          { ...p, quote },
          verified,
          transcript,
          source.channelId,
          true,
          advanced,
        );
        if (
          recovered.status === "verified" &&
          recovered.recommend === result.result.recommend &&
          recovered.snippet
        ) {
          result = {
            ...result,
            result: { ...result.result, snippet: recovered.snippet },
          };
        }
      }
    }
  }
  return result;
}
