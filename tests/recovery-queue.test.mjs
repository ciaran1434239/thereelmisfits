import test from "node:test";
import assert from "node:assert/strict";
import {
  recoveryKey,
  crossCriticSample,
  nextRecoveryBatch,
  orderedRecoveryCases,
  proposedVerdict,
  recoverySummary,
} from "../lib/reviews/recovery-queue.ts";
const row = (id, target, storedVerdict) => ({
  id,
  videoId: "abcdefghijk",
  videoTitle: target,
  critic: "Double Toasted",
  creatorId: "creator",
  target,
  targetId: 123,
  medium: "movie",
  season: null,
  episode: null,
  storedVerdict,
  reason: "borderline",
});
const dune = row("a", "Dune: Part Three", "skip"),
  werwulf = row("b", "Werwulf", "skip"),
  hunger = row("c", "The Hunger Games: Sunrise on the Reaping", "recommend"),
  other = row("d", "Other", "recommend"),
  unknown = row("e", "Unknown", "unclear");
const cases = [other, werwulf, unknown, dune, hunger];
const accept = {
  kind: "verified",
  reason: "verified",
  result: { recommend: true, isNeutral: false },
};
const neutral = {
  kind: "verified",
  reason: "verified",
  result: { recommend: null, isNeutral: true },
};
const held = { kind: "held", reason: "no_clear_verdict" };
test("reported incidents first, alternating old negative and positive, capped at three", () => {
  assert.deepEqual(
    nextRecoveryBatch(cases, {}).map((r) => r.id),
    ["a", "c", "b"],
  );
  assert.deepEqual(
    orderedRecoveryCases(cases).map((r) => r.id),
    ["a", "c", "b", "d", "e"],
  );
});
test("completed candidates are not charged twice; explicit retries only unavailable", () => {
  const results = {
    [recoveryKey(dune)]: accept,
    [recoveryKey(hunger)]: { kind: "missing", reason: "caption_not_found" },
    [recoveryKey(werwulf)]: held,
  };
  assert.deepEqual(
    nextRecoveryBatch(cases, results).map((r) => r.id),
    ["d", "e"],
  );
  assert.deepEqual(
    nextRecoveryBatch(cases, results, true).map((r) => r.id),
    ["c"],
  );
  const changed = { ...dune, targetId: 999 };
  assert.equal(nextRecoveryBatch([changed], results)[0].id, "a");
});
test("same-title mixed verdict is recoverable, scope repair is not a same-scope score", () => {
  assert.equal(proposedVerdict(neutral), "neutral");
  assert.equal(
    proposedVerdict({ ...accept, inspection: { scopeChanged: true } }),
    null,
  );
  assert.equal(proposedVerdict(held), null);
});
test("old verdicts and post-preview judgments are never independent accuracy labels", () => {
  const results = {
    [recoveryKey(dune)]: accept,
    [recoveryKey(hunger)]: neutral,
    [recoveryKey(werwulf)]: held,
    [recoveryKey(other)]: { ...accept, inspection: { scopeChanged: true } },
  };
  const human = (verdict, recordedBeforePreview) => ({
    verdict,
    recordedBeforePreview,
    note: "Actual source assessment",
    checkedAt: "2026-12-30",
  });
  const judgments = {
    [recoveryKey(dune)]: human("skip", true),
    [recoveryKey(hunger)]: human("neutral", false),
    [recoveryKey(werwulf)]: human("skip", true),
  };
  const summary = recoverySummary(cases, results, judgments);
  assert.deepEqual(
    [
      summary.checked,
      summary.eligibleBinary,
      summary.eligibleNeutral,
      summary.held,
      summary.scopeCorrection,
    ],
    [4, 1, 1, 1, 1],
  );
  assert.deepEqual(
    [
      summary.independentCompared,
      summary.independentAgreed,
      summary.independentDisagreed,
      summary.independentHeldEligible,
    ],
    [1, 0, 1, 1],
  );
});

