import test from "node:test";
import assert from "node:assert/strict";
import {
  recoverIdentityEvidence,
  inspectCandidate,
  allowLocalInspection,
} from "../lib/reviews/candidate-inspect.ts";
const source = {
  title: "Example Film Review",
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
  evidence: "This is a review of Example Film",
  thumbnailText: null,
};
const transcript = "Example Film is a movie. I absolutely recommend this film.";
const stored = {
  id: 123,
  medium: "movie",
  season: null,
  channelId: source.channelId,
};
const proposal = {
  identity,
  recommend: true,
  basis: "explicit",
  verdictEvidence: "I absolutely recommend this film.",
  ratingEvidence: null,
  quote: "I absolutely recommend this film.",
};
const target = {
  id: 123,
  title: "Example Film",
  medium: "movie",
  season: null,
  releaseDate: "2026-12-01",
  backdrop_path: null,
  poster_path: null,
};
const verification = {
  identity: "confirmed",
  recommend: true,
  verdictSupported: true,
  quoteSupported: true,
  firsthandVerdictSupported: true,
  channelVerdictSupported: true,
};
test("literal title evidence recovery does not change recommendation, target or thumbnail", () => {
  const repaired = recoverIdentityEvidence(proposal, source, transcript);
  assert.equal(repaired.identity.evidence, source.title);
  assert.deepEqual({ ...repaired, identity }, proposal);
  assert.equal(
    recoverIdentityEvidence(
      proposal,
      { ...source, title: "Example Film Commentary" },
      transcript,
    ),
    proposal,
  );
  assert.equal(
    recoverIdentityEvidence(
      proposal,
      { ...source, title: "Different Film Review" },
      transcript,
    ),
    proposal,
  );
  const conflict = {
    ...proposal,
    identity: { ...identity, thumbnailText: "HBO Season 1" },
  };
  assert.equal(recoverIdentityEvidence(conflict, source, transcript), conflict);
  const episode = {
    ...proposal,
    identity: { ...identity, medium: "tv", scope: "episode", season: 1 },
  };
  assert.equal(recoverIdentityEvidence(episode, source, transcript), episode);
});
test("inspection still requires independent catalogue and verifier evidence", async () => {
  const ops = {
    extract: async () => proposal,
    resolve: async () => target,
    verify: async () => verification,
  };
  const result = await inspectCandidate(
    source,
    transcript,
    stored,
    { ai: "dummy", tmdb: "dummy" },
    "gpt-6-luna",
    ops,
  );
  assert.equal(result.kind, "verified");
  assert.equal(result.inspection[0].metadataEvidenceRecovered, true);
  assert.equal(result.inspection[0].verdictEvidenceMatched, true);
  assert.equal(result.inspection[0].resolvedTarget.id, 123);
  const mismatch = await inspectCandidate(
    source,
    transcript,
    stored,
    { ai: "dummy", tmdb: "dummy" },
    "gpt-6-luna",
    { ...ops, resolve: async () => ({ ...target, id: 456 }) },
  );
  assert.equal(mismatch.reason, "stored_target_mismatch");
  const uncertain = await inspectCandidate(
    source,
    transcript,
    stored,
    { ai: "dummy", tmdb: "dummy" },
    "gpt-6-luna",
    {
      ...ops,
      verify: async () => ({ ...verification, identity: "uncertain" }),
    },
  );
  assert.equal(uncertain.reason, "identity_not_confirmed");
});
test("unsupported model evidence is not returned as a transcript quote", async () => {
  const result = await inspectCandidate(
    source,
    transcript,
    stored,
    { ai: "dummy", tmdb: "dummy" },
    "gpt-6-luna",
    {
      extract: async () => ({
        ...proposal,
        verdictEvidence: "Invented text not in transcript",
      }),
      resolve: async () => target,
      verify: async () => verification,
    },
  );
  assert.equal(result.kind, "held");
  assert.equal(result.inspection[0].verdictEvidence, null);
  assert.equal(result.inspection[0].verdictEvidenceMatched, false);
});
test("Luna admin inspection is restricted to single local development read-only audits", () => {
  assert.equal(
    allowLocalInspection(true, "id", "localhost", "development"),
    true,
  );
  for (const args of [
    [false, "id", "localhost", "development"],
    [true, null, "localhost", "development"],
    [true, "id", "reelmisfits.com", "development"],
    [true, "id", "localhost", "production"],
  ])
    assert.equal(allowLocalInspection(...args), false);
});
