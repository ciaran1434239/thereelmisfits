import test from "node:test";
import assert from "node:assert/strict";
import {
  scopeKey,
  scopedReviews,
  verifiedNeutral,
} from "../lib/reviews/scope.ts";
const row = (id, fields = {}) => ({
  id,
  creator_id: "c" + id,
  recommend: true,
  posted_at: "2026-01-01",
  quality_status: "verified",
  season_number: null,
  episode_number: null,
  ...fields,
});
test("exact scopes never overlap", () => {
  const rows = [
    ...Array.from({ length: 5 }, (_, i) => row(i)),
    row(6, { season_number: 1, recommend: false }),
    row(7, { season_number: 1, episode_number: 2, recommend: false }),
  ];
  assert.equal(scopedReviews(rows, "series").pct, 100);
  assert.equal(scopedReviews(rows, "s1").total, 1);
  assert.equal(scopedReviews(rows, "s1e2").total, 1);
  assert.equal(scopedReviews(rows, "s1e2").pct, null);
  assert.equal(scopeKey(null, 2), null);
  assert.equal(scopeKey(1, 0), null);
});
test("legacy and ambiguous never count, explicitly mixed is visible", () => {
  const rows = [
    row(1, { recommend: null, is_neutral: true }),
    row(2, { recommend: null }),
    row(3, { quality_status: "legacy" }),
    row(4, { quality_status: "needs_review" }),
    row(5),
  ];
  const result = scopedReviews(rows, "series");
  assert.equal(result.total, 1);
  assert.equal(result.neutral, 1);
  assert.equal(result.visible.length, 2);
  assert.equal(verifiedNeutral(row(2, { recommend: null })), false);
});
test("latest confirmed opinion wins without inflating the denominator", () => {
  const rows = [
    row(1),
    row(2, {
      creator_id: "c1",
      recommend: null,
      is_neutral: true,
      posted_at: "2026-02-01",
    }),
    row(3, { creator_id: "c1", season_number: 2 }),
  ];
  assert.equal(scopedReviews(rows, "series").total, 0);
  assert.equal(scopedReviews(rows, "series").neutral, 1);
  assert.equal(scopedReviews(rows, "s2").total, 1);
});
