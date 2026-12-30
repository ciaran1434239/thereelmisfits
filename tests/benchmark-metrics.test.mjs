import test from "node:test";
import assert from "node:assert/strict";
import {
  selectGold,
  summarizeBenchmark,
} from "../scripts/benchmark-metrics.mjs";
import { evaluateReview } from "../lib/reviews/evaluate.ts";
const source = {
  videoId: "12345678901",
  title: "Example Film (2026) Movie Review",
  description: "",
  thumbnailUrl: "https://i.ytimg.com/vi/12345678901/hqdefault.jpg",
  publishedAt: "2026-12-01",
  channelId: "UC_TEST",
};
const transcript =
  "I absolutely loved this film. It was an excellent movie and I recommend it.";
const identity = {
  status: "review",
  title: "Example Film",
  medium: "movie",
  year: 2026,
  season: null,
  scope: "whole",
  evidence: "Example Film (2026)",
  thumbnailText: null,
};
const stored = { id: 1, medium: "movie", season: null, channelId: "UC_TEST" };
const keys = { ai: "fake", tmdb: "fake" };
const target = {
  id: 1,
  title: "Example Film",
  medium: "movie",
  season: null,
  releaseDate: "2026-11-25",
  backdrop_path: null,
  poster_path: null,
};
const proposal = {
  identity,
  recommend: true,
  basis: "explicit",
  verdictEvidence: "I absolutely loved this film.",
  ratingEvidence: null,
  quote: "I absolutely loved this film.",
};
const verification = {
  identity: "confirmed",
  recommend: true,
  verdictSupported: true,
  quoteSupported: true,
  firsthandVerdictSupported: true,
  channelVerdictSupported: true,
};
const ops = {
  extractReview: async () => proposal,
  resolveTarget: async () => target,
  verifyReview: async () => verification,
};
test("shared evaluator rejects wrong creator before making a model request and stored wrong target before verifying", async () => {
  const poison = {
    ...ops,
    extractReview: async () => {
      throw Error("must not call model");
    },
  };
  assert.equal(
    (
      await evaluateReview(
        source,
        transcript,
        { ...stored, channelId: "wrong" },
        keys,
        undefined,
        poison,
      )
    ).reason,
    "wrong_creator",
  );
  assert.equal(
    (
      await evaluateReview(
        { ...source, thumbnailUrl: null },
        transcript,
        stored,
        keys,
        undefined,
        poison,
      )
    ).reason,
    "thumbnail_unavailable",
  );
  assert.equal(
    (
      await evaluateReview(
        source,
        transcript,
        { ...stored, id: 2 },
        keys,
        undefined,
        {
          ...ops,
          verifyReview: async () => {
            throw Error("must not verify wrong target");
          },
        },
      )
    ).reason,
    "stored_target_mismatch",
  );
  const result = await evaluateReview(
    source,
    transcript,
    stored,
    keys,
    undefined,
    ops,
  );
  assert.equal(result.kind, "verified");
  assert.equal(result.result.snippet, proposal.quote);
});
const gold = (i) => ({
  id: String(i),
  youtube_video_id: String(i).padStart(11, "0"),
  storedId: 1,
  storedChannelId: "UC_TEST",
  slot: i < 50 ? "primary" : "reserve",
  metadata: source,
  source: transcript,
  expected: {
    judged: true,
    isReview: true,
    correctTitle: true,
    recommend: true,
    note: "Independent source check.",
    evidence: "I absolutely loved this film.",
  },
});
test("gold requires 50 distinct independently judged source cases and cannot cherry-pick unfinished primary cases", () => {
  const rows = Array.from({ length: 51 }, (_, i) => gold(i));
  assert.equal(selectGold(rows).length, 50);
  assert.throws(() => selectGold(rows.slice(0, 49)), /50/);
  assert.throws(() => selectGold([...rows.slice(0, 50), rows[0]]), /Duplicate/);
  rows[0].expected.judged = false;
  assert.throws(() => selectGold(rows), /primary/);
  rows[0].expected = { excluded: true, note: "Captions are unusable." };
  assert.equal(selectGold(rows)[0].id, "1");
});
test("precision, coverage, unsafe publications, and contextual quote grading are separate", () => {
  const p = {
    isReview: true,
    correctTitle: true,
    correctCreator: true,
    recommend: true,
  };
  const rows = [
    {
      expected: p,
      outputs: {
        m: { published: true, recommend: true, quote: "a", verbatim: true },
      },
      quoteJudgments: { m: "misleading" },
    },
    { expected: p, outputs: { m: { published: true, recommend: false } } },
    {
      expected: { ...p, correctTitle: false },
      outputs: { m: { published: true, recommend: true } },
    },
    { expected: p, outputs: { m: { published: false } } },
    {
      expected: { ...p, recommend: null },
      outputs: { m: { published: false } },
    },
    { expected: p, outputs: { m: { error: "unavailable" } } },
  ];
  const m = summarizeBenchmark(rows).m;
  assert.equal(m.correctPublished, 1);
  assert.equal(m.wrongVerdict, 1);
  assert.equal(m.unsafePublication, 1);
  assert.equal(m.wrongTargetPublished, 1);
  assert.equal(m.eligibleHeld, 1);
  assert.equal(m.correctlyHeld, 1);
  assert.equal(m.errors, 1);
  assert.equal(m.precision, 1 / 3);
  assert.equal(m.usefulCoverage, 1 / 4);
  assert.equal(m.contextMisleading, 1);
  assert.equal(m.nonVerbatimQuotes, 0);
});

test("fresh holdout requires 25 films and 25 TV cases, never development cases", () => {
  const rows = Array.from({ length: 55 }, (_, i) => ({
    ...gold(i),
    cohort: "fresh-v5",
    kind: i < 30 ? "movie" : "tv",
  }));
  const chosen = selectGold(rows);
  assert.equal(chosen.filter((r) => r.kind === "movie").length, 25);
  assert.equal(chosen.filter((r) => r.kind === "tv").length, 25);
  assert.throws(() => selectGold(rows.slice(0, 54)), /50/);
  assert.throws(() => selectGold([...rows, { ...gold(80) }]), /mix/);
});
