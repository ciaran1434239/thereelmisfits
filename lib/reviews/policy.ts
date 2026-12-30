// Pure, deterministic checks shared by sync, backfill, and the offline benchmark.
// A missing signal is not a negative review.
export const ENGINE_VERSION = "review-engine-v3";
export const CANDIDATE_ENGINE_VERSION = "review-engine-v5-candidate";
export const V6_ENGINE_VERSION = "review-engine-v6-candidate";
export const DEFAULT_MODEL = "gpt-4o-mini";
export const MAX_TRANSCRIPT_CHARS = 100_000;
export type Medium = "movie" | "tv" | "game";
export type Scope = "whole" | "season" | "episode" | "multiple" | "unknown";
export type Identity = {
  status: "review" | "not_review" | "uncertain";
  title: string | null;
  medium: Medium | null;
  year: number | null;
  season: number | null;
  episode?: number | null;
  scope: Scope;
  evidence: string | null;
  thumbnailText: string | null;
};
export type Extraction = {
  identity: Identity;
  recommend: boolean | null;
  basis: "explicit" | "rating" | "none";
  verdictEvidence: string | null;
  ratingEvidence: string | null;
  quote: string | null;
};
export type Verification = {
  identity: "confirmed" | "contradicted" | "uncertain";
  recommend: boolean | null;
  verdictSupported: boolean;
  quoteSupported: boolean;
  firsthandVerdictSupported: boolean;
  channelVerdictSupported: boolean;
};
export type Target = {
  id: number;
  title: string;
  medium: Medium;
  releaseDate: string;
  season: number | null;
  episode?: number | null;
};
export type Source = {
  title: string;
  description: string;
  publishedAt: string;
  thumbnailUrl: string | null;
  channelId: string;
  videoId: string;
};