test("older results can be retested exactly once per version without treating them as current", async () => {
  const {
    CURRENT_RECOVERY_ENGINE,
    currentRecoveryResults,
    nextRecoveryRetestBatch,
  } = await import("../lib/reviews/recovery-queue.ts");
  const old = { ...held, engine: "review-engine-v7.1-scope-preview" };
  const results = {
    [recoveryKey(dune)]: old,
    [recoveryKey(hunger)]: { ...accept, engine: CURRENT_RECOVERY_ENGINE },
    [recoveryKey(werwulf)]: { ...old, kind: "missing" },
    [recoveryKey(other)]: old,
  };
  assert.deepEqual(
    nextRecoveryRetestBatch(cases, results).map((x) => x.id),
    ["a", "b", "d"],
  );
  assert.deepEqual(Object.keys(currentRecoveryResults(results)), [
    recoveryKey(hunger),
  ]);
  assert.deepEqual(
    nextRecoveryBatch(cases, results).map((x) => x.id),
    ["e"],
  );
  results[recoveryKey(dune)] = { ...accept, engine: CURRENT_RECOVERY_ENGINE };
  assert.deepEqual(
    nextRecoveryRetestBatch(cases, results).map((x) => x.id),
    ["b", "d"],
  );
});

test("cross-critic sample skips Double Toasted, checked and duplicate sources, capped at 12", () => {
  const pool = [dune];
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 3; j++) {
      const id = String(i * 3 + j).padStart(11, "0");
      pool.push({
        ...row(id, "Film " + id, j === 0 ? "recommend" : "skip"),
        creatorId: "channel" + i,
        critic: "Critic " + i,
        videoId: id,
      });
    }
  }
  const done = pool[1];
  const duplicate = { ...pool[2], id: "duplicate" };
  const sample = crossCriticSample([...pool, duplicate], {
    [recoveryKey(done)]: held,
  });
  assert.equal(sample.length, 12);
  assert.equal(new Set(sample.map((r) => r.creatorId)).size, 10);
  assert.equal(new Set(sample.map((r) => r.videoId)).size, sample.length);
  assert.ok(
    sample.every(
      (r) => r.critic !== "Double Toasted" && r.videoId !== done.videoId,
    ),
  );
  assert.ok(sample.some((r) => r.storedVerdict === "recommend"));
  assert.ok(sample.some((r) => r.storedVerdict === "skip"));
});

test("rematch worklist reuses previously cached held cases, keeps baseline separate, excludes unsuitable cases", async () => {
  const {
    nextRematchBatch,
    rematchSummary,
    CURRENT_RECOVERY_ENGINE,
    REMATCH_ENGINE,
  } = await import("../lib/reviews/recovery-queue.ts");
  const pool = cases.map((r, i) => ({
    ...r,
    videoId: String(i).padStart(11, "0"),
  }));
  const [a, b, c, d, e] = pool;
  const cached = {
    engine: CURRENT_RECOVERY_ENGINE,
    kind: "held",
    reason: "stored_target_mismatch",
    captionCache: { status: "saved" },
  };
  const base = {
    [recoveryKey(a)]: cached,
    [recoveryKey(b)]: { ...cached, reason: "catalogue_match_unconfirmed" },
    [recoveryKey(c)]: { ...cached, reason: "multi_topic_show" },
    [recoveryKey(d)]: { ...cached, captionCache: { status: "not_saved" } },
    [recoveryKey(e)]: { ...cached, kind: "verified" },
  };
  assert.deepEqual(
    nextRematchBatch(pool, base, {}).map((r) => r.id),
    [a.id, b.id],
  );
  const repair = {
    ...accept,
    engine: REMATCH_ENGINE,
    inspection: { targetChanged: true },
  };
  const rematches = { [recoveryKey(a)]: repair };
  assert.deepEqual(
    nextRematchBatch(pool, base, rematches).map((r) => r.id),
    [b.id],
  );
  assert.equal(base[recoveryKey(a)].kind, "held");
  assert.equal(rematchSummary(pool, rematches).targetCorrections, 1);
  assert.equal(proposedVerdict(repair), null);
  assert.equal(recoverySummary(pool, rematches, {}).eligibleBinary, 0);
});
