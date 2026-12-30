import test from "node:test";
import assert from "node:assert/strict";
import { selectFreshSample } from "../scripts/benchmark-fresh-sample.mjs";
const rows = Array.from({ length: 100 }, (_, i) => ({
  id: String(i),
  youtube_video_id: String(i).padStart(11, "0"),
  title: "Review",
  movie_id: i < 50 ? i + 1 : null,
  show_id: i >= 50 ? i + 1 : null,
  season_number: i >= 50 ? 2 : null,
  game_id: null,
  movies: { title: "Film" },
  shows: { title: "Show" },
  creators: { name: "Critic", youtube_channel_id: "UC" + (i % 6) },
}));
test("fresh sample excludes prior videos and is stable across input order, balanced and channel-diverse", () => {
  const old = [rows[0].youtube_video_id, rows[50].youtube_video_id];
  const sample = selectFreshSample(rows, old);
  assert.deepEqual(sample, selectFreshSample([...rows].reverse(), old));
  assert.ok(sample.every((r) => !old.includes(r.youtube_video_id)));
  assert.equal(
    new Set(sample.map((r) => r.youtube_video_id)).size,
    sample.length,
  );
  assert.equal(
    sample.filter((r) => r.kind === "movie" && r.slot === "primary").length,
    25,
  );
  assert.equal(
    sample.filter((r) => r.kind === "tv" && r.slot === "primary").length,
    25,
  );
  assert.equal(
    new Set(sample.slice(0, 12).map((r) => r.storedChannelId)).size,
    6,
  );
  assert.ok(
    sample.filter((r) => r.kind === "tv").every((r) => r.storedSeason === 2),
  );
  assert.throws(
    () => selectFreshSample(rows.slice(0, 30), old),
    /Insufficient/,
  );
});
