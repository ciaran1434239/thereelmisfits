// V7.4 preview only. Channel IDs come from our existing source benchmark.
// These are editorial safeguards, not assertions about a critic's entire scale.
import { containsExactWords, numericRating } from "./policy.ts";
import type { ScopedProposal } from "./scoped-policy.ts";

export const DAN_MURRELL_CHANNEL = "UCbiOAho0h23IMInURiESx1w";
export const MUNCHIES_CHANNEL = "UCQhHCq1Xyj3pVEx1ebf49HQ";
export const JAHNS_CHANNEL = "UC7v3-2K1N84V67IF-WTRG-Q";
export type ProfileAssessment = {
  profile: string;
  status: "supported" | "review_required" | "not_observed";
  reason: string;
  observedRating?: string;
};
export function previewRatingGuidance(channel: string): string {
  if (channel === DAN_MURRELL_CHANNEL)
    return "Dan Murrell: copy his literal final named rating as ratingEvidence even when basis is explicit. A Not a Fan rating with a qualified statement about what may work must not become Recommend. Our mapping of this named tier is not independently calibrated: if the rating and conclusion are mixed or unclear, return unclear; do not convert the tier to a numeric score.";
  if (channel === MUNCHIES_CHANNEL)
    return "Movies and Munchies: copy the actual spoken numeric rating out of five couches, including the unit. Do not invent a number. The site treats above midpoint as Recommend, below midpoint as Skip, exact midpoint as mixed unless a separate unambiguous verdict supports a direction; conflicting rating and verdict must be held.";
  if (channel === JAHNS_CHANNEL)
    return "Jeremy Jahns: the named scale is not calibrated for this preview. Copy the actual final tier if spoken; do not infer a numeric score or force a binary verdict from an unfamiliar named rating alone. A clear independently supported explicit verdict may be used, unless it conflicts with the final rating.";
  return "";
}

export function assessPreviewRating(
  channel: string,
  proposal: ScopedProposal,
  transcript: string,
): ProfileAssessment | null {
  if (channel === DAN_MURRELL_CHANNEL) {
    // Match claimed final rating wording, not incidental 'not a fan of ...'.
    const hits = [
      ...transcript.matchAll(
        /\b(?:(?:giving|give)\s+(?:it|this(?:\s+(?:film|movie))?)\s+(?:an?\s+)?(?:reluctant\s+)?not a fan(?:\s+rating)?|not a fan rating)\b/gi,
      ),
    ];
    if (!hits.length)
      return {
        profile: "Dan Murrell (partial)",
        status: "not_observed",
        reason: "no_observed_named_rating",
      };
    const observed = hits[0]![0];
    // This one observed tier is not a calibrated mapping. Avoid overriding
    // mixed caveats, picking favourable excerpts or automatically restoring a skip.
    return {
      profile: "Dan Murrell (partial)",
      status: "review_required",
      reason:
        proposal.verdict === "recommend"
          ? "named_rating_positive_conflict"
          : "named_rating_requires_calibration",
      observedRating: observed,
    };
  }
  if (channel === MUNCHIES_CHANNEL) {
    const hits = [
      ...transcript.matchAll(
        /\b(?:zero|one|two|three|four|five|[0-5](?:\.\d+)?)(?:\s+and a half|\s+point\s+(?:one|two|three|four|five|six|seven|eight|nine))?\s+(?:out of|\/)\s*(?:five|5)\s+couches?\b/gi,
      ),
    ].map((m) => ({
      text: m[0],
      score: numericRating(m[0], transcript, true),
    }));
    if (!hits.length)
      return {
        profile: "Movies and Munchies",
        status: "not_observed",
        reason: "no_observed_couch_rating",
      };
    const score = hits[0]!.score;
    const observedRating = hits[0]!.text;
    if (score === null || hits.some((h) => h.score !== score))
      return {
        profile: "Movies and Munchies",
        status: "review_required",
        reason: "conflicting_couch_ratings",
        observedRating,
      };
    const ratingEvidence = proposal.ratingEvidence;
    if (
      !ratingEvidence ||
      !containsExactWords(transcript, ratingEvidence) ||
      numericRating(ratingEvidence, transcript, true) !== score ||
      !/\bcouches?\b/i.test(ratingEvidence)
    )
      return {
        profile: "Movies and Munchies",
        status: "review_required",
        reason: "literal_couch_rating_missing",
        observedRating,
      };
    const expected = score > 5 ? "recommend" : score < 5 ? "skip" : "neutral";
    if (
      proposal.verdict !== expected &&
      !(
        score === 5 &&
        proposal.basis === "explicit" &&
        !containsExactWords(proposal.verdictEvidence ?? "", ratingEvidence)
      )
    )
      return {
        profile: "Movies and Munchies",
        status: "review_required",
        reason: "couch_rating_verdict_conflict",
        observedRating,
      };
    return {
      profile: "Movies and Munchies",
      status: "supported",
      reason: "literal_couch_rating_consistent",
      observedRating,
    };
  }
  if (channel === JAHNS_CHANNEL)
    return {
      profile: "Jeremy Jahns (uncalibrated)",
      status: "not_observed",
      reason: "named_scale_mapping_pending",
    };
  return null;
}
