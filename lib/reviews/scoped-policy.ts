// Candidate-only rules. No production policy or review rows are migrated by this file.
import {
  adjudicate,
  checkedQuote,
  containsExactWords,
  explicitFirstSeasonScope,
  explicitlyLukewarm,
  identityIssue,
  isIdentity,
  isSecondhand,
  namedRating,
  numericRating,
  DOUBLE_TOASTED_CHANNEL,
  PERRI_NEMIROFF_CHANNEL,
  words,
  type Identity,
  type Source,
  type Verification,
} from "./policy.ts";

export type ScopedIdentity = Identity & {
  episode: number | null;
  scopeEvidence: string | null;
};
export type ScopedVerdict = "recommend" | "skip" | "neutral" | "unclear";
export type ScopedProposal = {
  identity: ScopedIdentity;
  verdict: ScopedVerdict;
  basis: "explicit" | "rating" | "none";
  verdictEvidence: string | null;
  ratingEvidence: string | null;
  quote: string | null;
};
export type ScopedVerification = Omit<Verification, "recommend"> & {
  verdict: ScopedVerdict;
  medium: Identity["medium"];
  scope: Identity["scope"];
  season: number | null;
  episode: number | null;
  scopeEvidenceSupported: boolean;
};

const obj = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown) => x === null || typeof x === "string";
const int = (x: unknown) => x === null || Number.isSafeInteger(x);
const verdict = (x: unknown) =>
  ["recommend", "skip", "neutral", "unclear"].includes(x as string);
export function isScopedProposal(x: unknown): x is ScopedProposal {
  return (
    obj(x) &&
    isIdentity(x.identity) &&
    obj(x.identity) &&
    int(x.identity.episode) &&
    str((x.identity as Record<string, unknown>).scopeEvidence) &&
    verdict(x.verdict) &&
    ["explicit", "rating", "none"].includes(x.basis as string) &&
    str(x.verdictEvidence) &&
    str(x.ratingEvidence) &&
    str(x.quote)
  );
}
export function isScopedVerification(x: unknown): x is ScopedVerification {
  return (
    obj(x) &&
    ["confirmed", "contradicted", "uncertain"].includes(x.identity as string) &&
    verdict(x.verdict) &&
    [null, "movie", "tv", "game"].includes(x.medium as string) &&
    ["whole", "season", "episode", "multiple", "unknown"].includes(
      x.scope as string,
    ) &&
    int(x.season) &&
    int(x.episode) &&
    [
      "verdictSupported",
      "quoteSupported",
      "firsthandVerdictSupported",
      "channelVerdictSupported",
      "scopeEvidenceSupported",
    ].every((k) => typeof x[k] === "boolean")
  );
}

