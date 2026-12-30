import test from "node:test";
import assert from "node:assert/strict";
import {
  adjudicate,
  explicitlyLukewarm,
  explicitFirstSeasonScope,
  numericRating,
  PERRI_NEMIROFF_CHANNEL,
} from "../lib/reviews/policy.ts";
import {
  creditCorroboratedMovie,
  resolveV6Target,
} from "../lib/reviews/candidate-v6.ts";
import { evaluateCandidate } from "../lib/reviews/candidate.ts";

const source = {
  title: "Example Film movie review",
  description: "",
  publishedAt: "2026-12-20T00:00:00Z",
  thumbnailUrl: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
  videoId: "abcdefghijk",
  channelId: "UC_TEST",
};
const identity = {
  status: "review",
  title: "Example Film",
  medium: "movie",
  year: null,
  season: null,
  scope: "whole",
  evidence: "Example Film",
  thumbnailText: null,
};
const stored = {
  id: 123,
  medium: "movie",
  season: null,
  channelId: source.channelId,
};
const hit = {
  id: 123,
  title: "Example Film",
  release_date: "2026-12-01",
  credits: {
    cast: [
      { name: "Jane Example", order: 0 },
      { name: "John Example", order: 1 },
    ],
    crew: [{ name: "Mary Director", job: "Director" }],
  },
};
const transcript =
  "Example Film is a movie directed by Mary Director. Jane Example stars. I absolutely recommend this film.";
const verification = {
  identity: "confirmed",
  recommend: true,
  verdictSupported: true,
  quoteSupported: true,
  firsthandVerdictSupported: true,
  channelVerdictSupported: true,
};
const proposal = {
  identity,
  recommend: true,
  basis: "explicit",
  verdictEvidence: "I absolutely recommend this film.",
  ratingEvidence: null,
  quote: null,
};
test("credit fallback requires distinct actual credits, medium, title, compatible year and exact stored candidate", () => {
  assert.equal(
    creditCorroboratedMovie(identity, source, transcript, stored, hit)?.id,
    123,
  );
  assert.equal(
    creditCorroboratedMovie(
      identity,
      source,
      "Example Film is a movie. Jane Example stars.",
      stored,
      hit,
    ),
    null,
  );
  assert.equal(
    creditCorroboratedMovie(
      identity,
      source,
      "Example Film is a movie about Jane Examples and Mary Directors.",
      stored,
      hit,
    ),
    null,
  );
  assert.equal(
    creditCorroboratedMovie(
      { ...identity, year: 2010 },
      source,
      transcript,
      stored,
      hit,
    ),
    null,
  );
  assert.equal(
    creditCorroboratedMovie(
      identity,
      { ...source, title: "Example Film 2 movie review" },
      transcript,
      stored,
      hit,
    ),
    null,
  );
  assert.equal(
    creditCorroboratedMovie(
      identity,
      { ...source, title: "Example Film season 2 review" },
      transcript,
      stored,
      hit,
    ),
    null,
  );
  assert.equal(
    creditCorroboratedMovie(identity, source, transcript, stored, {
      ...hit,
      id: 456,
    }),
    null,
  );
});
test("credit fallback cannot override an independently resolved contradictory ID", async () => {
  const existing = {
    id: 456,
    title: "Example Film",
    medium: "movie",
    season: null,
    releaseDate: "2026-12-01",
  };
  assert.equal(
    await resolveV6Target(
      identity,
      source,
      "dummy",
      transcript,
      stored,
      async () => existing,
    ),
    existing,
  );
});
test("credit-correlated identity still requires independent verifier confirmation", async () => {
  const target = creditCorroboratedMovie(
    identity,
    source,
    transcript,
    stored,
    hit,
  );
  const result = await evaluateCandidate(
    source,
    transcript,
    stored,
    { ai: "dummy", tmdb: "dummy" },
    "gpt-6-luna",
    {
      extract: async () => proposal,
      resolve: async () => target,
      verify: async () => ({ ...verification, identity: "uncertain" }),
    },
    true,
  );
  assert.equal(result.kind, "held");
  assert.equal(result.reason, "identity_not_confirmed");
});
test("middle-ground conclusions are held without changing legacy engine or rejecting explicit recommendations", () => {
  const evidence = "It is a pretty average movie.";
  const p = { ...proposal, recommend: false, verdictEvidence: evidence };
  const v = { ...verification, recommend: false };
  assert.equal(
    adjudicate(p, v, evidence, source.channelId, true, true).reason,
    "neutral_verdict",
  );
  assert.equal(
    adjudicate(p, v, evidence, source.channelId, true).status,
    "verified",
  );
  assert.equal(
    explicitlyLukewarm("It's a pretty average movie, but I recommend it."),
    false,
  );
  assert.equal(explicitlyLukewarm("Not bad but not great."), true);
});
test("literal critic-specific numerical rating only works for the trusted channel and verifiable evidence", () => {
  const evidence = "I give it four and a half Deweys out of five.";
  const rate = "four and a half Deweys out of five";
  const p = {
    ...proposal,
    basis: "rating",
    verdictEvidence: evidence,
    ratingEvidence: rate,
  };
  assert.equal(numericRating(rate, evidence, true, "deweys"), 9);
  assert.equal(numericRating(rate, "I loved it.", true, "deweys"), null);
  assert.equal(
    adjudicate(p, verification, evidence, PERRI_NEMIROFF_CHANNEL, true, true)
      .status,
    "verified",
  );
  assert.equal(
    adjudicate(p, verification, evidence, source.channelId, true, true).reason,
    "rating_not_verifiable",
  );
});
test("a first-season review cannot become a series-wide verdict", () => {
  const tv = { ...identity, medium: "tv" };
  assert.equal(
    explicitFirstSeasonScope(tv, "This is a very strong first season."),
    true,
  );
  assert.equal(
    explicitFirstSeasonScope(
      { ...tv, scope: "season", season: 1 },
      "This is a very strong first season.",
    ),
    false,
  );
  assert.equal(
    explicitFirstSeasonScope(
      tv,
      "The first season was good, but the second was better.",
    ),
    false,
  );
});
