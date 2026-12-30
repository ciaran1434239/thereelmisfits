import test from "node:test";
import assert from "node:assert/strict";
import {
  distinctScored,
  tally,
  scorePercentage,
} from "../lib/data/critic-score.ts";
import { summarize } from "../lib/data/home-rules.ts";
const row = (
  id,
  creator,
  recommend,
  posted_at = "2026-12-01",
  target = "movie:1",
) => ({ id, creator, recommend, posted_at, target });
const key = (r) => ({ target: r.target, creator: r.creator });
test("minimum five distinct scored channels, neutral never a negative vote", () => {
  const rows = [
    row("1", "a", true),
    row("2", "b", false),
    row("3", "c", true),
    row("4", "d", true),
    row("5", "e", null),
    row("6", "a", false, "2026-12-02"),
  ];
  const votes = distinctScored(rows, key);
  assert.deepEqual(tally(votes), { yes: 2, no: 2, total: 4, pct: null });
  assert.equal(
    tally(distinctScored([...rows, row("7", "e", true)], key)).pct,
    60,
  );
  assert.equal(scorePercentage(5, 4), null);
});
test("seasons and series are different vote scopes, one channel per exact scope", () => {
  const rows = [
    row("1", "a", true, "2026-12-01", "show:1:season:1"),
    row("2", "a", false, "2026-12-03", "show:1:season:2"),
    row("3", "a", true, "2026-12-04", "show:1:series"),
    row("4", "a", false, "2026-12-02", "show:1:season:1"),
  ];
  const votes = distinctScored(rows, key);
  assert.equal(votes.length, 3);
  assert.deepEqual(votes.map((r) => r.id).sort(), ["2", "3", "4"]);
});
test("home catalogue and film page receive the same distinct score for matching inputs", () => {
  const rows = [
    row("1", "a", true),
    row("2", "b", false),
    row("3", "c", true),
    row("4", "d", true),
    row("5", "e", true),
    row("6", "a", false, "2026-12-02"),
    row("7", "e", null, "2026-12-03"),
  ];
  const [film] = summarize(
    rows.map((r) => ({
      movie_id: 1,
      title: "Example",
      backdrop: null,
      posted_at: r.posted_at,
      recommend: r.recommend,
      creator: { id: r.creator },
      reviewId: r.id,
    })),
    Date.parse("2026-12-30"),
  );
  const direct = tally(distinctScored(rows, key));
  assert.deepEqual(
    [film.count, film.yes, film.pct],
    [direct.total, direct.yes, direct.pct],
  );
});
