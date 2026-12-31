import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { validUuid } from "@/lib/reviews/ingestion-policy";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams,
    creator = p.get("creator"),
    stage = p.get("stage"),
    filter = p.get("filter") ?? "action";
  if (
    (creator && !validUuid(creator)) ||
    (stage && !["intake", "verify"].includes(stage)) ||
    !["action", "all", "finished"].includes(filter)
  )
    return NextResponse.json(
      { success: false, error: "Invalid queue filter" },
      { status: 400 },
    );
  const offset = Math.max(
    0,
    Math.min(10000, Math.floor(Number(p.get("offset")) || 0)),
  );
  let q = adminSupabase()
    .from("review_ingestion_jobs")
    .select(
      "video_id,stage,creator_id,review_id,title,status,reason,attempts,lease_until,next_attempt_at,target,updated_at,creators(name)",
      { count: "exact" },
    )
    .order("updated_at", { ascending: false })
    .order("video_id")
    .range(offset, offset + 24);
  if (creator) q = q.eq("creator_id", creator);
  if (stage) q = q.eq("stage", stage);
  if (filter === "action")
    q = q.in("status", ["working", "retry", "attention", "held"]);
  else if (filter === "finished")
    q = q.in("status", ["not_review", "duplicate", "queued", "verified"]);
  const { data, error, count } = await q;
  if (error)
    return NextResponse.json(
      { success: false, error: "Could not load the private ingestion queue." },
      { status: 503 },
    );
  return NextResponse.json({
    success: true,
    jobs: data ?? [],
    total: count ?? 0,
  });
}
