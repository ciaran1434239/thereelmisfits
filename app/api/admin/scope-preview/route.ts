import { localAdminOrigin } from "@/lib/admin-access";
import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { fetchVideoSource, type CaptionAttempt } from "@/lib/reviews/source";
import {
  fetchCachedRecoveryTranscript,
  type CaptionCacheInfo,
} from "@/lib/reviews/caption-cache";
import {
  inspectScopedCandidate,
  SCOPED_ENGINE,
  SCOPED_MODEL,
  type ScopedPreview,
} from "@/lib/reviews/scoped-candidate";
import type { Medium } from "@/lib/reviews/policy";
import {
  recoveryKey,
  REMATCH_ENGINE,
  REFINEMENT_ENGINE,
} from "@/lib/reviews/recovery-queue";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const local = (req: NextRequest) => {
  const expected = localAdminOrigin(
    req.headers.get("host"),
    req.nextUrl.protocol,
    req.nextUrl.hostname,
    process.env.NODE_ENV,
  );
  return !!expected && req.headers.get("origin") === expected;
};

// One review per request. Never write a verdict. The UI can request three
// sequentially without downloading transcripts or any benchmark files.
export async function POST(req: NextRequest) {
  if (!local(req))
    return NextResponse.json(
      { success: false, error: "Scope preview is local and read-only." },
      { status: 403 },
    );
  const body = await req.json().catch(() => null);
  if (
    !body ||
    body.confirmPreview !== true ||
    (body.id != null && (typeof body.id !== "string" || !uuid.test(body.id))) ||
    (body.cursor != null &&
      (typeof body.cursor !== "string" || !uuid.test(body.cursor))) ||
    (!!body.id && !!body.cursor) ||
    (body.withheldOnly === true &&
      (!body.id ||
        typeof body.expectedKey !== "string" ||
        body.expectedKey.length > 4000)) ||
    (body.withheldOnly !== undefined && body.withheldOnly !== true) ||
    (body.rematchPreview !== undefined &&
      (body.rematchPreview !== true ||
        body.withheldOnly !== true ||
        !body.id)) ||
    (body.refinementPreview !== undefined &&
      (body.refinementPreview !== true || body.rematchPreview !== true))
  )
    return NextResponse.json(
      { success: false, error: "Invalid preview request." },
      { status: 400 },
    );
  const ai = process.env.OPENAI_API_KEY,
    yt = process.env.YOUTUBE_API_KEY,
    rapid = process.env.RAPIDAPI_KEY,
    tmdb = process.env.TMDB_API_KEY;
  if (!ai || !yt || !rapid || !tmdb)
    return NextResponse.json(
      { success: false, error: "Review engine configuration is missing." },
      { status: 503 },
    );
  const model = process.env.REVIEW_SCOPE_MODEL?.trim() || SCOPED_MODEL;
  let query: any = adminSupabase()
    .from("reviews")
    .select(
      "id,youtube_video_id,title,creator_id,show_id,movie_id,game_id,season_number,episode_number,is_neutral,recommend,quality_status,quality_audit,creators(youtube_channel_id)",
    )
    .eq("is_manual_override", false)
    .not("youtube_video_id", "is", null)
    .order("id")
    .limit(1);
  if (body.id) {
    query = query.eq("id", body.id);
    // Recovery preview must not accidentally recheck a published/changed row.
    if (body.withheldOnly === true)
      query = query.eq("quality_status", "needs_review");
  } else {
    query = query
      .not("show_id", "is", null)
      .in("quality_status", ["legacy", "pending", "needs_review"]);
    if (body.cursor) query = query.gt("id", body.cursor);
  }
  const { data, error } = await query;
  if (error)
    return NextResponse.json(
      { success: false, error: "Could not read review queue." },
      { status: 500 },
    );
  const row = data?.[0];
  if (!row)
    return NextResponse.json({
      success: true,
      done: true,
      report: null,
      nextCursor: null,
    });
  const base = {
    id: row.id,
    title: row.title,
    videoId: row.youtube_video_id,
    engine:
      body.refinementPreview === true
        ? REFINEMENT_ENGINE
        : body.rematchPreview === true
          ? REMATCH_ENGINE
          : SCOPED_ENGINE,
    model,
    oldSeason: row.season_number,
    oldEpisode: row.episode_number,
    oldVerdict: row.is_neutral
      ? "neutral"
      : row.recommend === true
        ? "recommend"
        : row.recommend === false
          ? "skip"
          : "unclear",
  };
  if (body.withheldOnly === true) {
    // Refuse to spend source/model credits if the selected snapshot changed.
    const medium =
      row.movie_id != null
        ? "movie"
        : row.show_id != null
          ? "tv"
          : row.game_id != null
            ? "game"
            : "unknown";
    const snapshot = recoveryKey({
      id: row.id,
      videoId: row.youtube_video_id,
      videoTitle: row.title,
      critic: "",
      creatorId: row.creator_id ?? "",
      target: "",
      targetId: row.movie_id ?? row.show_id ?? row.game_id ?? null,
      medium,
      season: row.season_number,
      episode: row.episode_number,
      storedVerdict: base.oldVerdict as
        "recommend" | "skip" | "neutral" | "unclear",
      reason: row.quality_audit?.reason ?? "No recorded reason",
    });
    if (snapshot !== body.expectedKey)
      return NextResponse.json(
        {
          success: false,
          error:
            "The review changed since the queue was loaded. Refresh the recovery queue before checking.",
        },
        { status: 409 },
      );
  }
  const report = (
    kind: ScopedPreview["kind"],
    reason: string,
    extra: Partial<ScopedPreview> & {
      captionChecks?: CaptionAttempt[];
      captionCache?: CaptionCacheInfo;
    } = {},
  ) =>
    NextResponse.json({
      success: true,
      done: false,
      nextCursor: body.id ? null : row.id,
      report: { ...base, kind, reason, ...extra },
    });
  const targets = (
    [
      ["movie", row.movie_id],
      ["tv", row.show_id],
      ["game", row.game_id],
    ] as [Medium, number | null][]
  ).filter(([, id]) => id != null);
  const c = Array.isArray(row.creators) ? row.creators[0] : row.creators;
  if (targets.length !== 1 || !c?.youtube_channel_id)
    return report("held", "stored_target_or_creator_invalid");
  const source = await fetchVideoSource(row.youtube_video_id, yt);
  if (!source) return report("missing", "video_metadata_unavailable");
  if (source.channelId !== c.youtube_channel_id)
    return report("held", "wrong_creator");
  if (!source.thumbnailUrl) return report("missing", "thumbnail_unavailable");
  const caption = await fetchCachedRecoveryTranscript(
    row.youtube_video_id,
    source.channelId,
    rapid,
    process.env.SUPADATA_API_KEY,
  );
  if (!caption.ok)
    return report("missing", caption.reason, {
      captionChecks: caption.captionChecks,
      captionCache: caption.captionCache,
    });
  const [medium, id] = targets[0]!;
  const inspection = await inspectScopedCandidate(
    source,
    caption.transcript,
    {
      id: Number(id),
      medium,
      season: row.season_number ?? null,
      episode: row.episode_number ?? null,
      channelId: c.youtube_channel_id,
    },
    { ai, tmdb },
    model,
    undefined,
    body.rematchPreview === true,
    body.refinementPreview === true,
  );
  return report(inspection.kind, inspection.reason, {
    ...inspection,
    captionChecks: caption.captionChecks,
    captionCache: caption.captionCache,
  });
}
