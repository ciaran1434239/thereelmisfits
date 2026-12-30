import test from "node:test";
import assert from "node:assert/strict";
import {
  focusedCommentary,
  evaluatePilot,
} from "../lib/reviews/candidate-pilot.ts";
import {
  selectPilot,
  pilotSummary,
  pilotEvidenceContext,
} from "../scripts/review-pilot-utils.mjs";

test("ending discussion is held without blocking spoiler reviews", async () => {
  for (const name of [
    "Everyone Was WRONG About Example Ending (SPOILERS)",
    "Example Ending Explained",
    "Example Post-Credits Scene Breakdown",
  ])
    assert.equal(focusedCommentary(name), true);
  for (const name of [
    "Example Movie Review (SPOILERS)",
    "Example Review and Ending Explained",
    "The Ending Movie Review",
    "Example Season 2 Final Verdict",
    "Example Spoiler-Free Review",
  ])
    assert.equal(focusedCommentary(name), false);
  let called = 0;
  let r = await evaluatePilot(
    { title: "Example Ending Explained" },
    "",
    {},
    {},
    "test",
    async () => {
      called++;
      throw Error("must not call");
    },
  );
  assert.equal(r.reason, "focused_plot_commentary");
  assert.equal(called, 0);
  r = await evaluatePilot(
    { title: "Example Movie Review" },
    "",
    {},
    {},
    "test",
    async () => {
      called++;
      return { kind: "held", reason: "example", target: null };
    },
  );
  assert.equal(r.reason, "example");
  assert.equal(called, 1);
});
const row = (id, kind, channel, recommend = null) => ({
  id,
  youtube_video_id: String(id).padStart(11, "0"),
  title: "Example",
  movie_id: kind === "movie" ? 123 : null,
  show_id: kind === "tv" ? 345 : null,
  game_id: null,
  season_number: kind === "tv" ? 2 : null,
  recommend,
  creators: { name: channel, youtube_channel_id: channel },
});
test("pilot is capped, excludes known videos and alternates channels and media", () => {
  const rows = [
    row(1, "movie", "a"),
    row(2, "movie", "a"),
    row(3, "movie", "b"),
    row(4, "tv", "c"),
    row(5, "tv", "d"),
    row(6, "tv", "c"),
    row(7, "movie", "e"),
  ];
  const sample = selectPilot(
    [...rows, rows[0]],
    new Set([rows[6].youtube_video_id]),
    2,
  );
  assert.deepEqual(
    sample.map((x) => x.id),
    [1, 4, 3, 5],
  );
  assert.equal(sample[1].stored.season, 2);
});
test("pilot summary reports disagreements instead of claiming stored scores are truth", () => {
  const sample = selectPilot(
    [row(1, "movie", "a", true), row(2, "tv", "b"), row(3, "tv", "c", false)],
    new Set(),
  );
  const s = pilotSummary(sample, {
    1: { kind: "verified", result: { recommend: false } },
    2: { kind: "verified", result: { recommend: true } },
    3: { kind: "held" },
  });
  assert.equal(s.changesStoredVerdict, 1);
  assert.equal(s.addsVerdict, 1);
  assert.equal(s.storedVerdictHeld, 1);
  assert.equal(s.verified, 2);
  assert.equal(
    pilotEvidenceContext(
      "And then I said: I recommend this movie. Thanks!",
      "I recommend this movie.",
    ),
    "And then I said: I recommend this movie. Thanks",
  );
  assert.equal(pilotEvidenceContext("Something else", "fake claim"), null);
});
