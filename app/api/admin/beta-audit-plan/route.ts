import { NextResponse } from "next/server";
import { getHomeCharts } from "@/lib/data/critics-home";
import { adminSupabase } from "@/lib/supabase-admin";
import { betaAuditFilms, betaAuditPlan } from "@/lib/reviews/beta-audit-plan";

export const dynamic = "force-dynamic";

// Admin middleware protects this route. Read-only and no provider/model requests.
export async function GET() {
  try {
    const charts = await getHomeCharts();
    const films = betaAuditFilms(charts);
    const rows = [];
    if (films.length) {
      const pageSize = 500;
      for (let offset = 0; ;) {
        const { data, error, count } = await adminSupabase()
          .from("reviews")
          .select(
            "id,movie_id,creator_id,youtube_video_id,posted_at,recommend,quality_status,is_manual_override,snippet,creators(name)",
            { count: "exact" },
          )
          .in(
            "movie_id",
            films.map((f) => f.id),
          )
          .in("quality_status", ["legacy", "verified"])
          .not("recommend", "is", null)
          .order("id")
          .range(offset, offset + pageSize - 1);
        if (error || !data) throw Error("Could not read review history");
        rows.push(...data);
        offset += data.length;
        if (!data.length || offset >= (count ?? Infinity)) break;
      }
    }
    const plan = betaAuditPlan(films, rows);
    return NextResponse.json(
      {
        success: true,
        films: plan.films,
        selected: plan.selected.map((r) => ({
          id: r.id,
          movieId: r.movie_id,
          critic:
            (Array.isArray(r.creators) ? r.creators[0] : r.creators)?.name ??
            "Unknown critic",
          recommend: r.recommend,
        })),
        readOnly: true,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { success: false, error: "Could not prepare the beta audit plan." },
      { status: 500 },
    );
  }
}
