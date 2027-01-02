import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { classifyMetadata, type ModelFailure } from "@/lib/reviews/model";
import { fetchVideoSource } from "@/lib/reviews/source";
import { resolveTargetDetailed } from "@/lib/reviews/resolve";
import { matchesHistoricalTarget } from "@/lib/reviews/historical-search";
import { storePending } from "@/lib/reviews/persist";
import {
  discoverChannelPlaylists,
  orderIntakeCandidates,
  orderFilmIntakeCandidates,
  filmIntakePriority,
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
type HistoricalTarget = { movieId: number; creatorId: string; videoId: string };
export async function GET(req: NextRequest) {
  return runImport(req);
}
export async function POST(req: NextRequest) {
  // Explicit one-source historical intake. Never let a query parameter turn an
  // ordinary import into a targeted recovery, and never permit auto retries.
  const body = await req.json().catch(() => null);
  if (
    !body ||
    Object.keys(body).sort().join(",") !== "creatorId,movieId,videoId" ||
    !Number.isSafeInteger(body.movieId) ||
    body.movieId <= 0 ||
    !validUuid(body.creatorId) ||
    !validVideoId(body.videoId) ||
    req.nextUrl.search
  )
    return NextResponse.json(
      { success: false, error: "Invalid historical intake request." },
      { status: 400 },
    );
  return runImport(req, body as HistoricalTarget);
}
async function runImport(req: NextRequest, historical?: HistoricalTarget) {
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
    creatorId = historical?.creatorId ?? url.searchParams.get("creator"),
    video = historical?.videoId ?? url.searchParams.get("video");
  const manual = url.searchParams.get("retry") === "1";
  const automation = url.searchParams.get("automation") === "1";
  if (
    (creatorId && !validUuid(creatorId)) ||
    (video &&
      (!validVideoId(video) || !creatorId || (!manual && !historical))) ||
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
  if (historical) {
    const [movie, previous] = await Promise.all([
      db.from("movies").select("id").eq("id", historical.movieId).maybeSingle(),
      db
        .from("reviews")
        .select("id")
        .eq("movie_id", historical.movieId)
        .eq("creator_id", historical.creatorId)
        .limit(1),
    ]);
    if (movie.error || previous.error)
      return NextResponse.json(
        { success: false, error: "Historical target lookup failed." },
        { status: 503 },
      );
    if (!movie.data)
      return NextResponse.json(
        { success: false, error: "Movie not found in catalogue." },
        { status: 404 },
      );
    if (previous.data?.length)
      return NextResponse.json(
        {
          success: false,
          error:
            "A review from this critic already exists for the selected movie. Inspect or recover it rather than creating another.",
        },
        { status: 409 },
      );
  }
  if (video && !historical) {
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
  // Page explicitly: the provider's default response cap must not omit new channels.
  const all = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db
      .from("creators")
      .select("*")
      .order("id")
      .range(offset, offset + 499);
    if (error)
      return NextResponse.json(
        { success: false, error: "Could not read review channels" },
        { status: 503 },
      );
    all.push(...(data ?? []));
    if (!data || data.length < 500) break;
  }
  const creators = (all ?? []).filter(
    (c) =>
      (c.content_types?.includes("review") ||
        (!automation && !historical && c.content_types?.includes("gaming"))) &&
      (!creatorId || String(c.id) === creatorId) &&
      typeof c.youtube_channel_id === "string" &&
      /^UC[A-Za-z0-9_-]{22}$/.test(c.youtube_channel_id),
  );
  if (historical && creators.length !== 1)
    return NextResponse.json(
      { success: false, error: "Choose an existing review channel." },
      { status: 404 },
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
  if (!automation && !video && creators.length) {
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
  let scanCreators = creators;
  let storedDiscoverySources = 0;
  let queuedDiscoverySources = 0;
  const byCreator = new Map(creators.map((c) => [String(c.id), c]));
  const unavailable = () =>
    NextResponse.json(
      {
        success: false,
        error:
          "Private discovery queue unavailable; no paid classification started.",
      },
      { status: 503 },
    );
  if (automation) {
    const selected = await db.rpc("reel_select_discovery_channels_v1", {
      p_limit: 24,
    });
    if (selected.error || !Array.isArray(selected.data)) return unavailable();
    scanCreators = selected.data.flatMap((row: { creator_id: string }) => {
      const creator = byCreator.get(row.creator_id);
      return creator ? [creator] : [];
    });
  }
  const playlist = (creator: (typeof creators)[number]) =>
    creator.youtube_channel_id.replace(/^UC/, "UU");
  const scanned = video
    ? null
    : await discoverChannelPlaylists(
        scanCreators.map(playlist),
        yt,
        pages,
        cutoff,
        deadline,
      );
  const scans = [];
  const sources = [];
  for (const creator of scanCreators) {
    const dueUploads = due.get(String(creator.id)) ?? [];
    const dueIds = new Set(dueUploads.map((u) => u.id));
    const uploads = new Map(dueUploads.map((u) => [u.id, u]));
    if (video) {
      uploads.set(video, { id: video, title: "" });
    } else {
      const result = scanned?.get(playlist(creator));
      if (!result) channelsIncomplete++;
      else {
        if (!result.complete && Date.now() >= deadline) timedOut = true;
        if (result.pagesRead > 0) channelsRead++;
        if (!result.complete) channelsIncomplete++;
        if (result.failed) channelFailures++;
        for (const upload of result.discovered) discoveredIds.add(upload.id);
        for (const id of result.dateUnknown) unknownDateIds.add(id);
        for (const upload of result.candidates) uploads.set(upload.id, upload);
        if (automation) {
          scans.push({
            creator_id: String(creator.id),
            pages_read: result.pagesRead,
            complete: result.complete,
            failed: result.failed,
          });
          for (const upload of result.candidates) {
            if (
              upload.publishedAt &&
              Date.parse(upload.publishedAt) <= Date.now()
            ) {
              sources.push({
                creator_id: String(creator.id),
                video_id: upload.id,
                title: upload.title,
                published_at: upload.publishedAt,
              });
            }
          }
        }
      }
    }
    for (const id of uploads.keys()) candidateIds.add(id);
    if (!automation && uploads.size)
      work.push({
        creator,
        uploads: [...uploads.values()].map((u) => ({
          ...u,
          due: dueIds.has(u.id),
        })),
      });
  }
  if (automation) {
    // Persist before classifying. A timeout or exhausted AI budget cannot lose
    // newly discovered candidates, and the next run rotates to other channels.
    const saved = await db.rpc("reel_record_discovery_pass_v1", {
      p_scans: scans,
      p_sources: sources,
    });
    if (saved.error || typeof saved.data !== "number") return unavailable();
    storedDiscoverySources = saved.data;
    const queued = await db.rpc("reel_due_discovery_sources_v1", {
      p_limit: 180,
    });
    if (queued.error || !Array.isArray(queued.data)) return unavailable();
    const groups = new Map<string, (typeof work)[number]>();
    for (const row of queued.data as {
      creator_id: string;
      video_id: string;
      title: string;
      due: boolean;
    }[]) {
      const creator = byCreator.get(row.creator_id);
      if (!creator || !validVideoId(row.video_id)) continue;
      const group = groups.get(row.creator_id) ?? { creator, uploads: [] };
      group.uploads.push({ id: row.video_id, title: row.title, due: row.due });
      groups.set(row.creator_id, group);
    }
    work.push(...groups.values());
    queuedDiscoverySources = work.reduce(
      (count, group) => count + group.uploads.length,
      0,
    );
  }
  const selectedPriorities = { due: 0, film: 0, review: 0, other: 0, background: 0 };
  const ordered = automation
    ? orderFilmIntakeCandidates(work)
    : orderIntakeCandidates(work);
  outer: for (const { creator, upload } of ordered) {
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
    if (automation) selectedPriorities[filmIntakePriority(upload)]++;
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
          let modelFailure: ModelFailure | undefined;
          const identity = await classifyMetadata(source, key, f => { modelFailure = f; });
          if (!identity)
            outcome = retryOutcome(
              modelFailure ? "classification_" + modelFailure : "classification_unavailable",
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
              const lookup = await resolveTargetDetailed(identity, source, tmdb);
              const target = lookup.kind === "matched" ? lookup.target : null;
              if (lookup.kind === "error")
                outcome = retryOutcome(lookup.reason, claim.attempts);
              else if (!target)
                outcome = terminalOutcome("held", "ambiguous_catalogue_match");
              else if (
                historical &&
                !matchesHistoricalTarget(historical.movieId, target)
              ) {
                outcome = terminalOutcome("held", "historical_target_mismatch");
                await finishJob(claim, outcome, title, target);
                issue(upload.id, outcome.reason);
                continue;
              } else {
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
          channels: scanCreators.length,
          channelsRead,
          channelsIncomplete,
        }),
    ...(automation
      ? {
          rosterChannels: creators.length,
          channelsScheduled: scanCreators.length,
          storedDiscoverySources,
          queuedDiscoverySources,
          selectedPriorities,
          queueSampleUnvisited: work
            .flatMap((w) => w.uploads)
            .filter((u) => !visitedIds.has(u.id)).length,
        }
      : {}),
    note: "New matches are unscored. Intake outcomes persist privately; held sources require deliberate retry.",
  });
}
