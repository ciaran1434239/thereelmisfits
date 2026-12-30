import test from "node:test";
import assert from "node:assert/strict";
import {
  identityIssue,
  targetIssue,
  adjudicate,
  namedRating,
  DOUBLE_TOASTED_CHANNEL,
  isSecondhand,
  checkedQuote,
  numericRating,
  thumbnailForVideo,
  isExtraction,
  containsExactWords,
} from "../lib/reviews/policy.ts";
import { chooseTmdbMatch } from "../lib/reviews/resolve.ts";
import {
  classifyMetadata,
  extractReview,
  verifyReview,
} from "../lib/reviews/model.ts";
import { parseWebVTT } from "../lib/reviews/source.ts";

const source = (title, desc = "", publishedAt = "2026-12-26T01:44:43Z") => ({
  videoId: "cbLWZzLTRjY",
  title,
  description: desc,
  thumbnailUrl: "https://i.ytimg.com/vi/cbLWZzLTRjY/hqdefault.jpg",
  publishedAt,
  channelId: "UC_TEST",
});
const identity = (title, medium = "movie", extras = {}) => ({
  status: "review",
  title,
  medium,
  year: null,
  season: null,
  scope: "whole",
  evidence: title,
  thumbnailText: null,
  ...extras,
});
const target = (title, releaseDate, medium = "movie", season = null) => ({
  id: 1,
  title,
  releaseDate,
  medium,
  season,
});
const hp = "Harry Potter and the Philosopher's Stone";
test("Harry Potter movie title is contradicted by HBO episode thumbnail", () => {
  const s = source(hp + " REVIEW");
  const i = identity(hp, "movie", { thumbnailText: "HBO Episodes 1 + 2" });
  assert.equal(identityIssue(i, s), "film_tv_conflict");
  assert.equal(
    chooseTmdbMatch(
      i,
      s,
      [{ id: 671, title: hp, release_date: "2001-11-16" }],
      [],
    ),
    null,
  );
});
test("even without thumbnail text an old film match needs explicit version evidence", () => {
  const s = source(hp + " REVIEW");
  assert.equal(
    targetIssue(identity(hp), s, target(hp, "2001-11-16")),
    "older_film_version_unconfirmed",
  );
});
test("episode review cannot count toward full Harry Potter season", () => {
  const s = source(
    hp + " REVIEW",
    "HBO Harry Potter is a review of Episodes 1 + 2",
  );
  const i = identity("Harry Potter", "tv", {
    season: 1,
    scope: "episode",
    evidence: "Episodes 1 + 2",
  });
  assert.equal(identityIssue(i, s), "episode_multiple_or_unknown_scope");
});
test("legitimate explicitly dated retrospective resolves by release year", () => {
  const s = source("Dune (1984) Retrospective/Review");
  const i = identity("Dune", "movie", { year: 1984, evidence: "Dune (1984)" });
  const result = chooseTmdbMatch(
    i,
    s,
    [
      { id: 1, title: "Dune", release_date: "1984-12-14" },
      { id: 2, title: "Dune", release_date: "2021-09-15" },
    ],
    [],
  );
  assert.equal(result?.id, 1);
});
test("Cape Fear original cannot attach to remake", () => {
  const s = source("CAPE FEAR (1962) Movie Review");
  assert.equal(
    targetIssue(
      identity("Cape Fear", "movie", { year: 1962 }),
      s,
      target("Cape Fear", "1991-11-13"),
    ),
    "wrong_release_year",
  );
});
test("multiple remakes with no explicit year cannot be chosen by popularity", () => {
  const s = source("The Order Review");
  const i = identity("The Order");
  assert.equal(
    chooseTmdbMatch(
      i,
      s,
      [
        { id: 1, title: "The Order", release_date: "2003-01-01" },
        { id: 2, title: "The Order", release_date: "2024-01-01" },
      ],
      [],
    ),
    null,
  );
});
test("Moana 2 and The Mummy cannot be attached to a partial title", () => {
  assert.equal(
    targetIssue(
      identity("Moana"),
      source("Moana 2 Review"),
      target("Moana", "2026-10-01"),
    ),
    "sequel_conflict",
  );
  assert.equal(
    chooseTmdbMatch(
      identity("Lee Cronin's The Mummy"),
      source("Lee Cronin's The Mummy (2026) Movie Review"),
      [{ id: 1, title: "The Mummy", release_date: "1999-04-16" }],
      [],
    ),
    null,
  );
});
test("multi-title review and trailer reviews are held", () => {
  assert.equal(
    identityIssue(
      identity("Inside Out 2"),
      source("Inside Out 2 Review + The Boys Season 4 Review"),
    ),
    "multi_review_or_commentary",
  );
  assert.equal(
    identityIssue(identity("Film"), source("Film trailer reaction")),
    "multi_review_or_commentary",
  );
});
test("TV season with specified season date can match, never a numbered episode", () => {
  const s = source("The Boys Season 5 Review");
  const i = identity("The Boys", "tv", {
    scope: "season",
    season: 5,
    year: 2026,
    evidence: "The Boys Season 5",
  });
  const show = {
    id: 99,
    name: "The Boys",
    first_air_date: "2019-07-26",
    season_air_date: "2026-04-01",
  };
  assert.equal(chooseTmdbMatch(i, s, [], [show])?.season, 5);
  assert.equal(
    chooseTmdbMatch(i, s, [], [{ ...show, season_air_date: undefined }]),
    null,
  );
});
test("same canonical title in both media needs distinct medium evidence", () => {
  const i = identity("Signal");
  const movies = [{ id: 1, title: "Signal", release_date: "2026-10-01" }],
    shows = [{ id: 2, name: "Signal", first_air_date: "2026-10-01" }];
  assert.equal(
    chooseTmdbMatch(i, source("Signal Review"), movies, shows),
    null,
  );
  assert.equal(
    chooseTmdbMatch(i, source("Signal Movie Review"), movies, shows)?.id,
    1,
  );
});
const transcript =
  "I really liked the performances. Honestly, the movie is not worth watching. I give it a 3 out of 10. I would skip it.";
