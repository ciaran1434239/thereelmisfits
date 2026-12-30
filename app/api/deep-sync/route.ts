import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { classifyMetadata } from "@/lib/reviews/model";
import { fetchVideoSource } from "@/lib/reviews/source";
import { resolveTarget } from "@/lib/reviews/resolve";
import { storePending } from "@/lib/reviews/persist";
import { isBlocklisted } from "@/lib/sync-helpers";
import { identityIssue } from "@/lib/reviews/policy";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

async function fetchVideos(
  playlistId: string,
  key: string,
  pages: number,
  cutoff: number,
) {
  const ids: string[] = [];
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
      { cache: "no-store", signal: AbortSignal.timeout(12_000) },
    );
    if (!res.ok) break;
    const data = await res.json();
    const items = Array.isArray(data.items) ? data.items : [];
    for (const video of items) {
      const date = Date.parse(
        video.contentDetails?.videoPublishedAt ?? video.snippet?.publishedAt,
      );
      const id =
        video.contentDetails?.videoId ?? video.snippet?.resourceId?.videoId;
      if (
        typeof id === "string" &&
        /^[\w-]{11}$/.test(id) &&
        (!cutoff || date >= cutoff) &&
        !isBlocklisted(video.snippet?.title ?? "")
      )
        ids.push(id);
    }
    token = data.nextPageToken;
    if (
      !token ||
      (cutoff &&
        items.some(
          (v: any) =>
            Date.parse(
              v.contentDetails?.videoPublishedAt ?? v.snippet?.publishedAt,
            ) < cutoff,
        ))
    )
      break;
  }
  return [...new Set(ids)];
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
  const started = Date.now();
  const url = req.nextUrl;
  const creatorId = url.searchParams.get("creator");
  const pages = Math.max(
    1,
    Math.min(12, Number(url.searchParams.get("pages") ?? 4) || 4),
  );
  const hours = Math.max(0, Number(url.searchParams.get("since") ?? 0) || 0);
  const cutoff = hours ? Date.now() - hours * 3600000 : 0;
  const { data: all, error } = await adminSupabase().from("creators").select("*");
  if (error)
    return NextResponse.json(
      { success: false, error: "Could not read review channels" },
      { status: 500 },
    );
  const creators = (all ?? []).filter(
    (c) =>
      (c.content_types?.includes("review") ||
        c.content_types?.includes("gaming")) &&
      (!creatorId || String(c.id) === creatorId),
  );
  let added = 0,
    skipped = 0,
    existing = 0,
    needsReview = 0,
    timedOut = false;
  const issues: { videoId: string; reason: string }[] = [];
  const issue = (id: string, reason: string) => {
    needsReview++;
    if (issues.length < 50) issues.push({ videoId: id, reason });
  };
  outer: for (const creator of creators) {
    if (Date.now() - started > 230000) {
      timedOut = true;
      break;
    }
    if (
      typeof creator.youtube_channel_id !== "string" ||
      !creator.youtube_channel_id.startsWith("UC")
    )
      continue;
    let ids: string[];
    try {
      ids = await fetchVideos(
        creator.youtube_channel_id.replace(/^UC/, "UU"),
        yt,
        pages,
        cutoff,
      );
    } catch {
      continue;
    }
    for (const id of ids) {
      if (Date.now() - started > 230000) {
        timedOut = true;
        break outer;
      }
      const prior = await adminSupabase().from("reviews")
        .select("id")
        .eq("youtube_video_id", id)
        .limit(1);
      if (prior.error) {
        issue(id, "database_read_failed");
        continue;
      }
      if (prior.data?.length) {
        existing++;
        continue;
      }
      const source = await fetchVideoSource(id, yt);
      if (!source || source.channelId !== creator.youtube_channel_id) {
        issue(id, "video_metadata_or_channel_unverified");
        continue;
      }
      if (!source.thumbnailUrl) {
        issue(id, "thumbnail_unavailable");
        continue;
      }
      const identity = await classifyMetadata(source, key);
      if (!identity) {
        issue(id, "classification_unavailable");
        continue;
      }
      if (identity.status === "not_review") {
        skipped++;
        continue;
      }
      const problem = identityIssue(identity, source);
      if (problem) {
        issue(id, problem);
        continue;
      }
      const target = await resolveTarget(identity, source, tmdb);
      if (!target) {
        issue(id, "ambiguous_catalogue_match");
        continue;
      }
      if (await storePending(source, target, String(creator.id))) added++;
      else skipped++;
    }
  }
  return NextResponse.json({
    success: true,
    added,
    newReviewsAdded: added,
    existing,
    skipped,
    needsReview,
    issues,
    timedOut,
    note: "New matches are unscored and carry no quote until transcript verification.",
  });
}
