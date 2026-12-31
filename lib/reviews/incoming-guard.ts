import {
  candidateMultiReview,
  explicitFirstSeasonScope,
  explicitlyLukewarm,
  numericRating,
  type Extraction,
  type Source,
} from "./policy.ts";
import { assessPreviewRating } from "./rating-profiles.ts";
export const INCOMING_ENGINE = "review-engine-v3.1-intake-guard";
export function incomingGuard(
  p: Extraction,
  source: Source,
  transcript: string,
): string | null {
  if (candidateMultiReview(source)) return "multi_review_or_commentary";
  if (explicitFirstSeasonScope(p.identity, transcript))
    return "explicit_season_not_series";
  if (p.recommend === null || p.basis === "none") return null;
  const rating = numericRating(p.ratingEvidence, transcript);
  if (rating === 5 && p.basis === "rating") return "borderline_numeric_rating";
  // A recommendation restricted to fans of a particular filmmaker/franchise
  // is not evidence of the critic's own overall binary verdict.
  if (
    rating === null &&
    p.basis === "explicit" &&
    /\bif you(?: are|'re|’re| were)\s+(?:a |an |the )?[^,.!?]{1,70}\bfans?\b/i.test(
      p.verdictEvidence ?? "",
    )
  )
    return "audience_conditional_verdict";
  if (rating === null && explicitlyLukewarm(p.verdictEvidence ?? ""))
    return "neutral_verdict";
  const profile = assessPreviewRating(
    source.channelId,
    {
      identity: {
        ...p.identity,
        episode: p.identity.episode ?? null,
        scopeEvidence: null,
      },
      verdict: p.recommend ? "recommend" : "skip",
      basis: p.basis,
      verdictEvidence: p.verdictEvidence,
      ratingEvidence: p.ratingEvidence,
      quote: p.quote,
    },
    transcript,
  );
  if (profile?.status === "review_required") return profile.reason;
  return null;
}
