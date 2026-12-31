import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { classifyMetadata } from "@/lib/reviews/model";
import { fetchVideoSource } from "@/lib/reviews/source";
import { resolveTarget } from "@/lib/reviews/resolve";
import { storePending } from "@/lib/reviews/persist";
import { isBlocklisted } from "@/lib/sync-helpers";
import { identityIssue, candidateMultiReview } from "@/lib/reviews/policy";
import { claimJob, finishJob } from "@/lib/reviews/ingestion-jobs";
import {
  MAX_IMPORT_ATTEMPTS_PER_RUN,
  providerBlocked,
  retryOutcome,
  terminalOutcome,
  validUuid,
  validVideoId,
  type JobOutcome,
} from "@/lib/reviews/ingestion-policy";
export const maxDuration = 300;
export const dynamic = "force-dynamic";
type Upload = { id: string; title: string };
async function fetchVideos(
  playlistId: string,
  key: string,
  pages: number,
  cutoff: number,
): Promise<Upload[]> {
  const ids = new Map<string, Upload>();
  let token: string | undefined;
  for (let page = 0; page < pages; page++) {
    const query = new URLSearchParams({
      key,
      playlistId,
      part: "snippet,contentDetails",
      maxResults: "50",
    });
    if (token) query.set("pageToken", token);
    const res = await fetch(
      "https://www.googleapis.com/youtube/v3/playlistItems?" + query,
      { cache: "no-store", signal: AbortSignal.timeout(12000) },
    );
    if (!res.ok) throw Error("playlist_unavailable");
    const data = await res.json();
    if (!Array.isArray(data.items)) throw Error("playlist_unavailable");
    for (const video of data.items) {
      const date = Date.parse(
        video.contentDetails?.videoPublishedAt ?? video.snippet?.publishedAt,
      );
      const id =
        video.contentDetails?.videoId ?? video.snippet?.resourceId?.videoId;
      const title =
        typeof video.snippet?.title === "string" ? video.snippet.title : "";
      if (
        validVideoId(id) &&
        (!cutoff || date >= cutoff) &&
        !isBlocklisted(title)
      )
        ids.set(id, { id, title });
    }
    token = data.nextPageToken;
    if (
      !token ||
      (cutoff &&
        data.items.some(
          (v: any) =>
            Date.parse(
              v.contentDetails?.videoPublishedAt ?? v.snippet?.publishedAt,
            ) < cutoff,
        ))
    )
      break;
  }
  return [...ids.values()];
}
export async function GET(req: NextRequest) {
  const key = process.env.OPENAI_API_KEY,
    yt = process.env.YOUTUBE_API_KEY,
    tmdb = process.env.TMDB_API_KEY;
  if (!key || !yt || !tmdb)
    return NextResponse.json(
      { success: false, error: "Missing review engine API configuration" },
      { status: 503 },
    );
  const started = Date.now(),
    url = req.nextUrl,
    creatorId = url.searchParams.get("creator"),
    video = url.searchParams.get("video");
  const manual = url.searchParams.get("retry") === "1";
  if (
    (creatorId && !validUuid(creatorId)) ||
    (video && (!validVideoId(video) || !creatorId || !manual)) ||
    (manual && !video)
  )
    return NextResponse.json(
      { success: false, error: "Invalid source retry request." },
      { status: 400 },
    );
  const db = adminSupabase();
  // Fail closed before any paid classification if the private queue isn't installed.
  const health = await db
    .from("review_ingestion_jobs")
    .select("video_id")
    .limit(1);
  if (health.error)
    return NextResponse.json(
      {
        success: false,
        error:
          "Private ingestion queue unavailable. Install the database migration; no imports started.",
      },
      { status: 503 },
    );
  if (video) {
    const job = await db
      .from("review_ingestion_jobs")
      .select("video_id")
      .eq("video_id", video)
      .eq("stage", "intake")
      .eq("creator_id", creatorId!)
      .maybeSingle();
    if (job.error || !job.data)
      return NextResponse.json(
        { success: false, error: "Source not found in the intake queue." },
        { status: 404 },
      );
  }
  const pages = Math.max(
    1,
    Math.min(12, Number(url.searchParams.get("pages") ?? 4) || 4),
  );
  const hours = Math.max(0, Number(url.searchParams.get("since") ?? 0) || 0),
    cutoff = hours ? Date.now() - hours * 3600000 : 0;
  const { data: all, error } = await db
    .from("creators")
    .select("*")
    .order("id");
  if (error)
    return NextResponse.json(
      { success: false, error: "Could not read review channels" },
      { status: 500 },
    );
  const creators = (all ?? []).filter(
    (c) =>
      (c.content_types?.includes("review") ||
        c.content_types?.includes("gaming")) &&
      (!creatorId || String(c.id) === creatorId) &&
      typeof c.youtube_channel_id === "string" &&
      c.youtube_channel_id.startsWith("UC"),
  );
  let added = 0,
    skipped = 0,
    existing = 0,
    needsReview = 0,
    deferred = 0,
    attempted = 0,
    channelFailures = 0,
    timedOut = false,
    budgetReached = false,
    stoppedReason: string | null = null;
  const issues: { videoId: string; reason: string }[] = [];
  const issue = (id: string, reason: string) => {
    needsReview++;
    if (issues.length < 50) issues.push({ videoId: id, reason });
  };
  // Due jobs must remain discoverable even after the upload date window expires.
  const due = new Map<string, Upload[]>();
  if (!video && creators.length) {
    const now = new Date().toISOString();
    const base = () =>
      db
        .from("review_ingestion_jobs")
        .select("creator_id,video_id,title")
        .eq("stage", "intake")
        .in(
          "creator_id",
          creators.map((c) => String(c.id)),
        );
    const [retries, expired] = await Promise.all([
      base()
        .eq("status", "retry")
        .lte("next_attempt_at", now)
        .order("next_attempt_at")
        .limit(150),
      base()
        .eq("status", "working")
        .lte("lease_until", now)
        .order("lease_until")
        .limit(150),
    ]);
    if (retries.error || expired.error)
      return NextResponse.json(
        {
          success: false,
          error: "Could not read due intake jobs; no imports started.",
        },
        { status: 503 },
      );
    for (const row of [...(retries.data ?? []), ...(expired.data ?? [])]) {
      const key = String(row.creator_id);
      const uploads = due.get(key) ?? [];
      uploads.push({ id: row.video_id, title: row.title ?? "" });
      due.set(key, uploads);
    }
  }
  // Rotate across channels before spending the next paid-classification slot.
  const work: { creator: (typeof creators)[number]; uploads: Upload[] }[] = [];
  for (const creator of creators) {
    const uploads = new Map(
      (due.get(String(creator.id)) ?? []).map((u) => [u.id, u]),
    );
    if (Date.now() - started > 85000) {
      timedOut = true;
    } else {
      try {
        const discovered = video
          ? [{ id: video, title: "" }]
          : await fetchVideos(
              creator.youtube_channel_id.replace(/^UC/, "UU"),
              yt,
              pages,
              cutoff,
            );
        for (const u of discovered) uploads.set(u.id, u);
      } catch {
        channelFailures++;
      }
    }
    if (uploads.size) work.push({ creator, uploads: [...uploads.values()] });
  }
  outer: for (
    let index = 0;
    work.some((w) => index < w.uploads.length);
    index++
  ) {
    for (const { creator, uploads } of work) {
      const upload = uploads[index];
      if (!upload) continue;
      if (Date.now() - started > 205000) {
        timedOut = true;
        break outer;
      }
      if (attempted >= MAX_IMPORT_ATTEMPTS_PER_RUN) {
        budgetReached = true;
        break outer;
      }
      const prior = await db
        .from("reviews")
        .select("id")
        .eq("youtube_video_id", upload.id)
        .limit(1);
      if (prior.error) {
        stoppedReason = "database_read_failed";
        break outer;
      }
      if (prior.data?.length) {
        existing++;
        continue;
      }
      let claim;
      try {
        claim = (
          await claimJob({
            videoId: upload.id,
            stage: "intake",
            creatorId: String(creator.id),
            title: upload.title,
            manual,
          })
        ).claim;
      } catch {
        stoppedReason = "ingestion_queue_unavailable";
        break outer;
      }
      if (!claim) {
        deferred++;
        continue;
      }
      attempted++;
      let title = upload.title;
      let outcome: JobOutcome;
      try {
        const source = await fetchVideoSource(upload.id, yt);
        if (!source)
          outcome = retryOutcome("video_metadata_unavailable", claim.attempts);
        else if (source.channelId !== creator.youtube_channel_id)
          outcome = terminalOutcome("held", "wrong_creator");
        else if (!source.thumbnailUrl)
          outcome = retryOutcome("thumbnail_unavailable", claim.attempts);
        else {
          title = source.title;
          if (candidateMultiReview(source))
            outcome = terminalOutcome("held", "multi_review_or_commentary");
          else {
            const identity = await classifyMetadata(source, key);
            if (!identity)
              outcome = retryOutcome(
                "classification_unavailable",
                claim.attempts,
              );
            else if (identity.status === "not_review")
              outcome = terminalOutcome("not_review", "metadata_not_review");
            else {
              const problem = identityIssue(identity, source);
              if (problem) outcome = terminalOutcome("held", problem);
              else {
                const target = await resolveTarget(identity, source, tmdb);
                if (!target)
                  outcome = terminalOutcome(
                    "held",
                    "ambiguous_catalogue_match",
                  );
                else {
                  const result = await storePending(source, target, claim);
                  if (result.status === "queued") {
                    added++;
                    continue;
                  }
                  outcome =
                    result.status === "retry"
                      ? retryOutcome(result.reason, claim.attempts)
                      : terminalOutcome(result.status, result.reason);
                  await finishJob(claim, outcome, title, target);
                  if (outcome.status === "duplicate") skipped++;
                  else issue(upload.id, outcome.reason);
                  if (result.reason === "database_stage_unconfirmed") {
                    stoppedReason = result.reason;
                    break outer;
                  }
                  continue;
                }
              }
            }
          }
        }
        await finishJob(claim, outcome, title);
      } catch {
        stoppedReason = "ingestion_outcome_unconfirmed";
        break outer;
      }
      if (outcome.status === "not_review" || outcome.status === "duplicate")
        skipped++;
      else issue(upload.id, outcome.reason);
      if (providerBlocked(outcome.reason)) {
        stoppedReason = outcome.reason;
        break outer;
      }
    }
  }
  return NextResponse.json({
    success: true,
    added,
    newReviewsAdded: added,
    existing,
    skipped,
    needsReview,
    deferred,
    attempted,
    channelFailures,
    issues,
    timedOut,
    budgetReached,
    stoppedReason,
    note: "New matches are unscored. Intake outcomes persist privately; held sources require deliberate retry.",
  });
}
