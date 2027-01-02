import { NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
export const dynamic = "force-dynamic";
export async function GET() {
  const captionFallbackConfigured = !!process.env.SUPADATA_API_KEY?.trim();
  const enabled = process.env.REEL_INGESTION_ENABLED === "true";
  const configured =
    !!process.env.REEL_INGESTION_TOKEN &&
    process.env.REEL_INGESTION_TOKEN.length >= 32 &&
    !!process.env.OPENAI_API_KEY &&
    !!process.env.TMDB_API_KEY &&
    !!process.env.YOUTUBE_API_KEY &&
    !!process.env.RAPIDAPI_KEY &&
    !!process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !!process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    const { data, error } = await adminSupabase()
      .from("review_automation_runs")
      .select("stage,status,started_at,finished_at,summary")
      .order("started_at", { ascending: false })
      .limit(8);
    if (error) throw Error();
    return NextResponse.json(
      { success: true, enabled, configured, captionFallbackConfigured, runs: data ?? [] },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      {
        success: false,
        enabled,
        configured,
        captionFallbackConfigured,
        error: "Run history unavailable.",
      },
      { status: 503 },
    );
  }
}
