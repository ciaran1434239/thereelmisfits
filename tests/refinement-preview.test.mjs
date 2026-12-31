import test from "node:test";
import assert from "node:assert/strict";
import { resolveTarget } from "../lib/reviews/resolve.ts";
import {
  assessPreviewRating,
  DAN_MURRELL_CHANNEL,
  MUNCHIES_CHANNEL,
  JAHNS_CHANNEL,
  previewRatingGuidance,
} from "../lib/reviews/rating-profiles.ts";
import { inspectScopedCandidate } from "../lib/reviews/scoped-candidate.ts";
import {
  nextRefinementBatch,
  recoveryKey,
  REMATCH_ENGINE,
  REFINEMENT_ENGINE,
  rematchSummary,
} from "../lib/reviews/recovery-queue.ts";

const source = {
  title: "Example Gate (1987) - Movie Review",
  description: "",
  publishedAt: "2026-12-01",
  channelId: "UC_TEST",
  videoId: "abcdefghijk",
  thumbnailUrl: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
};
const identity = {
  status: "review",
  title: "Example Gate",
  medium: "movie",
  scope: "whole",
  year: 1987,
  season: null,
  episode: null,
  evidence: "Example Gate",
  scopeEvidence: null,
  thumbnailText: null,
};
const transcript = "Example Gate from 1987 is a great film. I recommend it.";
const candidate = {
  identity,
  verdict: "recommend",
  basis: "explicit",
  verdictEvidence: "I recommend it.",
  ratingEvidence: null,
  quote: null,
};

