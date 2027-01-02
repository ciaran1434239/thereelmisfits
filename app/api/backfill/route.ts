import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { evaluateReview, evaluateIncomingReview } from "@/lib/reviews/evaluate";
import {
  inspectCandidate,
  allowLocalInspection,
  INSPECT_ENGINE,
  type InspectionAttempt,
} from "@/lib/reviews/candidate-inspect";
import {
  fetchTranscriptDetailed,
  fetchRecoveryTranscript,
  fetchScheduledTranscript,
  fetchVideoSource,
} from "@/lib/reviews/source";
import {
  fetchCachedRecoveryTranscript,
  scheduledCaptionDirectory,
  type CaptionCacheInfo,
} from "@/lib/reviews/caption-cache";
import { emptyCaptionMetrics, recordCaptionMetrics } from "@/lib/reviews/caption-metrics";
import { type Medium } from "@/lib/reviews/policy";
import { type CatalogMatch } from "@/lib/reviews/resolve";
import { qualityFields } from "@/lib/reviews/quality";
import { INCOMING_ENGINE } from "@/lib/reviews/incoming-guard";
import { pendingPublicationRequest } from "@/lib/reviews/pending-publication";
import {
  claimJob,
  finishJob,
  type JobClaim,
} from "@/lib/reviews/ingestion-jobs";
import {
  providerBlocked,
  retryOutcome,
  terminalOutcome,
} from "@/lib/reviews/ingestion-policy";
import { revalidateTag } from "next/cache";

import { AUTOMATION_VERIFY_LIMIT } from "@/lib/reviews/automation";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

