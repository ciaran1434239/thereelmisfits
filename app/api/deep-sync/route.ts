import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { classifyMetadata } from "@/lib/reviews/model";
import { fetchVideoSource } from "@/lib/reviews/source";
import { resolveTarget } from "@/lib/reviews/resolve";
import { storePending } from "@/lib/reviews/persist";
import {
  discoverChannelPlaylists,
  orderIntakeCandidates,
  summarizeDiscovery,
  type Upload,
} from "@/lib/reviews/discovery";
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
import {
  AUTOMATION_INTAKE_LIMIT,
  AUTOMATION_LOOKBACK_HOURS,
  AUTOMATION_PAGES,
} from "@/lib/reviews/automation";
export const maxDuration = 300;
export const dynamic = "force-dynamic";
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
  const automation = url.searchParams.get("automation") === "1";
  if (
    (creatorId && !validUuid(creatorId)) ||
    (video && (!validVideoId(video) || !creatorId || !manual)) ||
    (manual && !video) ||
    (automation && (manual || creatorId || video))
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
  const pages = automation
    ? AUTOMATION_PAGES
    : Math.max(
        1,
        Math.min(
          12,
          Math.floor(Number(url.searchParams.get("pages") ?? 4)) || 4,
        ),
      );
  const hours = automation
      ? AUTOMATION_LOOKBACK_HOURS
      : Math.max(0, Number(url.searchParams.get("since") ?? 0) || 0),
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
        (!automation && c.content_types?.includes("gaming"))) &&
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
  // Retain every eligible source; prioritize likely reviews without excluding unmarked headlines.
  const work: {
    creator: (typeof creators)[number];
    uploads: (Upload & { due?: boolean })[];
  }[] = [];
  const discoveredIds = new Set<string>();
  const unknownDateIds = new Set<string>();
  const candidateIds = new Set<string>();
  const visitedIds = new Set<string>();
  let channelsRead = 0;
  let channelsIncomplete = 0;
  const deadline = started + 85000;
  const scanned = video
    ? null
    : await discoverChannelPlaylists(
        creators.map((c) => c.youtube_channel_id.replace(/^UC/, "UU")),
        yt,
        pages,
        cutoff,
        deadline,
      );
  for (const creator of creators) {
    const dueUploads = due.get(String(creator.id)) ?? [];
    const dueIds = new Set(dueUploads.map((u) => u.id));
    const uploads = new Map(dueUploads.map((u) => [u.id, u]));
    if (video) {
      uploads.set(video, { id: video, title: "" });
    } else {
      const result = scanned?.get(
        creator.youtube_channel_id.replace(/^UC/, "UU"),
      );
      if (!result) channelsIncomplete++;
      else {
        if (!result.complete && Date.now() >= deadline) timedOut = true;
        if (result.pagesRead > 0) channelsRead++;
        if (!result.complete) channelsIncomplete++;
        if (result.failed) channelFailures++;
        for (const upload of result.discovered) discoveredIds.add(upload.id);
        for (const id of result.dateUnknown) unknownDateIds.add(id);
        for (const upload of result.candidates) uploads.set(upload.id, upload);
      }
    }
    for (const id of uploads.keys()) candidateIds.add(id);
    if (uploads.size)
      work.push({
        creator,
        uploads: [...uploads.values()].map((u) => ({
          ...u,
          due: dueIds.has(u.id),
        })),
      });
  }
  outer: for (const { creator, upload } of orderIntakeCandidates(work)) {
    if (Date.now() - started > 205000) {
      timedOut = true;
      break outer;
    }
    if (
      attempted >=
      (automation ? AUTOMATION_INTAKE_LIMIT : MAX_IMPORT_ATTEMPTS_PER_RUN)
    ) {
      budgetReached = true;
      break outer;
    }
    visitedIds.add(upload.id);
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
            else if (automation && identity.medium !== "movie")
              outcome = terminalOutcome("held", "nonfilm_automation_deferred");
            else {
              const target = await resolveTarget(identity, source, tmdb);
              if (!target)
                outcome = terminalOutcome("held", "ambiguous_catalogue_match");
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
    discovery: video
      ? undefined
      : summarizeDiscovery({
          discovered: discoveredIds,
          dateUnknown: unknownDateIds,
          candidates: candidateIds,
          visited: visitedIds,
          channels: creators.length,
          channelsRead,
          channelsIncomplete,
        }),
    note: "New matches are unscored. Intake outcomes persist privately; held sources require deliberate retry.",
  });
}
