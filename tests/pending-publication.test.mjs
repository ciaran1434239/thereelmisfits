import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { pendingPublicationRequest } from "../lib/reviews/pending-publication.ts";
const row = {
  id: "test-review",
  youtube_video_id: "abcdefghijk",
  creator_id: "test-creator",
  quality_status: "pending",
  movie_id: 10,
  show_id: null,
  game_id: null,
  season_number: null,
  title: "Example review",
  posted_at: "2026-12-01",
  score: 0,
  snippet: null,
};
const claim = { videoId: row.youtube_video_id, token: "test-token" };
const source = { channelId: "UC_TEST" };
const transcript = "I would definitely recommend it.";
const evaluation = {
  kind: "verified",
  target: {
    id: 10,
    title: "Example",
    medium: "movie",
    season: null,
    releaseDate: "2026-12-01",
  },
  result: {
    score: 0,
    recommend: true,
    snippet: transcript,
    verdictEvidence: transcript,
  },
};
test("atomic request carries exact pending snapshot and source identity, not raw captions", () => {
  const r = pendingPublicationRequest(
    row,
    claim,
    source,
    transcript,
    evaluation,
  );
  assert.deepEqual(r.p_expected, {
    id: row.id,
    videoId: row.youtube_video_id,
    creatorId: row.creator_id,
    qualityStatus: "pending",
    movieId: 10,
    showId: null,
    gameId: null,
    season: null,
    title: row.title,
    postedAt: row.posted_at,
    score: 0,
    snippet: null,
  });
  assert.deepEqual(r.p_job, {
    videoId: row.youtube_video_id,
    token: "test-token",
    channelId: "UC_TEST",
  });
  assert.equal(
    r.p_result.quality_audit.transcriptHash,
    createHash("sha256").update(transcript).digest("hex"),
  );
  assert.equal(r.p_result.quality_audit.target.id, 10);
  assert.equal(r.p_result.recommend, true);
  assert.equal(r.p_result.targetTitle, "Example");
  assert.equal("transcript" in r.p_result, false);
});
