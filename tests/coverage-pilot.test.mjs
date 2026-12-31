import test from "node:test";
import assert from "node:assert/strict";
import { weakConditionalRecommendation } from "../lib/reviews/coverage-pilot.ts";
import { inspectScopedCandidate } from "../lib/reviews/scoped-candidate.ts";
const source = {
  title: "Example Movie Review",
  description: "",
  publishedAt: "2026-12-01",
  channelId: "UC_TEST",
  videoId: "abcdefghijk",
  thumbnailUrl: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
};
const stored = {
  id: 123,
  medium: "movie",
  season: null,
  channelId: source.channelId,
};
const target = {
  id: 123,
  title: "Example",
  medium: "movie",
  season: null,
  releaseDate: "2026-11-29",
  poster_path: null,
  backdrop_path: null,
};
const identity = {
  status: "review",
  title: "Example",
  medium: "movie",
  scope: "whole",
  year: null,
  season: null,
  episode: null,
  evidence: "Example",
  scopeEvidence: null,
  thumbnailText: null,
};
const verify = {
  identity: "confirmed",
  medium: "movie",
  scope: "whole",
  season: null,
  episode: null,
  verdict: "recommend",
  verdictSupported: true,
  firsthandVerdictSupported: true,
  channelVerdictSupported: true,
  scopeEvidenceSupported: true,
  quoteSupported: false,
};
const run = (evidence, normal, coverage, verification = verify) =>
  inspectScopedCandidate(
    source,
    "Example is a movie. " + evidence,
    stored,
    { ai: "test", tmdb: "test" },
    "test",
    {
      extract: async () => ({
        identity,
        verdict: "recommend",
        basis: "explicit",
        verdictEvidence: evidence,
        ratingEvidence: null,
        quote: null,
      }),
      resolve: async () => normal,
      verify: async () => verification,
    },
    true,
    true,
    coverage,
  );
test("middling conditional is not an overall positive, but clear directional advice is still eligible", () => {
  assert.equal(
    weakConditionalRecommendation(
      "it is a serviceable stream if it interests you",
    ),
    true,
  );
  assert.equal(
    weakConditionalRecommendation(
      "if you are a fan, this is absolutely a must watch",
    ),
    false,
  );
  assert.equal(
    weakConditionalRecommendation("I will give it a bare recommendation"),
    false,
  );
  assert.equal(
    weakConditionalRecommendation(
      "I recommend this serviceable film if it interests you",
    ),
    false,
  );
});
test("experimental guard does not change established V7.4 behavior", async () => {
  const evidence = "It is a serviceable stream if it interests you.";
  assert.equal((await run(evidence, target, undefined)).kind, "verified");
  assert.equal(
    (await run(evidence, target, {})).reason,
    "weak_conditional_recommendation",
  );
});
test("credit fallback only when normal resolution fails, still requires verifier", async () => {
  let calls = 0;
  const opt = {
    creditResolve: async () => {
      calls++;
      return target;
    },
  };
  const e = "I recommend Example to all movie fans.";
  const result = await run(e, null, opt);
  assert.equal(result.kind, "verified");
  assert.equal(result.inspection.creditFallback, true);
  assert.equal(calls, 1);
  assert.equal((await run(e, target, opt)).kind, "verified");
  assert.equal(calls, 1);
  assert.equal(
    (await run(e, null, opt, { ...verify, verdictSupported: false })).kind,
    "held",
  );
});
