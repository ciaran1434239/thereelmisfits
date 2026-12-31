import test from "node:test";
import assert from "node:assert/strict";
import { recoveryLane } from "../lib/reviews/recovery-triage.ts";
test("separates catalogue conflicts, mixed verdicts, caption failures and nonreviews", () => {
  for (const [reason, lane] of [
    ["Previously identified title or medium mismatch", "identity"],
    ["Film X (2001) attached to Film X (2026)", "identity"],
    ["unverified_identity_evidence", "identity"],
    ["Double Toasted borderline rating: low matinee", "verdict"],
    ["audience_conditional_verdict", "verdict"],
    ["caption_not_found", "source"],
    ["caption_rate_limited", "source"],
    ["Multi-title review; single film verdict unclear", "not-review"],
    ["unknown", "other"],
  ])
    assert.equal(recoveryLane({ reason }), lane, reason);
});
test("latest unresolved source outcome takes priority, but a verified result never grants publication by classification", () => {
  const row = { reason: "previous title mismatch" };
  assert.equal(
    recoveryLane(row, { kind: "missing", reason: "caption_timeout" }),
    "source",
  );
  assert.equal(
    recoveryLane(row, { kind: "verified", reason: "verified" }),
    "identity",
  );
});
