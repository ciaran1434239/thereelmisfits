import { qualityFields } from "./quality.ts";
import { INCOMING_ENGINE } from "./incoming-guard.ts";
import type { Evaluation } from "./evaluate.ts";
import type { Source } from "./policy.ts";
import type { JobClaim } from "./ingestion-jobs.ts";

type Row = {
  id: string;
  youtube_video_id: string;
  creator_id: string;
  quality_status: string;
  movie_id: number | null;
  show_id: number | null;
  game_id: number | null;
  season_number: number | null;
  title: string | null;
  posted_at: string | null;
  score: number;
  snippet: string | null;
};
export function pendingPublicationRequest(
  row: Row,
  claim: JobClaim,
  source: Source,
  transcript: string,
  evaluation: Extract<Evaluation, { kind: "verified" }>,
) {
  return {
    p_job: {
      videoId: claim.videoId,
      token: claim.token,
      channelId: source.channelId,
    },
    p_expected: {
      id: row.id,
      videoId: row.youtube_video_id,
      creatorId: row.creator_id,
      qualityStatus: row.quality_status,
      movieId: row.movie_id,
      showId: row.show_id,
      gameId: row.game_id,
      season: row.season_number,
      title: row.title,
      postedAt: row.posted_at,
      score: row.score,
      snippet: row.snippet,
    },
    p_result: {
      targetTitle: evaluation.target.title,
      score: evaluation.result.score,
      recommend: evaluation.result.recommend,
      snippet: evaluation.result.snippet,
      quality_audit: qualityFields(
        "verified",
        null,
        evaluation.target,
        transcript,
        evaluation.result.verdictEvidence,
        INCOMING_ENGINE,
      ).quality_audit,
    },
  };
}
