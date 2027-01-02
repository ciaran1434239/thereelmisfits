import test from "node:test";
import assert from "node:assert/strict";
import {
  tvRecoveryPriority,
  narrowerScopeHint,
} from "../lib/reviews/tv-recovery-priority.ts";
const row = (id, fields = {}) => ({
  id: String(id),
  show_id: 42,
  season_number: 2,
  episode_number: null,
  quality_status: "legacy",
  creator_id: "creator" + id,
  title: "Season 2 review",
  youtube_video_id: String(id).padStart(11, "0"),
  shows: { title: "Show" },
  creators: { name: "Critic" + id },
  ...fields,
});
test("prioritises complete-looking title groups, keeps exact stored scopes separate, counts distinct critics", () => {
  const groups = tvRecoveryPriority([
    row(1),
    row(2),
    row(3, { creator_id: "creator1" }),
    row(4, { title: "Season 2 Episode 1 review" }),
    row(5, { season_number: null, title: "Series finale" }),
    row(6, { quality_status: "verified" }),
    row(7, { episode_number: 2 }),
  ]);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].season, 2);
  assert.equal(groups[0].storedCritics, 3);
  assert.equal(groups[0].possibleFullCritics, 2);
  assert.equal(groups[0].rows.at(-1).narrower, true);
});
test("detects title cues but does not establish a verdict", () => {
  assert.equal(narrowerScopeHint("Season 5 (2026) Episodes 1-7", null), true);
  assert.equal(narrowerScopeHint("I watched all of Season 2", null), false);
});
