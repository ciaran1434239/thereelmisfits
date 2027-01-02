import { NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { buildChannelCoverage, type CoverageReview, type CoverageScan } from "@/lib/reviews/channel-coverage";

import { readCoveragePages } from "@/lib/reviews/coverage-pagination";

export const dynamic = "force-dynamic";

// The existing administrator middleware covers this endpoint. Query only
// aggregate inputs; never select quotes, audit evidence or private transcripts.
export async function GET() {
  try {
    const db = adminSupabase();
    // Keyset pagination avoids the provider's default 1,000-row ceiling;
    // incomplete or oversized reports fail closed rather than showing zeros.
    const roster = await readCoveragePages<{id:string;content_types:string[]|null}>((after,limit)=>{
      const q=db.from("creators").select("id,content_types").contains("content_types",["review"]).order("id").limit(limit);
      return after ? q.gt("id",after) : q;
    });
    const reviews = await readCoveragePages<CoverageReview>((after,limit)=>{
      const q=db.from("reviews").select("id,creator_id,movie_id,show_id,game_id,season_number,episode_number,recommend,quality_status,is_neutral,posted_at").order("id").limit(limit);
      return after ? q.gt("id",after) : q;
    });
    const scans = await db.rpc("reel_channel_discovery_status_v1");
    // A failed scan-status query is unknown, never zero scanned channels.
    if (scans.error || !Array.isArray(scans.data)) throw Error("scan status");
    const now=Date.now();
    return NextResponse.json({success:true,asOf:new Date(now).toISOString(),
      ...buildChannelCoverage(roster,reviews,scans.data as CoverageScan[],now)},
      {headers:{"Cache-Control":"no-store"}});
  } catch {
    return NextResponse.json({success:false,error:"Channel coverage unavailable. No reviews changed."},{status:503});
  }
}
