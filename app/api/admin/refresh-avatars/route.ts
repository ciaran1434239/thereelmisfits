import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { adminSupabase } from "@/lib/supabase-admin";

export async function GET() {
  const YT_KEY = process.env.YOUTUBE_API_KEY;

  if (!YT_KEY)
    return NextResponse.json(
      { error: "YouTube API key is missing" },
      { status: 503 },
    );

  const { data: creators, error } = await adminSupabase().from("creators")
    .select("id, name, youtube_channel_id, avatar_url");

  if (error)
    return NextResponse.json(
      { error: "Unable to load critic channels" },
      { status: 502 },
    );
  if (!creators?.length) return NextResponse.json({ updated: 0 });

  // Batch fetch all channel data from YouTube API (50 at a time)
  const ids = creators.map((c) => c.youtube_channel_id).filter(Boolean);
  const results: Record<string, string> = {};

  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const url = `https://www.googleapis.com/youtube/v3/channels?key=${YT_KEY}&id=${chunk.join(",")}&part=snippet`;
    const res = await fetch(url, { cache: "no-store" }).catch(() => null);
    if (!res?.ok)
      return NextResponse.json(
        { error: "YouTube could not refresh channel pictures" },
        { status: 502 },
      );
    const data = await res.json();
    for (const item of data.items ?? []) {
      const thumb =
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url;
      if (thumb) results[item.id] = thumb;
    }
  }

  let updated = 0,
    failed = 0;
  for (const creator of creators) {
    const thumb = results[creator.youtube_channel_id];
    if (thumb && thumb !== creator.avatar_url) {
      const { error } = await adminSupabase().from("creators")
        .update({ avatar_url: thumb })
        .eq("id", creator.id);
      if (!error) updated++;
      else failed++;
    }
  }

  if (updated) revalidatePath("/", "layout");
  const found = Object.keys(results).length;
  return NextResponse.json({
    updated,
    total: creators.length,
    found,
    failed,
    message: `Updated ${updated} critic pictures, ${found} current YouTube pictures found.${failed ? " " + failed + " updates failed." : ""}`,
  });
}
