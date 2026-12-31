import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { evaluateReview } from "@/lib/reviews/evaluate";
import {
  inspectCandidate,
  allowLocalInspection,
  INSPECT_ENGINE,
  type InspectionAttempt,
} from "@/lib/reviews/candidate-inspect";
import {
  fetchTranscriptDetailed,
  fetchVideoSource,
} from "@/lib/reviews/source";
import { fetchCachedRecoveryTranscript, type CaptionCacheInfo } from "@/lib/reviews/caption-cache";
import { type Medium } from "@/lib/reviews/policy";
import { type CatalogMatch } from "@/lib/reviews/resolve";
import { qualityFields } from "@/lib/reviews/quality";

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
  const limit = Math.min(
    15,
    Math.max(1, Number(params.get("limit") ?? 10) || 10),
  );
  let query = adminSupabase().from("reviews")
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
    last: string | null = null;
  const reports: Record<string, unknown>[] = [];
  for (const row of reviews ?? []) {
    if (Date.now() - started > 165000) break;
    processed++;
    last = row.id;
    let target: CatalogMatch | null = null;
    let inspection: InspectionAttempt[] | undefined;
    let captionCache: CaptionCacheInfo | undefined;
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
        let update = adminSupabase().from("reviews")
          .update(
            qualityFields(
              "needs_review",
              reason,
              target ?? undefined,
              transcript,
            ),
          )
          .eq("id", row.id)
          .eq("is_manual_override", false)
      .is("episode_number", null)
      .eq("is_neutral", false)
          .is("recommend", null)
          .in("quality_status", ["legacy", "pending"]);
        if (oldType === "movie") update = update.eq("movie_id", oldId);
        if (oldType === "game") update = update.eq("game_id", oldId);
        if (oldType === "tv") {
          update = update.eq("show_id", oldId);
          update =
            row.season_number == null
              ? update.is("season_number", null)
              : update.eq("season_number", row.season_number);
        }
        const { error } = await update;
        if (error) failed++;
      }
    }
    if (existingTarget.length !== 1 || !creator?.youtube_channel_id) {
      await hold("stored_target_or_creator_invalid");
      continue;
    }
    const source = await fetchVideoSource(row.youtube_video_id, yt);
    if (!source) {
      failed++;
      report("video_metadata_unavailable");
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
      continue;
    }
    // Only the existing local, audit-only inspection may reuse private captions.
    const cachedCaption = inspect
      ? await fetchCachedRecoveryTranscript(
          row.youtube_video_id,
          source.channelId,
          rapid,
          process.env.SUPADATA_API_KEY,
        )
      : null;
    const caption = cachedCaption ?? await fetchTranscriptDetailed(row.youtube_video_id, rapid);
    captionCache = cachedCaption?.captionCache;
    if (!caption.ok) {
      noContent++;
      report(caption.reason, {
        captionAttempts: caption.attempts,
        captionHttpStatus: caption.httpStatus ?? null,
      });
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
      : await evaluateReview(source, transcript, stored, { ai, tmdb });
    if ("inspection" in evaluation)
      inspection = evaluation.inspection as InspectionAttempt[];
    target = evaluation.target;
    if (evaluation.kind !== "verified") {
      if (evaluation.kind === "held") await hold(evaluation.reason, transcript);
      else {
        if (evaluation.kind === "missing") noContent++;
        else failed++;
        report(evaluation.reason);
      }
      continue;
    }
    const result = evaluation.result;
    target = evaluation.target;
    report("verified", {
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
    });
    if (audit) {
      enriched++;
      continue;
    }
    // Compare the stored identity AND original pending state again on write.
    // A concurrent human override or reclassification must win.
    let write = adminSupabase().from("reviews")
      .update({
        score: result.score,
        recommend: result.recommend,
        snippet: result.snippet,
        ...qualityFields(
          "verified",
          null,
          target,
          transcript,
          result.verdictEvidence,
        ),
      })
      .eq("id", row.id)
      .eq("is_manual_override", false)
      .is("episode_number", null)
      .eq("is_neutral", false)
      .is("recommend", null)
      .in("quality_status", ["legacy", "pending"]);
    write =
      oldType === "movie"
        ? write.eq("movie_id", oldId)
        : oldType === "game"
          ? write.eq("game_id", oldId)
          : write.eq("show_id", oldId);
    if (oldType === "tv")
      write =
        row.season_number == null
          ? write.is("season_number", null)
          : write.eq("season_number", row.season_number);
    const { data, error } = await write.select("id");
    if (error) {
      failed++;
      continue;
    }
    if (data?.length) enriched++;
    else report("record_changed_during_verification");
  }
  const more =
    !!last &&
    !id &&
    ((reviews?.length ?? 0) >= limit || processed < (reviews?.length ?? 0));
  return NextResponse.json({
    success: true,
    audit,
    processed,
    enriched,
    held,
    noContent,
    failed,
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
