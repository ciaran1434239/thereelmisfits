import test from "node:test";
import assert from "node:assert/strict";
import { incomingGuard } from "../lib/reviews/incoming-guard.ts";
import {
  retryOutcome,
  providerBlocked,
  terminalOutcome,
  validVideoId,
} from "../lib/reviews/ingestion-policy.ts";
import {
  DAN_MURRELL_CHANNEL,
  MUNCHIES_CHANNEL,
} from "../lib/reviews/rating-profiles.ts";
const source = {
  videoId: "abcdefghijk",
  title: "Example Movie Review",
  description: "",
  publishedAt: "2026-12-01",
  channelId: "UC_TEST",
  thumbnailUrl: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
};
const identity = {
  status: "review",
  title: "Example Movie",
  medium: "movie",
  scope: "whole",
  season: null,
  year: 2026,
  evidence: "Example Movie",
  thumbnailText: null,
};
const proposal = (x = {}) => ({
  identity,
  recommend: true,
  basis: "explicit",
  verdictEvidence: "I recommend this movie",
  ratingEvidence: null,
  quote: null,
  ...x,
});
test("clearly positive and negative verdicts are not filtered by direction", () => {
  assert.equal(
    incomingGuard(proposal(), source, "I recommend this movie"),
    null,
  );
  assert.equal(
    incomingGuard(
      proposal({
        recommend: false,
        verdictEvidence: "I cannot recommend this movie",
      }),
      source,
      "I cannot recommend this movie",
    ),
    null,
  );
});
test("a midpoint rating alone cannot be used as a binary vote", () => {
  for (const recommend of [true, false])
    assert.equal(
      incomingGuard(
        proposal({ recommend, basis: "rating", ratingEvidence: "5 out of 10" }),
        source,
        "I give it 5 out of 10",
      ),
      "borderline_numeric_rating",
    );
});
test("partially calibrated critic-specific ratings are held rather than guessed", () => {
  assert.equal(
    incomingGuard(
      proposal(),
      { ...source, channelId: DAN_MURRELL_CHANNEL },
      "I'm giving it a not a fan rating",
    ),
    "named_rating_positive_conflict",
  );
  assert.equal(
    incomingGuard(
      proposal({ ratingEvidence: "2 out of 5 couches" }),
      { ...source, channelId: MUNCHIES_CHANNEL },
      "I give it 2 out of 5 couches",
    ),
    "couch_rating_verdict_conflict",
  );
});
test("retries are bounded, with backoff and permanent failures sent to attention", () => {
  const now = Date.parse("2026-12-31T12:00:00Z");
  assert.deepEqual(retryOutcome("caption_missing", 1, now), {
    status: "retry",
    reason: "caption_missing",
    nextAttemptAt: "2026-12-31T18:00:00.000Z",
  });
  assert.equal(
    retryOutcome("caption_missing", 2, now).nextAttemptAt,
    "2027-01-01T12:00:00.000Z",
  );
  assert.equal(retryOutcome("caption_missing", 3, now).status, "attention");
  assert.equal(retryOutcome("caption_too_long", 1, now).status, "attention");
  assert.equal(providerBlocked("caption_rate_limited"), true);
  assert.equal(providerBlocked("caption_missing"), false);
  assert.equal(terminalOutcome("held", "unknown_scope").nextAttemptAt, null);
  assert.equal(validVideoId(source.videoId), true);
  assert.equal(validVideoId("bad"), false);
});
test("fan-only advice cannot stand in for the critic's personal verdict", () => {
  for (const recommend of [true, false]) {
    const verdictEvidence =
      "If you are a fantasy film fan, I think you should watch it.";
    assert.equal(
      incomingGuard(
        proposal({ recommend, verdictEvidence }),
        source,
        verdictEvidence,
      ),
      "audience_conditional_verdict",
    );
  }
  assert.equal(
    incomingGuard(
      proposal({ verdictEvidence: "I am a fan, and I recommend this movie." }),
      source,
      "I am a fan, and I recommend this movie.",
    ),
    null,
  );
});
