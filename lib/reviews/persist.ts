import { adminSupabase } from "@/lib/supabase-admin";
import type { Source } from "./policy.ts";
import type { CatalogMatch } from "./resolve.ts";
import type { JobClaim } from "./ingestion-jobs.ts";

export type StageResult = {
  status: "queued" | "duplicate" | "held" | "retry";
  reason: string;
  reviewId?: string;
};
// Atomic new-review import. Never update existing catalogue artwork or create a
// second vote for the same critic/film. The queue claim and review insert are
// completed together in the database on success.
export async function storePending(
  source: Source,
  target: CatalogMatch,
  claim: JobClaim,
): Promise<StageResult> {
  const { data, error } = await adminSupabase().rpc(
    "reel_stage_pending_review_v1",
    {
      p_job: {
        videoId: source.videoId,
        channelId: source.channelId,
        title: source.title,
        publishedAt: source.publishedAt,
        token: claim.token,
      },
      p_target: target,
    },
  );
  if (
    error ||
    !data ||
    !["queued", "duplicate", "held", "retry"].includes(data.status)
  )
    return { status: "retry", reason: "database_stage_unconfirmed" };
  return data as StageResult;
}
