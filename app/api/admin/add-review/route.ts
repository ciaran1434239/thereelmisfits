import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { classifyMetadata } from "@/lib/reviews/model";
import { fetchVideoSource } from "@/lib/reviews/source";
import { resolveTargetDetailed } from "@/lib/reviews/resolve";
import {
  identityIssue,
  episodeCue,
  televisionCue,
  multipleReviewCue,
} from "@/lib/reviews/policy";
import { extractSeason } from "@/lib/sync-helpers";

export const dynamic = "force-dynamic";
function videoIdFrom(input: string) {
  return /^[\w-]{11}$/.test(input.trim())
    ? input.trim()
    : (input
        .match(/[?&]v=([\w-]{11})|youtu\.be\/([\w-]{11})|embed\/([\w-]{11})/)
        ?.slice(1)
        .find(Boolean) ?? null);
}
export async function GET(req: NextRequest) {
  const videoId = videoIdFrom(req.nextUrl.searchParams.get("videoId") ?? "");
  if (!videoId)
    return NextResponse.json(
      { success: false, error: "Invalid YouTube video ID" },
      { status: 400 },
    );
  const prior = await adminSupabase().from("reviews")
    .select("id")
    .eq("youtube_video_id", videoId)
    .limit(1);
  if (prior.error)
    return NextResponse.json(
      { success: false, error: "Could not check the review database" },
      { status: 500 },
    );
  if (prior.data?.length)
    return NextResponse.json(
      {
        success: false,
        error: "This video already exists; inspect it in Reviews",
      },
      { status: 409 },
    );
  const source = await fetchVideoSource(
    videoId,
    process.env.YOUTUBE_API_KEY ?? "",
  );
  if (!source)
    return NextResponse.json(
      { success: false, error: "YouTube metadata unavailable" },
      { status: 404 },
    );
  const classification = source.thumbnailUrl
    ? await classifyMetadata(source, process.env.OPENAI_API_KEY ?? "")
    : null;
  const issue = classification
    ? identityIssue(classification, source)
    : "classification_unavailable";
  const lookup =
    classification && !issue
      ? await resolveTargetDetailed(
          classification,
          source,
          process.env.TMDB_API_KEY ?? "",
        )
      : null;
  const match = lookup?.kind === "matched" ? lookup.target : null;
  return NextResponse.json({
    success: true,
    videoId,
    title: source.title,
    publishedAt: source.publishedAt,
    channelId: source.channelId,
    classification: {
      isReview: !!classification && classification.status === "review",
      contentTitle: classification?.title ?? null,
      contentType: classification?.medium ?? null,
      scope: classification?.scope ?? null,
      thumbnailText: classification?.thumbnailText ?? null,
      issue: issue ?? (lookup && lookup.kind !== "matched" ? lookup.reason : !match ? "catalogue_match_unconfirmed" : null),
    },
    tmdbMatch:
      match && match.medium !== "game"
        ? {
            id: match.id,
            title: match.title,
            type: match.medium,
            release_date: match.releaseDate,
            backdrop_path: match.backdrop_path,
            poster_path: match.poster_path,
          }
        : null,
    snippet: null,
  });
}

