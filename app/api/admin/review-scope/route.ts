import { localAdminOrigin } from "@/lib/admin-access";
import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { scopeKey } from "@/lib/reviews/scope";

const fail = (error: string, status = 400) =>
  NextResponse.json({ success: false, error }, { status });
export async function POST(req: NextRequest) {
  // Do not open a new unauthenticated production write endpoint.
  const expected = localAdminOrigin(
    req.headers.get("host"),
    req.nextUrl.protocol,
    req.nextUrl.hostname,
    process.env.NODE_ENV,
  );
  if (!expected || req.headers.get("origin") !== expected)
    return fail("Local development Review Desk only", 403);
  const body = await req.json().catch(() => null);
  if (
    !body ||
    typeof body.id !== "string" ||
    body.confirmIdentity !== true ||
    !["recommend", "skip", "neutral"].includes(body.verdict) ||
    typeof body.evidence !== "string" ||
    body.evidence.trim().length < 15 ||
    body.evidence.length > 500
  )
    return fail(
      "Confirm the source and enter a short evidence note (15–500 characters).",
    );
  const { data: row, error } = await adminSupabase()
    .from("reviews")
    .select("*")
    .eq("id", body.id)
    .maybeSingle();
  if (error || !row) return fail("Review not found", 404);
  if (
    !row.creator_id ||
    [row.movie_id, row.show_id, row.game_id].filter((v) => v != null).length !==
      1
  )
    return fail("Correct the catalogue match and creator first.");
  const season = body.season_number,
    episode = body.episode_number;
  if (
    season === undefined ||
    episode === undefined ||
    !scopeKey(season, episode) ||
    (!row.show_id && (season !== null || episode !== null))
  )
    return fail("Choose an exact valid review scope.");
  if (row.show_id && season !== null) {
    const key = process.env.TMDB_API_KEY;
    if (!key) return fail("TMDB configuration missing", 503);
    const path =
      "tv/" +
      row.show_id +
      "/season/" +
      season +
      (episode === null ? "" : "/episode/" + episode);
    try {
      const result = await fetch(
        "https://api.themoviedb.org/3/" +
          path +
          "?api_key=" +
          encodeURIComponent(key),
        { signal: AbortSignal.timeout(10000) },
      );
      if (!result.ok)
        return fail(
          "That season or episode could not be verified against TMDB.",
        );
      const info = await result.json();
      if (
        info.season_number !== season ||
        (episode !== null && info.episode_number !== episode)
      )
        return fail("Catalogue scope does not match.");
    } catch {
      return fail("Catalogue temporarily unavailable.", 503);
    }
  }
  // Film catalogue currently expects one review per critic/title. Refuse an
  // ambiguous duplicate instead of silently overriding a different source.
  if (row.movie_id && body.verdict === "neutral") {
    const duplicate = await adminSupabase()
      .from("reviews")
      .select("id")
      .eq("movie_id", row.movie_id)
      .eq("creator_id", row.creator_id)
      .neq("id", row.id)
      .in("quality_status", ["legacy", "verified"])
      .not("recommend", "is", null)
      .limit(1);
    if (duplicate.error || duplicate.data?.length)
      return fail(
        "Another public film verdict exists for this critic. Resolve the duplicate first.",
        409,
      );
  }
  const recommend =
    body.verdict === "neutral" ? null : body.verdict === "recommend";
  const { data, error: writeError } = await adminSupabase()
    .from("reviews")
    .update({
      season_number: season,
      episode_number: episode,
      is_neutral: body.verdict === "neutral",
      recommend,
      score: 0,
      snippet: null,
      is_manual_override: true,
      quality_status: "verified",
      quality_audit: {
        engine: "manual-scope-v1",
        reason: "human_confirmed_source_scope_and_verdict",
        evidence: body.evidence.trim(),
        checkedAt: new Date().toISOString(),
        previousStatus: row.quality_status,
        previousVerdict: row.recommend,
        previousScore: row.score,
        previousSnippet: row.snippet,
        previousSeason: row.season_number,
        previousEpisode: row.episode_number,
        previousNeutral: row.is_neutral,
        priorEvidence: row.quality_audit,
      },
    })
    .eq("id", row.id)
    .eq("quality_status", row.quality_status)
    .select("id");
  if (writeError || !data?.length)
    return fail("Review changed or could not be saved.", 409);
  return NextResponse.json({ success: true });
}
