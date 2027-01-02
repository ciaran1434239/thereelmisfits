import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import {
  ChannelLookupError,
  resolveYouTubeChannel,
} from "@/lib/reviews/youtube-channel";

export async function GET() {
  const db = adminSupabase();
  const channels = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db
      .from("creators")
      .select("id,name,handle,avatar_url,youtube_channel_id,content_types")
      .order("name")
      .order("id")
      .range(offset, offset + 499);
    if (error)
      return NextResponse.json(
        { error: "Could not read critic channels." },
        { status: 503 },
      );
    channels.push(...(data ?? []));
    if (!data || data.length < 500) break;
  }
  const status = await db.rpc("reel_channel_discovery_status_v1");
  const states = new Map(
    (status.error ? [] : (status.data ?? [])).map(
      (s: { creator_id: string }) => [s.creator_id, s],
    ),
  );
  return NextResponse.json(
    channels.map((c) => ({ ...c, discovery: states.get(c.id) ?? null })),
  );
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (
    !body ||
    typeof body.handle !== "string" ||
    Object.keys(body).some((k) => k !== "handle")
  )
    return NextResponse.json(
      { error: "A YouTube channel address is required." },
      { status: 400 },
    );
  try {
    const channel = await resolveYouTubeChannel(
      body.handle,
      process.env.YOUTUBE_API_KEY ?? "",
    );
    const db = adminSupabase();
    const existing = () =>
      db
        .from("creators")
        .select("id,name")
        .eq("youtube_channel_id", channel.youtube_channel_id)
        .maybeSingle();
    const before = await existing();
    if (before.error) throw Error();
    if (before.data)
      return NextResponse.json({
        success: true,
        existing: true,
        ...before.data,
      });
    const inserted = await db
      .from("creators")
      .insert({ ...channel, content_types: ["review"] })
      .select("id,name")
      .single();
    if (inserted.error?.code === "23505") {
      const after = await existing();
      if (!after.error && after.data)
        return NextResponse.json({
          success: true,
          existing: true,
          ...after.data,
        });
      return NextResponse.json(
        {
          error:
            "That channel conflicts with an existing channel address. No existing settings were changed.",
        },
        { status: 409 },
      );
    }
    if (inserted.error || !inserted.data) throw Error();
    return NextResponse.json({
      success: true,
      existing: false,
      ...inserted.data,
    });
  } catch (e) {
    if (e instanceof ChannelLookupError)
      return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json(
      { error: "Could not save the channel. No review or rating was changed." },
      { status: 503 },
    );
  }
}
// Deleting channels through this endpoint formerly deleted every associated
// review. Use the review library's non-destructive controls instead.