export async function POST(req: NextRequest) {
  const { videoId, creatorId, tmdbId, tmdbType, recommend, confirmIdentity } =
    await req.json();
  if (
    typeof videoId !== "string" ||
    !/^[\w-]{11}$/.test(videoId) ||
    !creatorId ||
    !Number.isInteger(tmdbId) ||
    tmdbId <= 0 ||
    !["movie", "tv"].includes(tmdbType) ||
    ![true, false, null].includes(recommend) ||
    confirmIdentity !== true
  )
    return NextResponse.json(
      {
        success: false,
        error:
          "Confirm the exact title, medium, release version and overall verdict first.",
      },
      { status: 400 },
    );
  const source = await fetchVideoSource(
    videoId,
    process.env.YOUTUBE_API_KEY ?? "",
  );
  if (!source)
    return NextResponse.json(
      { success: false, error: "Could not verify original video metadata" },
      { status: 422 },
    );
  const { data: creator, error: creatorError } = await adminSupabase().from("creators")
    .select("youtube_channel_id")
    .eq("id", creatorId)
    .maybeSingle();
  if (
    creatorError ||
    !creator ||
    creator.youtube_channel_id !== source.channelId
  )
    return NextResponse.json(
      {
        success: false,
        error: "Selected critic does not own this YouTube video",
      },
      { status: 422 },
    );
  if (
    multipleReviewCue(source.title) ||
    (tmdbType === "movie" && televisionCue(source.title)) ||
    (tmdbType === "tv" && episodeCue(source.title))
  )
    return NextResponse.json(
      {
        success: false,
        error:
          "The video appears to review an episode or multiple titles; it cannot safely contribute a film/season verdict.",
      },
      { status: 422 },
    );
  const classification = source.thumbnailUrl
    ? await classifyMetadata(source, process.env.OPENAI_API_KEY ?? "")
    : null;
  if (
    classification &&
    (classification.scope === "episode" ||
      classification.scope === "multiple" ||
      (tmdbType === "movie" &&
        televisionCue(classification.thumbnailText ?? "")))
  )
    return NextResponse.json(
      {
        success: false,
        error:
          "The source thumbnail or classification indicates episodes or multiple subjects. No aggregate verdict was saved.",
      },
      { status: 422 },
    );
  const prior = await adminSupabase().from("reviews")
    .select("id")
    .eq("youtube_video_id", videoId)
    .limit(1);
  if (prior.error || prior.data?.length)
    return NextResponse.json(
      { success: false, error: "Could not confirm a new unique review ID" },
      { status: 409 },
    );
  const key = process.env.TMDB_API_KEY;
  if (!key)
    return NextResponse.json(
      { success: false, error: "TMDB configuration missing" },
      { status: 503 },
    );
  const r = await fetch(
    `https://api.themoviedb.org/3/${tmdbType}/${tmdbId}?api_key=${encodeURIComponent(key)}`,
    { next: { revalidate: 86400 }, signal: AbortSignal.timeout(10000) },
  );
  const details = r.ok ? await r.json() : null;
  const release = details?.release_date ?? details?.first_air_date;
  if (
    !details ||
    !release ||
    !Number.isFinite(Date.parse(release)) ||
    Date.parse(release) > Date.parse(source.publishedAt) + 14 * 86400000
  )
    return NextResponse.json(
      {
        success: false,
        error:
          "Could not confirm that the selected version was available when reviewed",
      },
      { status: 422 },
    );
  const year = source.title.match(/\((19\d{2}|20\d{2})\)/);
  if (year && year[1] !== release.slice(0, 4))
    return NextResponse.json(
      {
        success: false,
        error: "Release year in video title conflicts with selected version",
      },
      { status: 422 },
    );
  const title = details.title ?? details.name;
  const base = {
    id: tmdbId,
    title,
    slug:
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") +
      "-" +
      tmdbId,
    backdrop_path: details.backdrop_path,
    poster_path: details.poster_path,
  };
  const item =
    tmdbType === "movie"
      ? await adminSupabase().from("movies").upsert({ ...base, release_date: release })
      : await adminSupabase().from("shows")
          .upsert({ ...base, first_air_date: release });
  if (item.error)
    return NextResponse.json(
      { success: false, error: "Content could not be saved" },
      { status: 500 },
    );
  const season = tmdbType === "tv" ? extractSeason(source.title) : null;
  let duplicates = adminSupabase().from("reviews")
    .select("id")
    .eq("creator_id", creatorId);
  duplicates =
    tmdbType === "movie"
      ? duplicates.eq("movie_id", tmdbId)
      : duplicates.eq("show_id", tmdbId);
  if (tmdbType === "tv")
    duplicates =
      season === null
        ? duplicates.is("season_number", null)
        : duplicates.eq("season_number", season);
  const dup = await duplicates.limit(1);
  if (dup.error || dup.data?.length)
    return NextResponse.json(
      {
        success: false,
        error: "This creator already has a review for this title/season",
      },
      { status: 409 },
    );
  const target =
    tmdbType === "movie"
      ? { movie_id: tmdbId }
      : { show_id: tmdbId, season_number: season };
  const { error } = await adminSupabase().from("reviews")
    .insert({
      ...target,
      creator_id: creatorId,
      youtube_video_id: videoId,
      title: source.title,
      posted_at: source.publishedAt,
      score: 0,
      recommend,
      snippet: null,
      is_manual_override: recommend !== null,
      quality_status: recommend === null ? "pending" : "verified",
      quality_audit: {
        engine: "manual",
        checkedAt: new Date().toISOString(),
        reason:
          recommend === null
            ? "manually_matched_awaiting_transcript"
            : "human_confirmed_title_and_verdict",
      },
    });
  return NextResponse.json(
    error
      ? { success: false, error: "Review could not be saved" }
      : { success: true },
    { status: error ? 500 : 200 },
  );
}
