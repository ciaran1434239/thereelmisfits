import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { localAdminOrigin } from "@/lib/admin-access";
import { adminSupabase } from "@/lib/supabase-admin";
import {
  readCachedCaption,
  fetchCachedRecoveryTranscript,
} from "@/lib/reviews/caption-cache";
import { fetchVideoSource } from "@/lib/reviews/source";
import { checkedQuote } from "@/lib/reviews/policy";
import { recoveryKey } from "@/lib/reviews/recovery-queue";
import {
  validCandidate,
  validDraft,
  sourceBlockers,
  CAPTION_CACHE_BLOCKER,
} from "@/lib/reviews/recovery-approval";
import {
  existingRecoveryTarget,
  fetchMissingRecoveryTarget,
} from "@/lib/reviews/recovery-target";

export const dynamic = "force-dynamic";
const columns =
  "id,youtube_video_id,title,creator_id,movie_id,show_id,game_id,season_number,episode_number,is_neutral,recommend,quality_audit,quality_status,is_manual_override,score,snippet,headline,verdict_text,verdict_short,posted_at" as const;
const messages: Record<string, string> = {
  active_job:
    "A verification job is still active. Wait for it to finish and recheck.",
  stale_review:
    "Review changed or was already restored. Refresh the queue before proceeding.",
  duplicate:
    "A duplicate review appeared since the check. Nothing was restored.",
  creator_changed: "Creator identity changed. Nothing was restored.",
  missing_target: "The verified film catalogue entry is missing.",
  target_changed: "The film catalogue entry changed. Recheck the target.",
  security_not_ready:
    "The reviews table is not secured for private audit data. Publication is disabled.",
  invalid_request: "Database rejected the approval request.",
};
export async function POST(req: NextRequest) {
  const origin = localAdminOrigin(
    req.headers.get("host"),
    req.nextUrl.protocol,
    req.nextUrl.hostname,
    process.env.NODE_ENV,
  );
  if (!origin || req.headers.get("origin") !== origin)
    return NextResponse.json(
      { success: false, error: "Local recovery approval only." },
      { status: 403 },
    );
  const body = await req.json().catch(() => null);
  const c = body?.candidate,
    d = body?.draft;
  const publish = body?.action === "publish";
  const refreshCaptions = body?.action === "refresh-captions";
  if (
    !validCandidate(c) ||
    !validDraft(c, d) ||
    d.decision !== "approve" ||
    (body.action !== undefined &&
      body.action !== "check" &&
      body.action !== "publish" &&
      body.action !== "refresh-captions") ||
    (publish && body.confirmPublish !== true) ||
    (refreshCaptions && body.confirmRefresh !== true)
  )
    return NextResponse.json(
      {
        success: false,
        error:
          "Complete the original-source approval and explicit publication confirmation first.",
      },
      { status: 400 },
    );
  const blocked = (blockers: string[], status = publish ? 409 : 200) =>
    NextResponse.json(
      {
        success: !publish,
        ready: false,
        blockers,
        checkedAt: new Date().toISOString(),
        readOnly: true,
        ...(publish ? { error: blockers.join(" ") } : {}),
      },
      { status },
    );
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.YOUTUBE_API_KEY)
    return blocked([
      "Server-only database or YouTube credential is not configured.",
    ]);
  let writeAttempted = false;
  try {
    const db = adminSupabase();
    const { data: row, error } = await db
      .from("reviews")
      .select(`${columns},creators(youtube_channel_id)` as const)
      .eq("id", c.id)
      .eq("quality_status", "needs_review")
      .eq("is_manual_override", false)
      .maybeSingle();
    if (error) return blocked(["Could not verify the current withheld row."]);
    if (
      !row ||
      row.movie_id !== c.oldId ||
      row.show_id !== null ||
      row.game_id !== null ||
      row.youtube_video_id !== c.videoId ||
      !row.creator_id ||
      row.season_number !== null ||
      row.episode_number !== null ||
      recoveryKey({
        id: row.id,
        videoId: row.youtube_video_id,
        videoTitle: row.title,
        critic: "",
        creatorId: row.creator_id,
        target: "",
        targetId: row.movie_id,
        medium: "movie",
        season: row.season_number,
        episode: row.episode_number,
        storedVerdict: row.is_neutral
          ? "neutral"
          : row.recommend === true
            ? "recommend"
            : row.recommend === false
              ? "skip"
              : "unclear",
        reason: row.quality_audit?.reason ?? "No recorded reason",
      }) !== c.expectedKey
    )
      return blocked([
        "The withheld review changed or is no longer eligible. Refresh the queue.",
      ]);
    const creator = Array.isArray(row.creators)
      ? row.creators[0]
      : row.creators;
    if (!creator?.youtube_channel_id)
      return blocked(["Stored creator channel is missing."]);
    const [target, duplicate, videoDuplicate, source, probe] =
      await Promise.all([
        db
          .from("movies")
          .select("id,title,release_date")
          .eq("id", c.targetId)
          .maybeSingle(),
        db
          .from("reviews")
          .select("id")
          .eq("creator_id", row.creator_id)
          .eq("movie_id", c.targetId)
          .neq("id", c.id)
          .limit(1),
        db
          .from("reviews")
          .select("id")
          .eq("youtube_video_id", c.videoId)
          .neq("id", c.id)
          .limit(1),
        fetchVideoSource(c.videoId, process.env.YOUTUBE_API_KEY),
        db.rpc("reel_restore_movie_review_v2", {
          p_request: { mode: "probe" },
        }),
      ]);
    const blockers: string[] = [];
    if (
      probe.error ||
      probe.data?.status !== "installed" ||
      probe.data?.version !== 2
    )
      blockers.push(
        "The atomic recovery database function is not installed yet.",
      );
    else if (probe.data?.protectedReviews !== true)
      blockers.push(messages.security_not_ready ?? "Reviews are not secured.");
    let resolved = null;
    if (target.error || duplicate.error || videoDuplicate.error)
      blockers.push("Could not verify catalogue and duplicate checks.");
    else {
      if (target.data) {
        resolved = existingRecoveryTarget(c, target.data);
        if (!resolved)
          blockers.push(
            "Catalogue title or release year does not match the proposal.",
          );
      } else if (c.targetId === c.oldId) {
        blockers.push("The existing film catalogue entry is missing.");
      } else {
        resolved = await fetchMissingRecoveryTarget(
          c,
          process.env.TMDB_API_KEY ?? "",
        );
        if (!resolved)
          blockers.push(
            "Missing film could not be verified against fresh TMDB metadata.",
          );
      }
      if (duplicate.data?.length)
        blockers.push("This critic already has a review for this film.");
      if (videoDuplicate.data?.length)
        blockers.push("This video is attached to another review.");
    }
    let transcript: string | null = null;
    if (!source || source.channelId !== creator.youtube_channel_id)
      blockers.push(
        "Original video or creator identity could not be verified.",
      );
    else {
      transcript = await readCachedCaption(c.videoId, source.channelId);
      // Check dates against the fresh actual catalogue record as well as the proposal.
      const actual = resolved
        ? { ...c, releaseDate: resolved.release_date }
        : c;
      const issues = sourceBlockers(actual, source, transcript, d.includeQuote);
      if (
        refreshCaptions &&
        !transcript &&
        !blockers.length &&
        issues.length === 1 &&
        issues[0] === CAPTION_CACHE_BLOCKER
      ) {
        if (!process.env.RAPIDAPI_KEY)
          blockers.push("Caption provider configuration is missing.");
        else {
          const caption = await fetchCachedRecoveryTranscript(
            c.videoId,
            source.channelId,
            process.env.RAPIDAPI_KEY,
            process.env.SUPADATA_API_KEY,
          );
          if (caption.ok)
            transcript = await readCachedCaption(c.videoId, source.channelId);
          else
            blockers.push(
              "Caption refresh failed: " +
                caption.reason.replaceAll("_", " ") +
                ".",
            );
        }
      }
      blockers.push(
        ...sourceBlockers(actual, source, transcript, d.includeQuote),
      );
    }
    if (blockers.length || !resolved || !source || !transcript)
      return blocked(
        blockers.length ? blockers : ["Source verification incomplete."],
      );
    if (!publish)
      return NextResponse.json({
        success: true,
        ready: true,
        blockers: [],
        checkedAt: new Date().toISOString(),
        readOnly: true,
        createMissing: resolved.createMissing,
      });

    // Do not trust a successful browser preflight. All checks above were fresh;
    // repeat mutable DB checks inside one atomic function with exact snapshot.
    const expected = Object.fromEntries(
      columns.split(",").map((key) => [key, row[key as keyof typeof row]]),
    );
    const snippet = d.includeQuote ? checkedQuote(c.snippet, transcript) : null;
    if (d.includeQuote && !snippet)
      return blocked(["Confirmed quote no longer matches the source."]);
    writeAttempted = true;
    const { data, error: writeError } = await db.rpc(
      "reel_restore_movie_review_v2",
      {
        p_request: {
          mode: "publish",
          expected,
          target: resolved,
          recommend: c.recommend,
          snippet,
          sourceTitle: source.title,
          sourcePostedAt: source.publishedAt,
          sourceChannel: source.channelId,
          audit: {
            candidateEngine: c.engine,
            humanNote: d.note.trim(),
            verdictEvidence: c.evidence,
            transcriptHash: createHash("sha256")
              .update(transcript)
              .digest("hex"),
          },
        },
      },
    );
    if (writeError || !data)
      return NextResponse.json(
        {
          success: false,
          error:
            "Database did not confirm the restore. Refresh the queue and check the review before retrying.",
        },
        { status: 409 },
      );
    if (data.status !== "published")
      return blocked([
        messages[data.status] ?? "The database declined the restore.",
      ]);
    // The transaction has committed. Cache failure must never suggest a retry.
    let cacheRefreshed = true;
    try {
      revalidateTag("review-scores");
      for (const path of [
        "/",
        "/movie/" + c.oldId,
        "/movie/" + c.targetId,
        "/movies",
        "/reviews",
        "/charts",
        "/clash",
      ])
        revalidatePath(path);
    } catch {
      cacheRefreshed = false;
    }
    return NextResponse.json({
      success: true,
      published: true,
      id: data.id,
      oldMovieId: data.oldMovieId,
      movieId: data.movieId,
      createdMovie: data.createdMovie === true,
      cacheRefreshed,
      checkedAt: new Date().toISOString(),
    });
  } catch {
    if (writeAttempted)
      return NextResponse.json(
        {
          success: false,
          error:
            "Restore outcome could not be confirmed. Refresh the queue before retrying.",
        },
        { status: 409 },
      );
    return blocked([
      "Preflight could not complete. No database changes were made.",
    ]);
  }
}
