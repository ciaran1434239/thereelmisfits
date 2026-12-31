import { NextRequest, NextResponse } from "next/server";
import { localAdminOrigin } from "@/lib/admin-access";
import { adminSupabase } from "@/lib/supabase-admin";
import { validUuid } from "@/lib/reviews/ingestion-policy";
import { fetchVideoSource } from "@/lib/reviews/source";
import { fetchCachedRecoveryTranscript } from "@/lib/reviews/caption-cache";
import { evaluateIncomingReview } from "@/lib/reviews/evaluate";
import {
  inspectScopedCandidate,
  SCOPED_MODEL,
} from "@/lib/reviews/scoped-candidate";
import { REFINEMENT_ENGINE } from "@/lib/reviews/recovery-queue";
import { INCOMING_ENGINE } from "@/lib/reviews/incoming-guard";
import type { Medium } from "@/lib/reviews/policy";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function POST(req: NextRequest) {
  const origin = localAdminOrigin(
    req.headers.get("host"),
    req.nextUrl.protocol,
    req.nextUrl.hostname,
    process.env.NODE_ENV,
  );
  if (!origin || req.headers.get("origin") !== origin)
    return NextResponse.json(
      { success: false, error: "Local read-only pending comparison only." },
      { status: 403 },
    );
  const p = await req.json().catch(() => null);
  if (
    !p ||
    p.confirmPreview !== true ||
    (p.cursor != null && !validUuid(p.cursor)) ||
    (p.creator != null && !validUuid(p.creator))
  )
    return NextResponse.json(
      { success: false, error: "Invalid comparison request." },
      { status: 400 },
    );
  const ai = process.env.OPENAI_API_KEY,
    yt = process.env.YOUTUBE_API_KEY,
    rapid = process.env.RAPIDAPI_KEY,
    tmdb = process.env.TMDB_API_KEY;
  if (!ai || !yt || !rapid || !tmdb)
    return NextResponse.json(
      { success: false, error: "Review engine configuration missing." },
      { status: 503 },
    );
  let q = adminSupabase()
    .from("reviews")
    .select(
      "id,youtube_video_id,title,creator_id,movie_id,show_id,game_id,season_number,episode_number,creators(name,youtube_channel_id)",
    )
    .eq("quality_status", "pending")
    .eq("is_manual_override", false)
    .is("recommend", null)
    .eq("is_neutral", false)
    .is("episode_number", null)
    .order("id")
    .limit(1);
  if (p.cursor) q = q.gt("id", p.cursor);
  if (p.creator) q = q.eq("creator_id", p.creator);
  const { data, error } = await q;
  if (error)
    return NextResponse.json(
      { success: false, error: "Pending source queue unavailable." },
      { status: 503 },
    );
  const row = data?.[0];
  if (!row)
    return NextResponse.json({
      success: true,
      done: true,
      readOnly: true,
      report: null,
      nextCursor: null,
    });
  const creator = Array.isArray(row.creators) ? row.creators[0] : row.creators;
  const base = {
    id: row.id,
    videoId: row.youtube_video_id,
    title: row.title,
    critic: creator?.name ?? "Unknown",
    currentEngine: INCOMING_ENGINE,
    candidateEngine: REFINEMENT_ENGINE,
    model: process.env.REVIEW_SCOPE_MODEL?.trim() || SCOPED_MODEL,
    checkedAt: new Date().toISOString(),
  };
  const output = (summary: object) =>
    NextResponse.json({
      success: true,
      done: false,
      readOnly: true,
      nextCursor: row.id,
      report: { ...base, ...summary },
    });
  const targets = (
    [
      ["movie", row.movie_id],
      ["tv", row.show_id],
      ["game", row.game_id],
    ] as [Medium, number | null][]
  ).filter(([, id]) => id != null);
  if (targets.length !== 1 || !creator?.youtube_channel_id)
    return output({ reason: "stored_target_or_creator_invalid" });
  const source = await fetchVideoSource(row.youtube_video_id, yt);
  if (
    !source ||
    source.channelId !== creator.youtube_channel_id ||
    !source.thumbnailUrl
  )
    return output({ reason: "video_metadata_or_channel_unverified" });
  const caption = await fetchCachedRecoveryTranscript(
    row.youtube_video_id,
    source.channelId,
    rapid,
    process.env.SUPADATA_API_KEY,
  );
  if (!caption.ok)
    return output({
      reason: caption.reason,
      captionCache: caption.captionCache,
    });
  const [medium, id] = targets[0]!;
  if (medium === "game")
    return output({
      reason: "game_candidate_not_supported",
      captionCache: caption.captionCache,
    });
  const stored = {
    id: Number(id),
    medium,
    season: row.season_number ?? null,
    episode: row.episode_number ?? null,
    channelId: source.channelId,
  };
  const current = await evaluateIncomingReview(
    source,
    caption.transcript,
    stored,
    { ai, tmdb },
  );
  // If the current model/provider failed, don't silently spend on candidate calls.
  if (current.kind === "error")
    return output({
      reason: current.reason,
      current,
      captionCache: caption.captionCache,
    });
  const candidate = await inspectScopedCandidate(
    source,
    caption.transcript,
    stored,
    { ai, tmdb },
    base.model,
    undefined,
    true,
    true,
  );
  return output({
    reason: "comparison_complete",
    current,
    candidate,
    captionCache: caption.captionCache,
  });
}
