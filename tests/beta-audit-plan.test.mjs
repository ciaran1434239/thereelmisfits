import test from "node:test";
import assert from "node:assert/strict";
import {
  betaAuditFilms,
  betaAuditPlan,
} from "../lib/reviews/beta-audit-plan.ts";
const a = { id: 1, title: "Lead" },
  b = { id: 2, title: "Chart" };
const row = (id, movie, yes, extra = {}) => ({
  id: String(id),
  movie_id: movie,
  creator_id: String(id),
  youtube_video_id: "abcdefghij" + id,
  posted_at: "2026-12-01",
  recommend: yes,
  quality_status: "legacy",
  is_manual_override: false,
  snippet: null,
  ...extra,
});
test("featured and chart films are deduplicated and lead first", () => {
  assert.deepEqual(
    betaAuditFilms({ hero: a, popular: [a, b], clash: [b], best: [] }),
    [a, b],
  );
});
test("priority pass includes both polarities and rotates titles; skips verified, manual, withheld and older duplicates", () => {
  const rows = [
    row(1, 1, true),
    row(2, 1, false),
    row(3, 1, true),
    row(4, 2, true),
    row(5, 2, false),
    row(6, 1, false, { quality_status: "verified" }),
    row(7, 1, false, { is_manual_override: true }),
    row(8, 1, false, { quality_status: "needs_review" }),
    row(9, 1, false, { creator_id: "1", posted_at: "2020-01-01" }),
  ];
  const r = betaAuditPlan([a, b], rows, 4);
  assert.deepEqual(
    r.selected.map((x) => x.id),
    ["1", "2", "4", "5"],
  );
  assert.equal(r.films[0].verifiedVotes, 1);
  assert.equal(r.films[0].legacyVotes, 4);
  assert.deepEqual(
    betaAuditPlan([a, b], rows, 24).selected.map((x) => x.id),
    ["1", "2", "4", "5", "3"],
  );
});
test("latest verified vote suppresses older legacy duplicate, bounds and deduplicates sources", () => {
  const rows = [
    row(1, 1, true),
    row(2, 1, false, {
      creator_id: "1",
      quality_status: "verified",
      posted_at: "2026-12-02",
    }),
    row(3, 1, false),
    row(4, 2, true, { youtube_video_id: "abcdefghij3" }),
  ];
  assert.deepEqual(
    betaAuditPlan([a, b], rows).selected.map((x) => x.id),
    ["3"],
  );
  assert.equal(betaAuditPlan([a, b], rows, 0).selected.length, 0);
});