// Ordinary backfill writes only previously unscored rows. force/audit is read-only
// even for older scored rows; no model/prompt change can silently rewrite the site.
export async function GET(req: NextRequest) {
  const ai = process.env.OPENAI_API_KEY,
    yt = process.env.YOUTUBE_API_KEY,
    rapid = process.env.RAPIDAPI_KEY,
    tmdb = process.env.TMDB_API_KEY;
  if (!ai || !yt || !rapid || !tmdb)
    return NextResponse.json(
      { success: false, error: "Missing review engine API configuration" },
      { status: 503 },
    );
  const started = Date.now(),
    params = req.nextUrl.searchParams;
  const audit = params.has("force") || params.has("audit");
  const creatorId = params.get("creator_id");
  const cursor = params.get("cursor");
  const id = params.get("id");
  const inspect = params.get("engine") === "luna-inspection";
  const manual = params.get("retry") === "1";
  const automation = params.get("automation") === "1";
  if (automation && (audit || creatorId || cursor || id || inspect || manual))
    return NextResponse.json(
      { success: false, error: "Invalid automation verification request." },
      { status: 400 },
    );
  if (manual && (audit || !id))
    return NextResponse.json(
      { success: false, error: "Retry one pending review only." },
      { status: 400 },
    );
  if (!audit) {
    const queue = await adminSupabase()
      .from("review_ingestion_jobs")
      .select("video_id")
      .limit(1);
    const publication = await adminSupabase().rpc(
      "reel_publish_pending_review_v1",
      { p_job: { mode: "probe" }, p_expected: {}, p_result: {} },
    );
    if (
      queue.error ||
      publication.error ||
      publication.data?.status !== "installed"
    )
      return NextResponse.json(
        {
          success: false,
          error:
            "Private ingestion queue or atomic publication unavailable. No verification started.",
        },
        { status: 503 },
      );
  }
  if (
    inspect &&
    !allowLocalInspection(audit, id, req.nextUrl.hostname, process.env.NODE_ENV)
  )
    return NextResponse.json(
      {
        success: false,
        error:
          "Luna inspection is read-only, one review at a time, on local development only.",
      },
      { status: 403 },
    );
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if ([cursor, id, creatorId].some((v) => v !== null && !uuid.test(v)))
    return NextResponse.json(
      { success: false, error: "Invalid review, cursor, or creator ID" },
      { status: 400 },
    );
  const limit = automation
    ? AUTOMATION_VERIFY_LIMIT
    : Math.min(15, Math.max(1, Number(params.get("limit") ?? 10) || 10));
  let query = adminSupabase()
    .from("reviews")
    .select(
      "id,youtube_video_id,title,posted_at,score,recommend,snippet,quality_status,movie_id,show_id,game_id,season_number,creator_id,creators(youtube_channel_id)",
    )
    .not("youtube_video_id", "is", null)
    .eq("is_manual_override", false)
    .is("episode_number", null)
    .eq("is_neutral", false)
    .order("id", { ascending: true })
    .limit(limit);
  if (!audit)
    query = query
      .is("recommend", null)
      .in("quality_status", ["legacy", "pending"]);
  if (audit && params.get("scope") === "legacy" && !id) {
    query = query.in("quality_status", ["legacy"]);
    query = query.filter("recommend", "not.is", null);
  }
  if (automation) {
    const due = await adminSupabase().rpc("reel_due_automation_movies_v1");
    if (due.error || !Array.isArray(due.data))
      return NextResponse.json(
        { success: false, error: "Automated verification queue unavailable." },
        { status: 503 },
      );
    const ids: string[] = due.data.map(
      (r: { review_id: string }) => r.review_id,
    );
    if (
      ids.length > AUTOMATION_VERIFY_LIMIT ||
      ids.some((id) => !uuid.test(id))
    )
      return NextResponse.json(
        { success: false, error: "Invalid automated verification queue." },
        { status: 503 },
      );
    if (!ids.length)
      return NextResponse.json({
        success: true,
        processed: 0,
        enriched: 0,
        held: 0,
        noContent: 0,
        failed: 0,
        deferred: 0,
        captionMetrics: emptyCaptionMetrics(!!process.env.SUPADATA_API_KEY?.trim()),
      });
    query = query
      .filter("id", "in", "(" + ids.join(",") + ")")
      .filter("quality_status", "eq", "pending")
      .filter("movie_id", "not.is", null)
      .filter("show_id", "is", null)
      .filter("game_id", "is", null)
      .filter("season_number", "is", null);
  }
  if (creatorId) query = query.eq("creator_id", creatorId);
  if (id) query = query.eq("id", id);
  if (cursor) query = query.gt("id", cursor);
  const { data: reviews, error } = await query;
  if (error)
    return NextResponse.json(
      { success: false, error: "Could not read review queue" },
      { status: 500 },
    );

  let processed = 0,
    enriched = 0,
    held = 0,
    noContent = 0,
    failed = 0,
    deferred = 0,
    stoppedReason: string | null = null,
    last: string | null = null;
  const reports: Record<string, unknown>[] = [];
  const captionMetrics = emptyCaptionMetrics(!!process.env.SUPADATA_API_KEY?.trim());
  for (const row of reviews ?? []) {
    if (Date.now() - started > 165000) {
      stoppedReason = "time_budget";
      break;
    }
    processed++;
    last = row.id;
    let target: CatalogMatch | null = null;
    let inspection: InspectionAttempt[] | undefined;
    let captionCache: CaptionCacheInfo | undefined;
    let claim: JobClaim | null = null;
    const existingTarget = [
      ["movie", row.movie_id],
      ["tv", row.show_id],
      ["game", row.game_id],
    ].filter(([, id]) => id != null);
    const oldType = existingTarget[0]?.[0] as Medium | undefined;
    const oldId = existingTarget[0]?.[1];
    const creator = Array.isArray(row.creators)
      ? row.creators[0]
      : row.creators;
    const report = (reason: string, extra: Record<string, unknown> = {}) =>
      reports.push({
        id: row.id,
        videoId: row.youtube_video_id,
        title: row.title,
        reason,
        oldTarget: { type: oldType, id: oldId },
        oldRecommend: row.recommend,
        oldSnippet: row.snippet,
        oldScore: row.score,
        ...(inspect
          ? { engine: INSPECT_ENGINE, inspection: inspection ?? [] }
          : {}),
        ...(captionCache ? { captionCache } : {}),
        ...(!audit ? { engine: INCOMING_ENGINE } : {}),
        ...extra,
      });
    async function hold(reason: string, transcript?: string) {
      held++;
      report(
        reason,
        target
          ? {
              candidate: {
                id: target.id,
                title: target.title,
                medium: target.medium,
                season: target.season,
              },
            }
          : {},
      );
      if (!audit) {
        let update = adminSupabase()
          .from("reviews")
          .update(
            qualityFields(
              "needs_review",
              reason,
              target ?? undefined,
              transcript,
              undefined,
              INCOMING_ENGINE,
            ),
          )
          .eq("id", row.id)
          .eq("youtube_video_id", row.youtube_video_id)
          .eq("quality_status", row.quality_status)
          .eq("is_manual_override", false)
          .is("episode_number", null)
          .eq("is_neutral", false)
          .is("recommend", null)
          .in("quality_status", ["legacy", "pending"]);
        update = row.creator_id
          ? update.eq("creator_id", row.creator_id)
          : update.is("creator_id", null);
        if (oldType === "movie") update = update.eq("movie_id", oldId);
        if (oldType === "game") update = update.eq("game_id", oldId);
        if (oldType === "tv") {
          update = update.eq("show_id", oldId);
          update =
            row.season_number == null
              ? update.is("season_number", null)
              : update.eq("season_number", row.season_number);
        }
        const { data, error } = await update.select("id");
        if (error || !data?.length) {
          failed++;
          held--;
          if (claim)
            await finishJob(
              claim,
              retryOutcome(
                "record_changed_during_verification",
                claim.attempts,
              ),
              row.title,
              target,
            );
        } else if (claim)
          await finishJob(
            claim,
            terminalOutcome("held", reason),
            row.title,
            target,
          );
      }
    }
    if (existingTarget.length !== 1 || !creator?.youtube_channel_id) {
      // Invalid historical rows still stay withheld even if no queue job can be created.
      await hold("stored_target_or_creator_invalid");
      continue;
    }
    if (!audit) {
      try {
        claim = (
          await claimJob({
            videoId: row.youtube_video_id,
            stage: "verify",
            creatorId: row.creator_id,
            reviewId: row.id,
            title: row.title,
            manual,
          })
        ).claim;
      } catch {
        stoppedReason = "ingestion_queue_unavailable";
        break;
      }
      if (!claim) {
        deferred++;
        continue;
      }
    }
    const retry = async (reason: string) => {
      if (claim)
        await finishJob(
          claim,
          retryOutcome(reason, claim.attempts),
          row.title,
          target,
        );
    };
    if (!audit) {
      // Historical duplicates must not create another vote for the same critic/target.
      let duplicate = adminSupabase()
        .from("reviews")
        .select("id")
        .eq("creator_id", row.creator_id)
        .neq("id", row.id)
        .in(
          "quality_status",
          oldType === "tv" ? ["verified"] : ["legacy", "verified"],
        )
        .not("recommend", "is", null)
        .eq("is_neutral", false)
        .is("episode_number", null)
        .limit(1);
      duplicate =
        oldType === "movie"
          ? duplicate.eq("movie_id", oldId)
          : oldType === "game"
            ? duplicate.eq("game_id", oldId)
            : duplicate.eq("show_id", oldId);
      duplicate =
        row.season_number == null
          ? duplicate.is("season_number", null)
          : duplicate.eq("season_number", row.season_number);
      const prior = await duplicate;
      if (prior.error) {
        await retry("duplicate_check_unavailable");
        stoppedReason = "duplicate_check_unavailable";
        break;
      }
      if (prior.data?.length) {
        await hold("duplicate_creator_target");
        continue;
      }
    }
    const source = await fetchVideoSource(row.youtube_video_id, yt);
    if (!source) {
      failed++;
      report("video_metadata_unavailable");
      await retry("video_metadata_unavailable");
      continue;
    }
    if (source.channelId !== creator.youtube_channel_id) {
      await hold("wrong_creator");
      continue;
    }
    // No transcript, no automatic score. Description and thumbnails only establish identity.
    if (!source.thumbnailUrl) {
      noContent++;
      report("thumbnail_unavailable");
      await retry("thumbnail_unavailable");
      continue;
    }
    // Fresh metadata above confirms the creator before either private cache path.
    const cachedCaption = inspect
      ? await fetchCachedRecoveryTranscript(
          row.youtube_video_id,
          source.channelId,
          rapid,
          process.env.SUPADATA_API_KEY,
        )
      : null;
    const scheduledCaption = automation
      ? await fetchCachedRecoveryTranscript(
          row.youtube_video_id, source.channelId, rapid, process.env.SUPADATA_API_KEY,
          { retrieve: fetchScheduledTranscript, directory: scheduledCaptionDirectory(process.env.REEL_CAPTION_CACHE_DIR) },
        )
      : null;
    if (scheduledCaption) recordCaptionMetrics(captionMetrics, scheduledCaption);
    const caption =
      scheduledCaption ??
      cachedCaption ??
      (audit
        ? await fetchTranscriptDetailed(row.youtube_video_id, rapid)
        : await fetchRecoveryTranscript(
            row.youtube_video_id,
            rapid,
            process.env.SUPADATA_API_KEY,
          ));
    captionCache = (scheduledCaption ?? cachedCaption)?.captionCache;
    if (!caption.ok) {
      noContent++;
      report(caption.reason, {
        captionAttempts: caption.attempts,
        captionHttpStatus: caption.httpStatus ?? null,
        ...("captionChecks" in caption
          ? { captionChecks: caption.captionChecks }
          : {}),
      });
      await retry(caption.reason);
      if (!audit && providerBlocked(caption.reason)) {
        stoppedReason = caption.reason;
        break;
      }
      continue;
    }
    const transcript = caption.transcript;
    const stored = {
      id: Number(oldId),
      medium: oldType!,
      season: row.season_number ?? null,
      channelId: creator.youtube_channel_id,
    };
    const evaluation = inspect
      ? await inspectCandidate(source, transcript, stored, { ai, tmdb })
      : audit
        ? await evaluateReview(source, transcript, stored, { ai, tmdb })
        : await evaluateIncomingReview(source, transcript, stored, {
            ai,
            tmdb,
          });
    if ("inspection" in evaluation)
      inspection = evaluation.inspection as InspectionAttempt[];
    target = evaluation.target;
    if (evaluation.kind !== "verified") {
      if (evaluation.kind === "held") await hold(evaluation.reason, transcript);
      else {
        if (evaluation.kind === "missing") noContent++;
        else failed++;
        report(evaluation.reason);
        await retry(evaluation.reason);
        if (!audit && providerBlocked(evaluation.reason)) {
          stoppedReason = evaluation.reason;
          break;
        }
      }
      continue;
    }
    const result = evaluation.result;
    target = evaluation.target;
    const verifiedReport = {
      candidate: {
        id: target.id,
        title: target.title,
        medium: target.medium,
        season: target.season,
      },
      proposedRecommend: result.recommend,
      proposedScore: result.score,
      proposedSnippet: result.snippet,
      verdictEvidence: result.verdictEvidence,
      changed:
        result.recommend !== row.recommend || result.snippet !== row.snippet,
    };
    if (audit) {
      report("verified", verifiedReport);
      enriched++;
      continue;
    }
    // Commit the verified review and its lease outcome in one transaction.
    // The RPC rechecks the exact stored snapshot, creator and competing votes.
    if (!claim || evaluation.kind !== "verified") {
      failed++;
      report("verification_claim_missing");
      continue;
    }
    const { data, error } = await adminSupabase().rpc(
      "reel_publish_pending_review_v1",
      pendingPublicationRequest(row, claim, source, transcript, evaluation),
    );
    if (error || !data) {
      failed++;
      report("database_verification_write_failed");
      await retry("database_verification_write_failed");
      continue;
    }
    if (data.status === "verified") {
      report("verified", verifiedReport);
      enriched++;
    } else if (data.status === "duplicate") {
      await hold("duplicate_creator_target");
    } else {
      failed++;
      report("record_changed_during_verification");
      if (data.status !== "claim_changed")
        await retry("record_changed_during_verification");
    }
  }
  const more =
    !!last &&
    !id &&
    ((reviews?.length ?? 0) >= limit || processed < (reviews?.length ?? 0));
  if (enriched && !audit) {
    try {
      revalidateTag("review-scores");
    } catch {}
  }
  return NextResponse.json({
    success: true,
    audit,
    processed,
    enriched,
    held,
    noContent,
    failed,
    deferred,
    stoppedReason,
    ...(automation ? { captionMetrics } : {}),
    removed: 0,
    reports,
    nextCursor: more ? last : null,
    tip: more
      ? "There may be more — continue with nextCursor"
      : audit
        ? "Audit complete for this batch; no reviews were changed"
        : "Batch complete. Held records remain available for human review.",
  });
}
