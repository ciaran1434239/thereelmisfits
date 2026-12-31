import { NextRequest, NextResponse } from "next/server";
import { localAdminOrigin } from "@/lib/admin-access";
import { adminSupabase } from "@/lib/supabase-admin";
import { readCachedCaption } from "@/lib/reviews/caption-cache";
import { fetchVideoSource } from "@/lib/reviews/source";
import { normalizeTitle } from "@/lib/reviews/policy";
import { recoveryKey } from "@/lib/reviews/recovery-queue";
import {
  validCandidate,
  validDraft,
  sourceBlockers,
} from "@/lib/reviews/recovery-approval";
export const dynamic = "force-dynamic";

// Read-only preflight. Client proposals are not trusted as proof of a verdict.
// This endpoint cannot publish a review or create a missing title.
export async function POST(req: NextRequest) {
  const origin = localAdminOrigin(
    req.headers.get("host"),
    req.nextUrl.protocol,
    req.nextUrl.hostname,
    process.env.NODE_ENV,
  );
  if (!origin || req.headers.get("origin") !== origin)
    return NextResponse.json(
      { success: false, error: "Local read-only approval check only." },
      { status: 403 },
    );
  const body = await req.json().catch(() => null);
  const c = body?.candidate,
    d = body?.draft;
  if (!validCandidate(c) || !validDraft(c, d) || d.decision !== "approve")
    return NextResponse.json(
      { success: false, error: "Complete the original-source approval first." },
      { status: 400 },
    );
  const blocked = (blockers: string[]) =>
    NextResponse.json({
      success: true,
      ready: false,
      blockers,
      checkedAt: new Date().toISOString(),
      readOnly: true,
    });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.YOUTUBE_API_KEY)
    return blocked([
      "Server-only database or YouTube credential is not configured.",
    ]);
  try {
    const db = adminSupabase();
    const { data: row, error } = await db
      .from("reviews")
      .select(
        "id,youtube_video_id,title,creator_id,movie_id,show_id,game_id,season_number,episode_number,is_neutral,recommend,quality_audit,creators(youtube_channel_id)",
      )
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
    const [target, duplicate, videoDuplicate, source] = await Promise.all([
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
    ]);
    const blockers: string[] = [];
    if (target.error || duplicate.error || videoDuplicate.error)
      blockers.push("Could not verify catalogue and duplicate checks.");
    else {
      if (!target.data)
        blockers.push(
          "Correct target is not in the local movie catalogue yet.",
        );
      else if (
        typeof target.data.title !== "string" ||
        normalizeTitle(target.data.title) !== normalizeTitle(c.targetTitle) ||
        typeof target.data.release_date !== "string" ||
        target.data.release_date.slice(0, 4) !== c.releaseDate.slice(0, 4)
      )
        blockers.push(
          "Catalogue title or release year does not match the proposal.",
        );
      if (duplicate.data?.length)
        blockers.push(
          "This critic already has a review for the corrected film.",
        );
      if (videoDuplicate.data?.length)
        blockers.push("This video is attached to another review.");
    }
    if (!source || source.channelId !== creator.youtube_channel_id)
      blockers.push(
        "Original video or creator identity could not be verified.",
      );
    else
      blockers.push(
        ...sourceBlockers(
          c,
          source,
          await readCachedCaption(c.videoId, source.channelId),
          d.includeQuote,
        ),
      );
    if (blockers.length) return blocked(blockers);
    return NextResponse.json({
      success: true,
      ready: true,
      blockers: [],
      checkedAt: new Date().toISOString(),
      readOnly: true,
    });
  } catch {
    return blocked([
      "Preflight could not complete. No database changes were made.",
    ]);
  }
}