// Normalize only an explicit number word following 'season' or 'episode'.
// Never assume season 1 from an episode number, premiere, or the stored row.
function scopeNumbers(text: string) {
  const values: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
  };
  return text
    .toLowerCase()
    .replace(
      /\b(seasons?|episodes?)\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g,
      (_, kind, n) => kind + " " + values[n],
    );
}
function markers(text: string) {
  const v = scopeNumbers(text);
  const pairs = [
    ...v.matchAll(
      /\b(?:season\s*#?\s*(\d{1,2})\s*[,.:\-–]?\s*(?:episode|ep)\.?\s*#?\s*(\d{1,3})|s(\d{1,2})\s*[.\-]?\s*e(\d{1,3}))\b/gi,
    ),
  ].map((m) => [Number(m[1] ?? m[3]), Number(m[2] ?? m[4])]);
  const seasons = [
    ...v.matchAll(/\b(?:season\s*#?\s*|s)(\d{1,2})(?=\b|\s*e\d)/gi),
  ].map((m) => Number(m[1]));
  const episodes = [
    ...v.matchAll(/\b(?:episodes?\s*#?\s*|ep\.?\s*#?\s*|e)(\d{1,3})\b/gi),
  ].map((m) => Number(m[1]));
  const multiple =
    /\b(?:episodes|seasons)\s*#?\s*\d|\b(?:first|last|initial)\s+(?:\d+|two|three|four|five|six|several|few)\s+episodes\b|\b(?:episode|ep\.?|season)\s*#?\s*\d+\s*(?:[-–—/,+&]|and|to|through)\s*(?:episode\s*|ep\.?\s*|e\s*|season\s*|s\s*)?\d+|\bs\d+\s*e\d+\s*(?:[-–—/,+&]|and|to|through|e)\s*(?:e?\d+)/i.test(
      v,
    );
  return { pairs, seasons, episodes, multiple };
}

// A review of a source novel or an explicitly unwatched movie is not a
// firsthand film verdict. Keep this deliberately narrow: future tense, an
// early screening, a comparison with the book, or speculation about a sequel
// is not sufficient. A possible speaker/context conflict goes to manual
// review; it must not automatically become a negative vote.
function movieViewingUnconfirmed(transcript: string): boolean {
  const text = transcript.replace(/[’‘]/g, "'");
  return (
    /\bi (?:haven't|have not) (?:actually |personally |even )?(?:(?:seen|watched) (?:this|the) (?:movie|film) yet|yet (?:seen|watched) (?:this|the) (?:movie|film))\b/i.test(
      text,
    ) ||
    /\bi am reviewing the (?:book|novel),? not (?:this|the) (?:movie|film)\b/i.test(
      text.replace(/\bi'm\b/gi, "I am"),
    )
  );
}

export function exactScopeIssue(
  identity: ScopedIdentity,
  source: Source,
  transcript: string,
): string | null {
  const base = identityIssue(identity, source, transcript, true, true);
  if (base) return base;
  if (identity.medium !== "tv") {
    if (identity.episode !== null) return "invalid_scope";
    if (identity.medium === "movie" && movieViewingUnconfirmed(transcript))
      return "firsthand_movie_viewing_unconfirmed";
    return null;
  }
  const evidence = identity.scopeEvidence;
  if (
    !evidence ||
    evidence.length > 240 ||
    ![source.title, source.description, transcript].some((s) =>
      containsExactWords(s, evidence),
    )
  )
    return "scope_evidence_missing";
  const observed = markers(
    [source.title, identity.thumbnailText ?? "", evidence].join("\n"),
  );
  if (observed.multiple) return "multiple_episodes_or_seasons";
  const proof = markers(evidence);
  if (identity.scope === "episode") {
    const season = identity.season,
      episode = identity.episode;
    if (!proof.pairs.some(([s, e]) => s === season && e === episode))
      return "exact_episode_not_established";
    if (
      observed.pairs.some(([s, e]) => s !== season || e !== episode) ||
      observed.seasons.some((s) => s !== season) ||
      observed.episodes.some((e) => e !== episode)
    )
      return "conflicting_episode_scope";
  } else if (identity.scope === "season") {
    if (
      !proof.seasons.includes(identity.season!) ||
      observed.seasons.some((s) => s !== identity.season) ||
      observed.pairs.length ||
      observed.episodes.length
    )
      return "exact_season_not_established";
    // A season number can identify a split release. Treat part labels in
    // review headings as ambiguous, but allow discussion of halves in speech.
    const headings = [source.title, identity.thumbnailText ?? "", evidence];
    if (
      headings.some((heading) =>
        /\b(?:(?:part|pt|volume|vol)\.?\s*#?\s*(?:\d+|one|two|three|i{1,3})|(?:first|second|back)\s+half)\b/i.test(
          heading,
        ),
      ) ||
      /\b(?:first|initial|only)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|few)\s+episodes?\b/i.test(
        transcript,
      ) ||
      /\b(?:only\s+(?:(?:saw|watched|seen|received)\s+)?|(?:saw|watched|seen|received)\s+only\s+)(?:the\s+)?(?:first|second|back)\s+half\b/i.test(
        transcript,
      )
    )
      return "partial_season_unconfirmed";
  } else if (identity.scope === "whole") {
    if (
      observed.seasons.length ||
      observed.episodes.length ||
      observed.pairs.length ||
      explicitFirstSeasonScope(identity, transcript)
    )
      return "explicit_season_not_series";
    if (
      !/\b(?:(?:whole|entire|complete|full)\s+(?:series|show)|all\s+(?:\d+\s+)?seasons|series\s+as\s+a\s+whole)\b/i.test(
        evidence,
      )
    )
      return "whole_series_scope_unconfirmed";
  } else return "episode_multiple_or_unknown_scope";
  return null;
}
const directionalEvidence = (evidence: string) =>
  /\b(?:recommend|worth (?:watching|seeing|the time|the price)|skip (?:it|this|the (?:movie|film|show))|do not watch|don't watch|must-see|(?:go|should) (?:see|watch) (?:it|this))\b/i.test(
    evidence,
  );
export function explicitlyMixed(evidence: string) {
  // Clear overall indecision, not isolated praise or a directional recommendation.
  if (directionalEvidence(evidence)) return false;
  return (
    explicitlyLukewarm(evidence) ||
    /\b(?:i (?:have|had|was left with) mixed feelings|i(?:'m| am) (?:really )?(?:torn|on the fence)|i (?:feel|felt) (?:very |really )?mixed|neither (?:very )?good nor (?:very )?bad|(?:overall|ultimately),? (?:it(?:'s| is| was) )?(?:just )?(?:fine|average|middling|mixed))\b/i.test(
      evidence,
    )
  );
}
const held = (reason: string) => ({ status: "held" as const, reason });
export function adjudicateScoped(
  p: ScopedProposal,
  v: ScopedVerification,
  transcript: string,
  channelId: string,
) {
  if (
    v.identity !== "confirmed" ||
    (!v.scopeEvidenceSupported &&
      !(
        p.identity.medium === "movie" &&
        p.identity.scope === "whole" &&
        p.identity.season === null &&
        p.identity.episode === null
      )) ||
    v.medium !== p.identity.medium ||
    v.scope !== p.identity.scope ||
    v.season !== p.identity.season ||
    v.episode !== p.identity.episode
  )
    return held("independent_scope_not_confirmed");
  if (p.verdict === "unclear" || p.basis === "none")
    return held("no_clear_verdict");
  if (v.verdict !== p.verdict || !v.verdictSupported)
    return held("verifier_disagrees");
  if (p.verdict !== "neutral") {
    const rec = p.verdict === "recommend";
    const result = adjudicate(
      { ...p, recommend: rec },
      { ...v, recommend: rec },
      transcript,
      channelId,
      true,
      true,
    );
    return result.status === "held"
      ? held(result.reason)
      : { ...result, isNeutral: false };
  }
  const evidence = p.verdictEvidence;
  if (!v.firsthandVerdictSupported || isSecondhand(evidence))
    return held("firsthand_verdict_unconfirmed");
  if (!v.channelVerdictSupported) return held("channel_verdict_unconfirmed");
  if (
    !evidence ||
    evidence.length > 240 ||
    words(evidence).length < 2 ||
    !containsExactWords(transcript, evidence)
  )
    return held("verdict_evidence_missing");
  if (
    p.identity.medium === "movie" &&
    /\b(?:this episode|season (?:one|two|three|\d+)|this season)\b/i.test(
      evidence,
    )
  )
    return held("movie_evidence_medium_conflict");
  if (directionalEvidence(evidence)) return held("neutral_verdict_conflict");
  const rating = numericRating(
    p.ratingEvidence,
    transcript,
    true,
    channelId === PERRI_NEMIROFF_CHANNEL ? "deweys" : undefined,
  );
  const named =
    channelId === DOUBLE_TOASTED_CHANNEL &&
    containsExactWords(transcript, p.ratingEvidence)
      ? namedRating(p.ratingEvidence)
      : null;
  if (
    (rating !== null && rating !== 5) ||
    named === "positive" ||
    named === "negative"
  )
    return held("neutral_rating_conflict");
  // namedRating() also returns borderline when contradictory tiers appear.
  // Never treat disagreement between tiers as a genuine neutral rating.
  const namedText = (p.ratingEvidence ?? "")
    .toLowerCase()
    .replace(/matinée/g, "matinee");
  const singleBorderline =
    named === "borderline" &&
    /\b(?:rentals?|(?:low|lowest(?: of)?|lower(?: end of(?: (?:a|the))?)?) matinees?)\b/i.test(
      namedText,
    ) &&
    !/\b(?:better than sex|full price|some ol'? bullshit|fuck you|(?:high|ordinary) matinee)\b/i.test(
      namedText,
    ) &&
    (namedText.match(/\b(?:rentals?|matinees?)\b/gi)?.length ?? 0) === 1;
  if (p.basis === "rating") {
    if (
      (rating !== 5 && !singleBorderline) ||
      !containsExactWords(evidence, p.ratingEvidence)
    )
      return held("neutral_rating_unconfirmed");
  } else if (!explicitlyMixed(evidence))
    return held("neutral_evidence_not_explicit");
  return {
    status: "verified" as const,
    reason: null,
    recommend: null,
    isNeutral: true,
    score: rating ?? 0,
    snippet:
      v.quoteSupported && !isSecondhand(p.quote)
        ? checkedQuote(p.quote, transcript)
        : null,
    verdictEvidence: evidence,
  };
}
