import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  const { id, recommend, confirmIdentity } = await req.json();
  if (
    !id ||
    ![true, false, null].includes(recommend) ||
    confirmIdentity !== true
  )
    return NextResponse.json(
      {
        success: false,
        error: "Confirm the exact reviewed title and verdict first",
      },
      { status: 400 },
    );
  const { data: row, error: readError } = await adminSupabase().from("reviews")
    .select(
      "id,recommend,quality_status,movie_id,show_id,game_id,season_number,episode_number,is_neutral,score,snippet,quality_audit",
    )
    .eq("id", id)
    .maybeSingle();
  if (readError || !row)
    return NextResponse.json(
      { success: false, error: "Review not found" },
      { status: 404 },
    );
  if (recommend !== null && (row.show_id || row.is_neutral)) return NextResponse.json({success:false,error:"Confirm scope and verdict in the local Review Desk."},{status:400});
  const same = row.recommend === recommend;
  // A manual dismissal isn't permission to publish a withheld review.
  const nextStatus = recommend === null ? "needs_review" : "verified";
  const { data, error } = await adminSupabase().from("reviews")
    .update({
      ...(recommend === null ? {} : { recommend }),
      is_manual_override: true,
      quality_status: nextStatus,
      quality_audit: {
        engine: "manual",
        previousStatus: row.quality_status,
        priorEvidence: row.quality_audit ?? null,
        previousVerdict: row.recommend,
        previousScore: row.score,
        previousSnippet: row.snippet,
        checkedAt: new Date().toISOString(),
        reason:
          recommend === null
            ? "human_withheld"
            : "human_confirmed_title_and_verdict",
      },
      ...(recommend === null || (same && row.quality_status === "verified")
        ? {}
        : { snippet: null, score: 0 }),
    })
    .eq("id", id)
    .eq("quality_status", row.quality_status)
    .select("id");
  if (error || !data?.length)
    return NextResponse.json(
      {
        success: false,
        error: "Review changed during confirmation; reload and try again",
      },
      { status: 409 },
    );
  return NextResponse.json({ success: true });
}
