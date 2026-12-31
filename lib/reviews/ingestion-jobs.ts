import "server-only";
import { randomUUID } from "node:crypto";
import { adminSupabase } from "@/lib/supabase-admin";
import type { IntakeStage, JobOutcome } from "./ingestion-policy.ts";
import type { CatalogMatch } from "./resolve.ts";
export type JobClaim = {
  videoId: string;
  stage: IntakeStage;
  creatorId: string;
  reviewId: string | null;
  token: string;
  attempts: number;
};
export function shortTarget(t: CatalogMatch | null | undefined) {
  return t
    ? {
        id: t.id,
        title: t.title,
        medium: t.medium,
        season: t.season,
        year: t.releaseDate.slice(0, 4),
      }
    : null;
}
export async function claimJob(input: {
  videoId: string;
  stage: IntakeStage;
  creatorId: string;
  reviewId?: string | null;
  title?: string | null;
  manual?: boolean;
}): Promise<{ claim: JobClaim | null; status: string }> {
  const token = randomUUID();
  const { data, error } = await adminSupabase().rpc(
    "reel_claim_review_job_v1",
    {
      p_video: input.videoId,
      p_stage: input.stage,
      p_creator: input.creatorId,
      p_review: input.reviewId ?? null,
      p_title: input.title ?? "",
      p_token: token,
      p_manual: input.manual === true,
    },
  );
  if (error)
    throw Error(
      "Private ingestion queue could not be claimed. No new AI request started.",
    );
  if (!data?.claimed)
    return { claim: null, status: data?.status ?? "ineligible" };
  return {
    claim: {
      videoId: input.videoId,
      stage: input.stage,
      creatorId: input.creatorId,
      reviewId: input.reviewId ?? null,
      token,
      attempts: data.attempts,
    },
    status: "working",
  };
}
export async function finishJob(
  claim: JobClaim,
  outcome: JobOutcome,
  title?: string | null,
  target?: CatalogMatch | null,
) {
  const { data, error } = await adminSupabase()
    .from("review_ingestion_jobs")
    .update({
      status: outcome.status,
      reason: outcome.reason.slice(0, 200),
      next_attempt_at: outcome.nextAttemptAt,
      lease_token: null,
      lease_until: null,
      updated_at: new Date().toISOString(),
      ...(title ? { title: title.slice(0, 1000) } : {}),
      ...(target ? { target: shortTarget(target) } : {}),
    })
    .eq("video_id", claim.videoId)
    .eq("stage", claim.stage)
    .eq("lease_token", claim.token)
    .eq("status", "working")
    .select("video_id");
  if (error || !data?.length)
    throw Error(
      "Ingestion outcome could not be recorded. Refresh the queue before retrying.",
    );
}
