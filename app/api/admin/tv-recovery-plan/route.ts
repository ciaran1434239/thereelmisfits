import { NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import {
  tvRecoveryPriority,
  type TVRow,
} from "@/lib/reviews/tv-recovery-priority";
export const dynamic = "force-dynamic";
export async function GET() {
  const db = adminSupabase();
  const fetchPage = (offset: number) =>
    db
      .from("reviews")
      .select(
        "id,show_id,season_number,episode_number,quality_status,creator_id,title,youtube_video_id,shows(title),creators(name)",
        { count: "exact" },
      )
      .eq("quality_status", "legacy")
      .eq("is_manual_override", false)
      .not("show_id", "is", null)
      .is("movie_id", null)
      .is("game_id", null)
      .order("id")
      .range(offset, offset + 499);
  const rows: TVRow[] = [];
  for (let offset = 0; ;) {
    const { data, error, count } = await fetchPage(offset);
    if (error)
      return NextResponse.json(
        { success: false, error: "TV recovery inventory unavailable." },
        { status: 503 },
      );
    if (!data?.length) break;
    rows.push(...(data as unknown as TVRow[]));
    offset += data.length;
    if (count != null && offset >= count) break;
  }
  return NextResponse.json({
    success: true,
    legacyRows: rows.length,
    groups: tvRecoveryPriority(rows, 20),
  });
}
