import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import {
  HISTORICAL_CHANNEL_LIMIT,
  searchHistoricalFilm,
  validCreator,
  validMovieId,
  validChannel,
} from "@/lib/reviews/historical-search";

export const dynamic = "force-dynamic";
export const maxDuration = 90;
const fail = (error: string, status = 400) =>
  NextResponse.json({ success: false, error }, { status });
async function coverage(id: number) {
  const db = adminSupabase();
  const [movie, creators, reviews] = await Promise.all([
    db
      .from("movies")
      .select("id,title,release_date")
      .eq("id", id)
      .maybeSingle(),
    db
      .from("creators")
      .select("id,name,youtube_channel_id,content_types")
      .order("name"),
    db
      .from("reviews")
      .select("id,creator_id,quality_status,recommend")
      .eq("movie_id", id)
      .order("id")
      .limit(1000),
  ]);
  if (
    movie.error ||
    creators.error ||
    reviews.error ||
    reviews.data?.length === 1000
  )
    throw Error("Catalogue lookup unavailable");
  if (!movie.data) return null;
  const rows = reviews.data ?? [];
  const channels = (creators.data ?? [])
    .filter(
      (c) =>
        c.content_types?.includes("review") &&
        validChannel(c.youtube_channel_id),
    )
    .map((c) => {
      const existing = rows.filter((r) => r.creator_id === c.id);
      const counted = existing.some(
        (r) =>
          ["verified", "legacy"].includes(r.quality_status) &&
          typeof r.recommend === "boolean",
      );
      return {
        id: String(c.id),
        name: c.name,
        youtube_channel_id: c.youtube_channel_id,
        existing: existing.length > 0,
        counted,
        reviewId: existing[0]?.id ?? null,
      };
    });
  return { movie: movie.data, channels, stored: rows.length };
}
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("movie");
  if (!raw || !/^\d+$/.test(raw) || !validMovieId(Number(raw)))
    return fail("Choose a movie from the catalogue.");
  try {
    const result = await coverage(Number(raw));
    if (!result) return fail("Movie not found.", 404);
    return NextResponse.json({
      success: true,
      ...result,
      channels: result.channels.map(({ youtube_channel_id, ...c }) => c),
    });
  } catch {
    return fail("Historical catalogue temporarily unavailable.", 503);
  }
}
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (
    !body ||
    Object.keys(body).sort().join(",") !== "creatorIds,movieId" ||
    !validMovieId(body.movieId) ||
    !Array.isArray(body.creatorIds) ||
    body.creatorIds.length < 1 ||
    body.creatorIds.length > HISTORICAL_CHANNEL_LIMIT ||
    !body.creatorIds.every(validCreator) ||
    new Set(body.creatorIds).size !== body.creatorIds.length
  )
    return fail("Select up to six distinct review channels.");
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return fail("YouTube API configuration missing.", 503);
  try {
    const result = await coverage(body.movieId);
    if (!result) return fail("Movie not found.", 404);
    const channels = result.channels.filter(
      (c) => body.creatorIds.includes(c.id) && !c.existing,
    );
    if (channels.length !== body.creatorIds.length)
      return fail(
        "A selected critic already has a stored review or is not a review channel. Refresh coverage.",
        409,
      );
    const found = await searchHistoricalFilm(result.movie, channels, key);
    // Compare every result with the actual stored source, even if it is attached
    // to another title. Do not stage a second copy or silently move it.
    const ids = found.candidates.map((c) => c.videoId);
    const prior = ids.length
      ? await adminSupabase()
          .from("reviews")
          .select("id,youtube_video_id,movie_id")
          .in("youtube_video_id", ids)
      : { data: [], error: null };
    if (prior.error)
      return fail(
        "Could not check discovered sources against the existing library.",
        503,
      );
    const stored = new Map(
      (prior.data ?? []).map((r) => [r.youtube_video_id, r]),
    );
    return NextResponse.json({
      success: true,
      ...found,
      candidates: found.candidates.map((c) => ({
        ...c,
        existing: stored.get(c.videoId) ?? null,
      })),
    });
  } catch {
    return fail("Historical search temporarily unavailable.", 503);
  }
}
