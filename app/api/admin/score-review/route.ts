import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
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
  const { data: row, error: readError } = await supabase
    .from("reviews")
    .select(
      "id,recommend,quality_status,movie_id,show_id,game_id,season_number,score,snippet",
    )
    .eq("id", id)
    .maybeSingle();
  if (readError || !row)
    return NextResponse.json(
      { success: false, error: "Review not found" },
      { status: 404 },
    );
  const same = row.recommend === recommend;
  // A manual dismissal isn't permission to publish a withheld review.
  const nextStatus = recommend === null ? "needs_review" : "verified";
  const { data, error } = await supabase
    .from("reviews")
    .update({
      recommend,
      is_manual_override: true,
      quality_status: nextStatus,
      quality_audit: {
        engine: "manual",
        checkedAt: new Date().toISOString(),
        reason:
          recommend === null
            ? "human_dismissed"
            : "human_confirmed_title_and_verdict",
      },
      ...(same && row.quality_status === "verified"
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