export function words(text: string) {
  return (
    text
      .toLowerCase()
      .normalize("NFKC")
      .replace(/[’‘]/g, "'")
      .match(/[\p{L}\p{N}]+(?:['.][\p{L}\p{N}]+)*/gu) ?? []
  );
}
export function normalizeTitle(text: string) {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}
export function containsExactWords(
  source: string,
  evidence: string | null | undefined,
) {
  if (!evidence || /(?:\.{3}|…|\[\.\.\.\])/.test(evidence)) return false;
  const needle = words(evidence).join(" ");
  return (
    !!needle &&
    (" " + words(source).join(" ") + " ").includes(" " + needle + " ")
  );
}
export function catalogueTitle(text: string, candidate = false) {
  const normalized = normalizeTitle(text);
  return candidate ? normalized.replace(/^the /, "") : normalized;
}
export function titleMention(text: string, title: string, candidate = false) {
  const normalized = catalogueTitle(title, candidate);
  return (
    !!normalized &&
    (" " + normalizeTitle(text) + " ").includes(" " + normalized + " ")
  );
}
// Use explicit season/episode references or HBO series cues, not "Apple TV movie review".
export function televisionCue(text: string) {
  return /\b(?:season\s+\d+|episodes?\s*(?:#\s*)?\d+|s\d{1,2}\s*e\d{1,3}|(?:HBO|Netflix|Disney\+|Prime Video|Apple TV\+?)\s+(?:original\s+)?(?:series|show)|(?:tv|television|limited|miniseries)\s+(?:series|show)|series\s+premiere)\b/i.test(
    text,
  );
}
export function episodeCue(text: string) {
  return /\b(?:episodes?\s*(?:#\s*)?\d+|s\d{1,2}\s*e\d{1,3}|episode\s+(?:one|two|three|four|five|six|seven|eight|nine|ten))\b/i.test(
    text,
  );
}
export function multipleReviewCue(text: string) {
  return (
    /\breview\b[^\n]{0,80}(?:\+|\band\b|\bvs\.?\b)[^\n]{0,80}\breview\b/i.test(
      text,
    ) ||
    /\b(?:ranking|ranked|tier list|review bomb(?:ed|ing)?|trailer reaction|trailer breakdown|box office report)\b/i.test(
      text,
    )
  );
}
// Explicit multiple-review metadata overrides an AI assertion of single scope.
// A generic podcast or a list of background topics is not on its own a block.
export function candidateMultiReview(source: Source) {
  return (
    /\breview\b[^\n]{0,20}(?:[!?.]\s*)?\bplus\b[^\n]{1,100}/i.test(
      source.title,
    ) ||
    /\b(?:two|three|four|five|six|[2-9])\s+(?:(?:big|new|full)\s+)?(?:movie|film|series|tv|television)\s+reviews\b/i.test(
      source.description,
    )
  );
}
function yearFromDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}/.test(date) ? Number(date.slice(0, 4)) : null;
}
export function explicitlyYear(text: string, year: number) {
  return new RegExp(
    "(?:\\(" +
      year +
      "\\)|\\b" +
      year +
      "\\s+(?:film|movie|series|remake|original)\\b|\\b(?:film|movie|series)\\s+(?:from\\s+)?" +
      year +
      "\\b)",
    "i",
  ).test(text);
}
export function identityIssue(
  identity: Identity,
  source: Source,
  transcript?: string,
  candidate = false,
  allowExactEpisode = false,
) {
  const episodeScope =
    candidate &&
    allowExactEpisode &&
    identity.scope === "episode" &&
    identity.medium === "tv";
  if (identity.status !== "review" || !identity.title || !identity.medium)
    return "not_a_confirmed_review";
  if (!["whole", "season"].includes(identity.scope) && !episodeScope)
    return "episode_multiple_or_unknown_scope";
  if (
    identity.medium !== "tv" &&
    (identity.scope !== "whole" || identity.season !== null)
  )
    return "invalid_scope";
  if (
    identity.medium === "tv" &&
    identity.scope === "whole" &&
    identity.season !== null
  )
    return "invalid_scope";
  if (
    identity.medium === "tv" &&
    (identity.scope === "season" || episodeScope) &&
    (!Number.isInteger(identity.season) || (identity.season ?? 0) < 1)
  )
    return "season_unknown";
  if (
    episodeScope &&
    (!Number.isInteger(identity.episode) || (identity.episode ?? 0) < 1)
  )
    return "episode_unknown";
  if (!episodeScope && identity.episode != null) return "invalid_scope";
  const text = source.title + "\n" + source.description;
  const evidenceSources = [source.title, source.description, transcript ?? ""];
  // Thumbnail is a conflict signal, never the sole textual proof of an identity.
  if (
    !identity.evidence ||
    !evidenceSources.some((s) => containsExactWords(s, identity.evidence))
  )
    return "unverified_identity_evidence";
  if (
    !titleMention(text, identity.title, candidate) &&
    !titleMention(transcript ?? "", identity.title, candidate)
  )
    return "title_not_in_source";
  if (/\bthe merri hour\b/i.test(source.title)) return "multi_topic_show";
  if (candidate && candidateMultiReview(source))
    return "multi_review_or_commentary";
  if (
    candidate &&
    transcript &&
    words(transcript).length < 200 &&
    /\b(?:watch|see|check out) (?:my|our|the) full\b[^\n]{0,100}\breview\b/i.test(
      source.description,
    )
  )
    return "promotional_excerpt";
  if (
    candidate &&
    identity.medium === "movie" &&
    /\bs\d{1,2}\s+(?:review|recap|finale)\b/i.test(
      source.title + " " + (identity.thumbnailText ?? ""),
    )
  )
    return "film_tv_conflict";
  if (candidate && identity.medium === "tv") {
    const seasonCue = /\b(?:season\s*|s)(\d{1,2})\b/gi;
    const seasons = [
      ...(source.title + " " + (identity.thumbnailText ?? "")).matchAll(
        seasonCue,
      ),
    ].map((m) => Number(m[1]));
    if (
      seasons.length &&
      ((identity.scope !== "season" && !episodeScope) ||
        seasons.some((n) => n !== identity.season))
    )
      return "wrong_season";
    if (
      !episodeScope &&
      /\b(?:first\s+(?:\d+|two|three|four|five|six)\s+episodes|episodes?\s+(?:one|two|three|four|five|six)\b|s\d{1,2}\s*e\d{1,3})/i.test(
        source.title + " " + (identity.thumbnailText ?? ""),
      )
    )
      return "episode_not_season";
  }
  if (multipleReviewCue(source.title)) return "multi_review_or_commentary";
  if (
    identity.medium === "movie" &&
    (televisionCue(
      source.title.replace(/^Half in the Bag Episode \d+\s*/i, ""),
    ) ||
      televisionCue(identity.thumbnailText ?? "") ||
      televisionCue(identity.evidence))
  )
    return "film_tv_conflict";
  // A numbered episode is not a whole-season verdict. Allow film-review
  // podcasts labelled with an episode number only when there is explicit film evidence.
  if (
    identity.medium === "tv" &&
    !episodeScope &&
    (episodeCue(source.title) ||
      episodeCue(identity.thumbnailText ?? "") ||
      episodeCue(identity.evidence))
  )
    return "episode_not_season";
  if (
    identity.year !== null &&
    (!Number.isInteger(identity.year) ||
      identity.year < 1888 ||
      identity.year > 2100)
  )
    return "invalid_year";
  return null;
}
export function targetIssue(
  identity: Identity,
  source: Source,
  target: Target,
  transcript?: string,
  candidate = false,
  allowExactEpisode = false,
) {
  const issue = identityIssue(
    identity,
    source,
    transcript,
    candidate,
    allowExactEpisode,
  );
  if (issue) return issue;
  if (
    identity.medium !== target.medium ||
    catalogueTitle(identity.title ?? "", candidate) !==
      catalogueTitle(target.title, candidate)
  )
    return "wrong_target";
  const normalizedTitle = catalogueTitle(target.title, candidate);
  const normalizedVideo = " " + normalizeTitle(source.title) + " ";
  const index = normalizedVideo.indexOf(" " + normalizedTitle + " ");
  if (index >= 0 && target.medium === "movie") {
    const suffix = normalizedVideo
      .slice(index + normalizedTitle.length + 1)
      .trim();
    if (
      /^(?:(?:part|chapter|volume|vol)\s+\w+|(?:[2-9]|[1-9]\d|ii|iii|iv|vi|vii|viii|ix)\b)/i.test(
        suffix,
      )
    )
      return "sequel_conflict";
  }

  if (target.medium === "tv" && target.season !== identity.season)
    return "wrong_season";
  if (
    allowExactEpisode &&
    (target.episode ?? null) !== (identity.episode ?? null)
  )
    return "wrong_episode";
  const year = yearFromDate(target.releaseDate);
  const release = Date.parse(target.releaseDate);
  const published = Date.parse(source.publishedAt);
  if (
    year === null ||
    !Number.isFinite(release) ||
    !Number.isFinite(published) ||
    release > published + 14 * 86400000
  )
    return "release_date_unverified";
  const explicit = source.title.match(/\((19\d{2}|20\d{2})\)/);
  if (explicit && Number(explicit[1]) !== year) return "wrong_release_year";
  if (identity.year !== null && identity.year !== year)
    return "wrong_release_year";
  // Older film attachments need independent version evidence. A new review of
  // a 2001 film with only its name is exactly the Harry Potter failure case.
  if (target.medium === "movie" && published - release > 366 * 86400000) {
    const yearEvidence = [
      source.title,
      source.description,
      identity.evidence ?? "",
      transcript ?? "",
    ].some((s) => explicitlyYear(s, year));
    if (!yearEvidence) return "older_film_version_unconfirmed";
  }
  return null;
}
export function thumbnailForVideo(videoId: string, url: unknown) {
  if (!/^[\w-]{11}$/.test(videoId) || typeof url !== "string") return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" &&
      ["i.ytimg.com", "img.youtube.com"].includes(u.hostname) &&
      u.pathname.startsWith("/vi/" + videoId + "/") &&
      !u.username &&
      !u.password &&
      !u.port
      ? u.href
      : null;
  } catch {
    return null;
  }
}
// Numeric scores must be literally present, not invented from sentiment. An
// explicit 0/10 is valid; 0 in the DB remains the old no-numeric-rating sentinel.
export function numericRating(
  evidence: string | null,
  transcript: string,
  candidate = false,
  ratingUnit?: "deweys",
): number | null {
  if (
    !evidence ||
    evidence.length > 220 ||
    !containsExactWords(transcript, evidence)
  )
    return null;
  let normalized = evidence.toLowerCase().replace(/½/g, ".5");
  if (candidate) {
    const nums: Record<string, string> = {
      zero: "0",
      one: "1",
      two: "2",
      three: "3",
      four: "4",
      five: "5",
      six: "6",
      seven: "7",
      eight: "8",
      nine: "9",
      ten: "10",
      hundred: "100",
    };
    normalized = normalized.replace(
      /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|hundred)\b/g,
      (w) => nums[w]!,
    );
    normalized = normalized
      .replace(/\b(\d+)\s+point\s+(\d)\b/g, "$1.$2")
      .replace(/\b(\d+)\s+and a half\b/g, "$1.5");
  }
  // Named *units* on a literal numeric scale are not invented scores. Only
  // the trusted channel-specific V6 caller enables the unit; evidence is
  // checked verbatim before normalization.
  if (ratingUnit === "deweys") {
    normalized = normalized.replace(
      /\b(\d+(?:\.\d+)?)\s+deweys?\s+out of\s+5\b/g,
      "$1 out of 5",
    );
  }
  const matches = [
    ...normalized.matchAll(
      /\b(\d{1,3}(?:\.\d+)?)\s*(?:\/|out of)\s*(4|5|10|100)\b/g,
    ),
  ];
  if (matches.length !== 1) return null;
  const value = Number(matches[0]?.[1]),
    max = Number(matches[0]?.[2]);
  return Number.isFinite(value) && value >= 0 && value <= max
    ? Math.round((value / max) * 100) / 10
    : null;
}
export function checkedQuote(quote: string | null, transcript: string) {
  const q = quote
    ?.trim()
    .replace(/^[“"]|[”"]$/g, "")
    .trim();
  if (
    !q ||
    /\[Speaker:/i.test(q) ||
    q.length < 12 ||
    q.length > 180 ||
    words(q).length < 4 ||
    !/[.!?]$/.test(q)
  )
    return null;
  if (
    /https?:|subscribe|patreon|sponsor(?:ed)?|affiliate|\b(?:link in (?:the )?description|use code)\b/i.test(
      q,
    )
  )
    return null;
  return containsExactWords(transcript, q) ? q : null;
}
// These are our editorial mappings, not invented numerical scores.
export const DOUBLE_TOASTED_CHANNEL = "UCp4cuWZKxR5ZNbcWrP1DozA";
export const PERRI_NEMIROFF_CHANNEL = "UCfAbP-5o1PfYwbUqdX-ay1w";
export const KERMODE_MAYO_CHANNEL = "UCErmMCK1sHF-kCtyHpuSXtQ";
export function isSecondhand(text: string | null) {
  return /\b(?:from (?:the way|what) you (?:describe|say|said|tell)|as you describe it|(?:i haven['’]t|i have not|i didn['’]t|i did not) (?:actually |personally |even )?(?:seen|see|watch|watched) (?:it|the film|this|the movie)\b)/i.test(
    text ?? "",
  );
}
export function namedRating(
  text: string | null,
): "positive" | "negative" | "borderline" | null {
  const lower = (text ?? "")
    .toLowerCase()
    .replace(/matinée/g, "matinee")
    .replace(/[’‘]/g, "'");
  // Multiple categories in a single excerpt cannot establish the latest/final rating.
  const positive = /\b(?:better than sex|full price|matinees?)\b/.test(lower);
  const negative = /\b(?:some ol'? bullshit|fuck you)\b/.test(lower);
  const borderline =
    /\b(?:rentals?|(?:low|lowest(?: of)?|lower(?: end of(?: (?:a|the))?)?) matinees?)\b/.test(
      lower,
    );
  if (borderline || (positive && negative)) return "borderline";
  return positive ? "positive" : negative ? "negative" : null;
}
export function channelRatingPolicy(channelId: string): string | null {
  if (channelId === DOUBLE_TOASTED_CHANNEL)
    return "Double Toasted uses named price-tier ratings. Better than sex, full price and ordinary/high matinee = recommend (a matinee is qualified). Low/lowest matinee and any rental = borderline, no binary vote from that rating alone. Some ol' bullshit or a clearly stated final bottom-tier rating = skip. Never convert these to numerical scores. A borderline rating can only be scored if distinct explicit overall recommendation/discouragement evidence is present and consistent across the channel's applicable reviewers. If ratings disagree or the panel's position cannot be established, return null.";
  if (channelId === KERMODE_MAYO_CHANNEL)
    return "Mark Kermode is the designated reviewer; Simon Mayo's questions, summaries, responses based on hearing Mark's description, and listener correspondence must never be treated as Mark's verdict. Confirm Mark's own words and whether he actually reviewed this title.";
  return null;
}
// A clearly middle-ground conclusion is not a binary recommendation. Only
// apply this narrow guard to chosen overall evidence, not isolated criticism.
export function explicitlyLukewarm(evidence: string | null) {
  const text = evidence ?? "";
  if (
    /\b(?:recommend|worth (?:watching|seeing)|skip (?:it|this|the (?:movie|film))|do not watch|don't watch)\b/i.test(
      text,
    )
  )
    return false;
  return (
    /\b(?:pretty|just|very|completely) average (?:movie|film|show|series)\b/i.test(
      text,
    ) ||
    /\bnot (?:a )?(?:very )?bad\b[^.!?]{0,100}\b(?:not (?:a )?(?:very )?(?:good|great)|not great)\b/i.test(
      text,
    )
  );
}
// Do not turn a review explicitly scoped to the first season into a series vote.
// A casual reference to a prior season is not enough on its own.
export function explicitFirstSeasonScope(
  identity: Identity,
  transcript: string,
) {
  return (
    identity.medium === "tv" &&
    identity.scope === "whole" &&
    /\b(?:this (?:is|was) (?:a|an|the) [^.!?]{0,70}first season|(?:i|we) (?:watched|reviewed|saw) (?:the )?first season)\b/i.test(
      transcript,
    )
  );
}
export function adjudicate(
  extraction: Extraction,
  verification: Verification,
  transcript: string,
  channelId?: string,
  candidate = false,
  advanced = false,
) {
  const held = (reason: string) => ({
    status: "held" as const,
    reason,
    recommend: null,
    score: 0,
    snippet: null,
    verdictEvidence: null,
  });
  if (verification.identity !== "confirmed")
    return held("identity_not_confirmed");
  if (extraction.identity.status !== "review")
    return held("not_a_confirmed_review");
  if (extraction.recommend === null || extraction.basis === "none")
    return held("no_clear_verdict");
  const evidence = extraction.verdictEvidence;
  if (!verification.firsthandVerdictSupported || isSecondhand(evidence))
    return held("firsthand_verdict_unconfirmed");
  if (!verification.channelVerdictSupported)
    return held("channel_verdict_unconfirmed");
  if (
    extraction.identity.medium === "movie" &&
    /\b(?:(?:second|third|next|another|first) season|season (?:one|two|three|\d+)|this episode|episodes? \d+|games? of the year)\b/i.test(
      [evidence, extraction.quote].join(" "),
    )
  )
    return held("movie_evidence_medium_conflict");
  if (
    !evidence ||
    evidence.length > 240 ||
    words(evidence).length < (extraction.basis === "rating" ? 2 : 3) ||
    !containsExactWords(transcript, evidence)
  )
    return held("verdict_evidence_missing");
  if (
    !verification.verdictSupported ||
    verification.recommend !== extraction.recommend
  )
    return held("verifier_disagrees");
  const rating = numericRating(
    extraction.ratingEvidence,
    transcript,
    candidate,
    advanced && channelId === PERRI_NEMIROFF_CHANNEL ? "deweys" : undefined,
  );
  if (advanced && rating === null && explicitlyLukewarm(evidence))
    return held("neutral_verdict");
  const named =
    channelId === DOUBLE_TOASTED_CHANNEL &&
    extraction.ratingEvidence &&
    containsExactWords(transcript, extraction.ratingEvidence)
      ? namedRating(extraction.ratingEvidence)
      : null;
  const rec = extraction.recommend;
  if (channelId === DOUBLE_TOASTED_CHANNEL) {
    const evidenceRating = namedRating(evidence);
    const quoteRating = namedRating(extraction.quote);
    if (
      named === "borderline" ||
      evidenceRating === "borderline" ||
      quoteRating === "borderline"
    ) {
      // A borderline rating by itself cannot justify an explicit or rating-based vote.
      // It can coexist with a distinct explicit overall recommendation.
      if (extraction.basis !== "explicit" || evidenceRating !== null)
        return held("borderline_channel_rating");
    }
    const strong =
      named === "positive" || named === "negative" ? named : evidenceRating;
    if ((strong === "positive" && !rec) || (strong === "negative" && rec))
      return held("channel_rating_verdict_conflict");
    // Disallow a hallucinated numeric proxy for a named rating.
    if (named !== null && rating !== null) return held("rating_not_verifiable");
  }
  if (
    extraction.basis === "rating" &&
    ((rating === null && named !== "positive" && named !== "negative") ||
      !containsExactWords(evidence, extraction.ratingEvidence))
  )
    return held("rating_not_verifiable");
  if (candidate && rating === 5 && extraction.basis === "rating")
    return held("borderline_numeric_rating");
  if (
    rating !== null &&
    !(
      candidate &&
      rating === 5 &&
      extraction.basis === "explicit" &&
      !containsExactWords(evidence, extraction.ratingEvidence)
    ) &&
    rating >= 5 !== rec
  )
    return held("rating_verdict_conflict");
  return {
    status: "verified" as const,
    reason: null,
    recommend: rec,
    score: rating ?? 0,
    snippet:
      verification.quoteSupported &&
      !isSecondhand(extraction.quote) &&
      !(
        channelId === DOUBLE_TOASTED_CHANNEL &&
        namedRating(extraction.quote) === "borderline"
      )
        ? checkedQuote(extraction.quote, transcript)
        : null,
    verdictEvidence: evidence,
  };
}

// Runtime validation is additional to the provider schema, including refusals/errors.
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const nullableString = (v: unknown) => v === null || typeof v === "string";
const nullableInteger = (v: unknown) => v === null || Number.isInteger(v);
const nullableBool = (v: unknown) => v === null || typeof v === "boolean";
export function isIdentity(v: unknown): v is Identity {
  return (
    object(v) &&
    ["review", "not_review", "uncertain"].includes(v.status as string) &&
    nullableString(v.title) &&
    (v.medium === null ||
      ["movie", "tv", "game"].includes(v.medium as string)) &&
    nullableInteger(v.year) &&
    nullableInteger(v.season) &&
    ["whole", "season", "episode", "multiple", "unknown"].includes(
      v.scope as string,
    ) &&
    nullableString(v.evidence) &&
    nullableString(v.thumbnailText)
  );
}
export function isExtraction(v: unknown): v is Extraction {
  return (
    object(v) &&
    isIdentity(v.identity) &&
    nullableBool(v.recommend) &&
    ["explicit", "rating", "none"].includes(v.basis as string) &&
    nullableString(v.verdictEvidence) &&
    nullableString(v.ratingEvidence) &&
    nullableString(v.quote)
  );
}
export function isVerification(v: unknown): v is Verification {
  return (
    object(v) &&
    ["confirmed", "contradicted", "uncertain"].includes(v.identity as string) &&
    nullableBool(v.recommend) &&
    typeof v.verdictSupported === "boolean" &&
    typeof v.quoteSupported === "boolean" &&
    typeof v.firsthandVerdictSupported === "boolean" &&
    typeof v.channelVerdictSupported === "boolean"
  );
}