const extraction = {
  identity: identity("Film"),
  recommend: false,
  basis: "explicit",
  verdictEvidence: "I would skip it.",
  ratingEvidence: "3 out of 10",
  quote: "I would skip it.",
};
const verification = {
  identity: "confirmed",
  recommend: false,
  verdictSupported: true,
  quoteSupported: true,
  firsthandVerdictSupported: true,
  channelVerdictSupported: true,
};
test("explicit verdict backed by transcript and second verifier may score", () => {
  assert.equal(
    adjudicate(extraction, verification, transcript).recommend,
    false,
  );
  assert.equal(adjudicate(extraction, verification, transcript).score, 3);
  assert.equal(
    adjudicate(extraction, verification, transcript).snippet,
    "I would skip it.",
  );
});
test("cannot publish on invented evidence, uncertain verdict, wrong identity or verifier disagreement", () => {
  assert.equal(
    adjudicate(
      { ...extraction, verdictEvidence: "This film is a masterpiece." },
      verification,
      transcript,
    ).status,
    "held",
  );
  assert.equal(
    adjudicate({ ...extraction, recommend: null }, verification, transcript)
      .status,
    "held",
  );
  assert.equal(
    adjudicate(
      extraction,
      { ...verification, identity: "contradicted" },
      transcript,
    ).status,
    "held",
  );
  assert.equal(
    adjudicate(extraction, { ...verification, recommend: true }, transcript)
      .status,
    "held",
  );
});
test("quote is optional; verifier can withhold cherry-picked praise without flipping verdict", () => {
  const result = adjudicate(
    { ...extraction, quote: "I really liked the performances." },
    { ...verification, quoteSupported: false },
    transcript,
  );
  assert.equal(result.recommend, false);
  assert.equal(result.snippet, null);
});
test("quotes must be contiguous and complete, not paraphrased or stitched", () => {
  assert.equal(checkedQuote("I really liked the movie.", transcript), null);
  assert.equal(
    checkedQuote("I really liked ... I would skip it.", transcript),
    null,
  );
  assert.equal(
    checkedQuote("I would skip it.", transcript),
    "I would skip it.",
  );
  assert.equal(
    containsExactWords("I cannot recommend this", "I can recommend this"),
    false,
  );
});
test("numeric rating is never fabricated; explicit 0 and fractional ratings preserved", () => {
  assert.equal(numericRating("4 out of 5", "I give it 4 out of 5."), 8);
  assert.equal(numericRating("0 out of 10", "It gets 0 out of 10."), 0);
  assert.equal(numericRating("3.5 out of 4", "It gets 3.5 out of 4."), 8.8);
  assert.equal(numericRating("4 out of 5", "I liked the movie."), null);
  assert.equal(numericRating("11 out of 10", "I give it 11 out of 10."), null);
  assert.equal(
    adjudicate(
      { ...extraction, ratingEvidence: "8 out of 10" },
      verification,
      transcript + " I give it 8 out of 10.",
    ).status,
    "held",
  );
  assert.equal(
    adjudicate(
      { ...extraction, ratingEvidence: null },
      verification,
      transcript,
    ).score,
    0,
  );
});
test("rating-based recommendation requires verified literal rating evidence", () => {
  const t = "I give it 0 out of 10.";
  const e = {
    ...extraction,
    basis: "rating",
    verdictEvidence: "0 out of 10",
    ratingEvidence: "0 out of 10",
    quote: null,
  };
  assert.equal(adjudicate(e, verification, t).recommend, false);
  assert.equal(
    adjudicate({ ...e, ratingEvidence: "10 out of 10" }, verification, t)
      .status,
    "held",
  );
});
test("thumbnail URL restricted to that video on trusted YouTube CDN", () => {
  assert.ok(
    thumbnailForVideo(
      "cbLWZzLTRjY",
      "https://i.ytimg.com/vi/cbLWZzLTRjY/hqdefault.jpg",
    ),
  );
  assert.equal(
    thumbnailForVideo(
      "cbLWZzLTRjY",
      "https://example.com/vi/cbLWZzLTRjY/hqdefault.jpg",
    ),
    null,
  );
  assert.equal(
    thumbnailForVideo(
      "cbLWZzLTRjY",
      "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
    ),
    null,
  );
});
test("malformed provider output fails runtime validation", () => {
  assert.equal(
    isExtraction({
      identity: identity("Film"),
      recommend: "false",
      basis: "explicit",
    }),
    false,
  );
  assert.equal(isExtraction(extraction), true);
});
test("VTT parser keeps head and tail, removes timestamp and rolling overlap", () => {
  const vtt =
    "WEBVTT\n\n00:00:00.000 --> 00:00:10.000\nI am reviewing the original 2001 film today.\n\n00:00:10.000 --> 00:00:20.000\nfilm today. This is the whole rating. I recommend it.";
  const text = parseWebVTT(vtt);
  assert.ok(text?.startsWith("I am reviewing"));
  assert.ok(text?.endsWith("I recommend it."));
  assert.equal(parseWebVTT("<html>Error</html>"), null);
  assert.equal(
    parseWebVTT(
      "WEBVTT\n\n00:00:00.000 --> 00:00:10.000\n" + "word ".repeat(25000),
    ),
    null,
  );
});
test("actual model request includes image and strict schema; refuses incomplete output", async () => {
  const original = globalThis.fetch;
  try {
    let body;
    globalThis.fetch = async (_, opts) => {
      body = JSON.parse(opts.body);
      return Response.json({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify(
                identity(hp, "movie", { thumbnailText: "HBO Episodes 1 + 2" }),
              ),
            },
          },
        ],
      });
    };
    const result = await classifyMetadata(
      source(hp + " REVIEW"),
      "fake-test-key",
    );
    assert.equal(result?.thumbnailText, "HBO Episodes 1 + 2");
    assert.equal(body.response_format.json_schema.strict, true);
    assert.ok(body.messages[1].content.some((p) => p.type === "image_url"));
    globalThis.fetch = async () =>
      Response.json({
        choices: [
          {
            finish_reason: "length",
            message: { content: JSON.stringify(extraction) },
          },
        ],
      });
    assert.equal(
      await extractReview(source("Film Review"), transcript, "fake-test-key"),
      null,
    );
    globalThis.fetch = async () =>
      Response.json({
        choices: [
          {
            finish_reason: "stop",
            message: {
              refusal: "cannot answer",
              content: JSON.stringify(verification),
            },
          },
        ],
      });
    assert.equal(
      await verifyReview(
        source("Film Review"),
        transcript,
        target("Film", "2026-12-01"),
        extraction,
        "fake-test-key",
      ),
      null,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("Hold mixed programmes and movie evidence about a series", () => {
  assert.equal(
    identityIssue(
      identity("Nobody 2"),
      source("Nobody 2 Review - The Merri Hour"),
    ),
    "multi_topic_show",
  );
  const quote = "Netflix should renew it for a second season.";
  for (const field of ["quote", "verdictEvidence"]) {
    assert.equal(
      adjudicate(
        { ...extraction, [field]: quote },
        verification,
        transcript + " " + quote,
      ).reason,
      "movie_evidence_medium_conflict",
    );
  }
});

test("firsthand verdict and panel attribution are required; secondhand quotes are suppressed", () => {
  const q =
    "It sounds from the way you describe it as though it is that film again.";
  assert.equal(isSecondhand(q), true);
  assert.equal(
    adjudicate(
      { ...extraction, verdictEvidence: q },
      verification,
      transcript + " " + q,
    ).reason,
    "firsthand_verdict_unconfirmed",
  );
  assert.equal(
    adjudicate({ ...extraction, quote: q }, verification, transcript + " " + q)
      .snippet,
    null,
  );
  assert.equal(
    adjudicate(
      extraction,
      { ...verification, firsthandVerdictSupported: false },
      transcript,
    ).reason,
    "firsthand_verdict_unconfirmed",
  );
  assert.equal(
    adjudicate(
      extraction,
      { ...verification, channelVerdictSupported: false },
      transcript,
    ).reason,
    "channel_verdict_unconfirmed",
  );
});
test("Double Toasted named ratings are consistent, borderline ratings need a distinct verdict", () => {
  for (const [label, expected] of [
    ["high full price", "positive"],
    ["low matinee", "borderline"],
    ["lowest of matinees", "borderline"],
    ["high rental", "borderline"],
    ["matinee", "positive"],
    ["some ol' bullshit", "negative"],
    ["full price or rental", "borderline"],
  ]) {
    assert.equal(namedRating(label), expected);
    const evidence = "I give it a " + label + ".";
    const e = {
      ...extraction,
      basis: "rating",
      recommend: expected !== "negative",
      verdictEvidence: evidence,
      ratingEvidence: label,
      quote: evidence,
    };
    const result = adjudicate(
      e,
      { ...verification, recommend: e.recommend },
      evidence,
      DOUBLE_TOASTED_CHANNEL,
    );
    if (expected === "borderline")
      assert.equal(result.reason, "borderline_channel_rating");
    else {
      assert.equal(result.status, "verified");
      assert.equal(result.score, 0);
    }
    const fakeExplicit = adjudicate(
      { ...e, basis: "explicit" },
      { ...verification, recommend: e.recommend },
      evidence,
      DOUBLE_TOASTED_CHANNEL,
    );
    if (expected === "borderline") assert.equal(fakeExplicit.status, "held");
  }
  const t =
    "I give it a low matinee. I recommend watching this movie on a discount.";
  const e = {
    ...extraction,
    recommend: true,
    basis: "explicit",
    ratingEvidence: "low matinee",
    verdictEvidence: "I recommend watching this movie on a discount.",
    quote: "I give it a low matinee.",
  };
  assert.equal(
    adjudicate(
      e,
      { ...verification, recommend: true },
      t,
      DOUBLE_TOASTED_CHANNEL,
    ).status,
    "verified",
  );
  assert.equal(
    adjudicate(
      {
        ...e,
        ratingEvidence: "full price",
        verdictEvidence: "I give it a full price.",
        recommend: false,
      },
      verification,
      "I give it a full price.",
      DOUBLE_TOASTED_CHANNEL,
    ).status,
    "held",
  );
});

test("WebVTT preserves real speaker changes without repeating the same voice label", () => {
  const vtt =
    "WEBVTT\n\n00:00:00.000 --> 00:00:05.000\n<v Mark Kermode>I saw it yesterday and found it boring.</v>\n\n00:00:05.000 --> 00:00:10.000\n<v Mark Kermode>I would skip this film.</v>\n\n00:00:10.000 --> 00:00:15.000\n<v Simon Mayo>It sounds from the way you describe it like a disappointment.</v>";
  const parsed = parseWebVTT(vtt);
  assert.match(parsed, /\[Speaker: Mark Kermode\] I saw it/);
  assert.match(parsed, /I would skip this film\. \[Speaker: Simon Mayo\]/);
  assert.equal(parsed.match(/Speaker: Mark Kermode/g).length, 1);
  assert.equal(
    checkedQuote(
      "[Speaker: Mark Kermode] I saw it yesterday and found it boring.",
      parsed,
    ),
    null,
  );
});

test("untagged captions after an identified speaker do not inherit their name", () => {
  const vtt =
    "WEBVTT\n\n00:00:00.000 --> 00:00:05.000\n<v Mark>I saw this film yesterday and thought it was awful.</v>\n\n00:00:05.000 --> 00:00:10.000\nWhat do you mean by the ending of the movie?";
  assert.match(parseWebVTT(vtt), /\[Speaker: unknown\] What do you mean/);
});