test("explicit movie year narrows both catalogue searches only in experimental mode", async () => {
  const original = globalThis.fetch;
  const requests = [];
  let scenario = "one";
  try {
    globalThis.fetch = async (input) => {
      const url = new URL(String(input));
      requests.push(url);
      const movie = url.pathname.endsWith("/movie");
      const narrowed = url.searchParams.get(
        movie ? "primary_release_year" : "first_air_date_year",
      );
      if (!narrowed) return Response.json({ total_pages: 99, results: [] });
      assert.equal(narrowed, "1987");
      if (!movie) return Response.json({ total_pages: 1, results: [] });
      const hit = {
        id: 123,
        title: "Example Gate",
        release_date: "1987-06-01",
      };
      const results =
        scenario === "multiple"
          ? [hit, { ...hit, id: 124 }]
          : scenario === "wrong-year"
            ? [{ ...hit, release_date: "1999-01-01" }]
            : [hit];
      return Response.json({
        total_pages: scenario === "too-many" ? 30 : 1,
        results,
      });
    };
    assert.equal(
      await resolveTarget(identity, source, "test", transcript, true, true),
      null,
    );
    const match = await resolveTarget(
      identity,
      source,
      "test",
      transcript,
      true,
      true,
      true,
    );
    assert.equal(match.id, 123);
    assert.equal(match.yearSearch, 1987);
    assert.ok(
      requests.some(
        (r) => r.searchParams.get("primary_release_year") === "1987",
      ),
    );
    for (scenario of ["multiple", "wrong-year", "too-many"])
      assert.equal(
        await resolveTarget(
          identity,
          source,
          "test",
          transcript,
          true,
          true,
          true,
        ),
        null,
      );
    requests.length = 0;
    assert.equal(
      await resolveTarget(
        { ...identity, year: null },
        { ...source, title: "Example Gate Movie Review" },
        "test",
        transcript,
        true,
        true,
        true,
      ),
      null,
    );
    assert.ok(
      requests.every(
        (r) =>
          !r.searchParams.has("primary_release_year") &&
          !r.searchParams.has("first_air_date_year"),
      ),
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("Dan Murrell literal named rating is flagged, not converted to a score or cherry-picked as positive", () => {
  const t =
    "On my personal scale, I'm giving it a reluctant not a fan rating with the caveat that it might be worth seeing.";
  for (const verdict of ["recommend", "skip", "neutral", "unclear"]) {
    const a = assessPreviewRating(
      DAN_MURRELL_CHANNEL,
      { ...candidate, verdict },
      t,
    );
    assert.equal(a.status, "review_required");
    assert.ok(a.observedRating.includes("not a fan"));
  }
  assert.equal(assessPreviewRating("unrelated", candidate, t), null);
  assert.equal(
    assessPreviewRating(
      DAN_MURRELL_CHANNEL,
      candidate,
      "I'm not a fan of the director's other movie. I recommend this film.",
    ).status,
    "not_observed",
  );
  assert.ok(
    previewRatingGuidance(DAN_MURRELL_CHANNEL).includes(
      "not independently calibrated",
    ),
  );
  assert.equal(
    assessPreviewRating(JAHNS_CHANNEL, candidate, "What a great film.").status,
    "not_observed",
  );
});
test("couch scale follows literal source evidence, catches contradictory or omitted ratings", () => {
  for (const [text, verdict] of [
    ["four out of five couches", "recommend"],
    ["two out of five couches", "skip"],
    ["two and a half out of five couches", "neutral"],
  ]) {
    const t = "Overall I give this film " + text + ".";
    const p = {
      ...candidate,
      verdict,
      basis: "rating",
      verdictEvidence: text,
      ratingEvidence: text,
    };
    assert.equal(
      assessPreviewRating(MUNCHIES_CHANNEL, p, t).status,
      "supported",
    );
    assert.equal(
      assessPreviewRating(
        MUNCHIES_CHANNEL,
        { ...p, verdict: verdict === "recommend" ? "skip" : "recommend" },
        t,
      ).status,
      "review_required",
    );
    assert.equal(
      assessPreviewRating(MUNCHIES_CHANNEL, { ...p, ratingEvidence: null }, t)
        .reason,
      "literal_couch_rating_missing",
    );
    assert.equal(
      assessPreviewRating(
        MUNCHIES_CHANNEL,
        p,
        t + " Another rating is one out of five couches.",
      ).reason,
      "conflicting_couch_ratings",
    );
  }
});
test("refinement profile conflict is withheld before spending verifier or catalogue credits", async () => {
  const s = { ...source, channelId: DAN_MURRELL_CHANNEL };
  const t =
    "Example Gate from 1987. On my personal scale I'm giving it a reluctant not a fan rating, but it might be worth seeing.";
  const p = { ...candidate, verdictEvidence: "it might be worth seeing" };
  const stored = {
    id: 999,
    medium: "movie",
    season: null,
    episode: null,
    channelId: s.channelId,
  };
  let calls = 0;
  const r = await inspectScopedCandidate(
    s,
    t,
    stored,
    { ai: "test", tmdb: "test" },
    "test",
    {
      extract: async () => p,
      resolve: async () => {
        calls++;
        return null;
      },
      verify: async () => {
        calls++;
        return null;
      },
    },
    true,
    true,
  );
  assert.equal(r.kind, "held");
  assert.equal(r.reason, "named_rating_positive_conflict");
  assert.equal(r.inspection.ratingProfile.status, "review_required");
  assert.equal(calls, 0);
});
test("only previously held cached V7.3 cases are refined and results remain separate", () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({
    id: String(i),
    videoId: String(i).padStart(11, "0"),
    videoTitle: "Title " + i,
    critic: "Critic",
    creatorId: "creator",
    target: "Old",
    targetId: i + 1,
    medium: "movie",
    season: null,
    episode: null,
    storedVerdict: i % 2 ? "skip" : "recommend",
    reason: "mismatch",
  }));
  const base = Object.fromEntries(
    rows.map((r, i) => [
      recoveryKey(r),
      {
        engine: REMATCH_ENGINE,
        kind: i === 0 ? "verified" : "held",
        reason: i === 3 ? "multi_topic_show" : "catalogue_match_unconfirmed",
        captionCache: { status: i === 4 ? "not_saved" : "hit" },
      },
    ]),
  );
  const batch = nextRefinementBatch(rows, base, {});
  assert.deepEqual(new Set(batch.map((r) => r.id)), new Set(["1", "2"]));
  const refined = {
    [recoveryKey(rows[1])]: {
      engine: REFINEMENT_ENGINE,
      kind: "verified",
      reason: "target_repair_proposed",
      result: { recommend: true, isNeutral: false },
      inspection: { targetChanged: true },
    },
  };
  assert.deepEqual(
    nextRefinementBatch(rows, base, refined).map((r) => r.id),
    ["2"],
  );
  assert.equal(
    rematchSummary(rows, refined, REFINEMENT_ENGINE).targetCorrections,
    1,
  );
  assert.equal(rematchSummary(rows, refined).checked, 0);
  assert.equal(base[recoveryKey(rows[1])].kind, "held");
});
