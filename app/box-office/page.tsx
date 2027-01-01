import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { getCatalogue } from "@/lib/data/film-catalogue";
import { scorePercentage } from "@/lib/data/critic-score";
import { boxOfficeFreshness } from "@/lib/data/box-office-freshness";
import {
  BoxOfficeBoard,
  type BOREntry,
} from "@/components/boxoffice/box-office-board";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Box office",
  description:
    "Stored weekend box office figures alongside all-time critic scores.",
};

async function boxOffice() {
  const today = new Date().toISOString().slice(0, 10);
  const { data: latest, error } = await supabase
    .from("box_office")
    .select("week_of")
    .lte("week_of", today)
    .order("week_of", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const week = latest?.week_of;
  const freshness = boxOfficeFreshness(week);
  if (!week || freshness === "unavailable") return null;
  const { data, error: rowsError } = await supabase
    .from("box_office")
    .select(
      "rank,title,movie_id,weekend_gross,total_gross,weeks_in_release,change_pct,studio,is_new,region",
    )
    .eq("week_of", week)
    .in("region", ["domestic", "global"])
    .order("rank");
  if (rowsError) throw rowsError;
  if (!data?.length) return null;
  const movieIds = [
    ...new Set(data.flatMap((r) => (r.movie_id ? [r.movie_id] : []))),
  ];
  const [catalogue, { data: movies }] = await Promise.all([
    getCatalogue().catch(() => null),
    movieIds.length
      ? supabase.from("movies").select("id,poster_path").in("id", movieIds)
      : Promise.resolve({ data: [] }),
  ]);
  const scores = new Map(catalogue?.films.map((f) => [f.id, f]));
  const posters = new Map((movies ?? []).map((m) => [m.id, m.poster_path]));
  const enrich = (region: string): BOREntry[] =>
    data
      .filter((r) => r.region === region)
      .map((r) => {
        const score = r.movie_id ? scores.get(r.movie_id) : undefined;
        return {
          ...r,
          poster_path: r.movie_id ? (posters.get(r.movie_id) ?? null) : null,
          score: score ? scorePercentage(score.yes, score.count) : null,
        };
      });
  return {
    week,
    freshness,
    domestic: enrich("domestic"),
    worldwide: enrich("global"),
    scoresUnavailable: !catalogue,
  };
}

export default async function BoxOfficePage() {
  const report = await boxOffice().catch(() => null);
  return (
    <div className="min-h-[65vh] bg-[#F8F5EE] text-[#191919]">
      <div className="mx-auto max-w-4xl px-4 sm:px-8 py-12">
        <h1 className="font-display text-6xl">
          Box <span className="text-[#c8201f]">office</span>
        </h1>
        <p className="mt-2 mb-7 text-black/70">
          Stored weekend grosses in US dollars. The figures have not been independently verified. Critic percentages, where available,
          are all-time Reel Misfits scores — not audience ratings.
        </p>
        {!report ? (
          <section className="py-8">
            <h2 className="text-xl font-bold mb-2">
              Box office figures are unavailable
            </h2>
            <p>No usable report could be loaded. Check back later.</p>
          </section>
        ) : (
          <>
            {report.freshness === "archive" && (
              <div
                role="status"
                className="mb-6 border-l-4 border-[#c8201f] pl-4 py-2"
              >
                <h2 className="text-lg font-bold">
                  Archive — not current box office
                </h2>
                <p className="text-sm">
                  The latest stored report is more than two weeks old. There is
                  no current report available.
                </p>
              </div>
            )}
            {report.scoresUnavailable && (
              <p className="mb-4 text-sm">
                Critic scores are temporarily unavailable.
              </p>
            )}
            <div className="bg-[#191919] text-white p-4 sm:p-8 rounded-sm">
              <BoxOfficeBoard
                domestic={report.domestic}
                international={report.worldwide}
                weekOf={report.week}
              />
            </div>
          </>
        )}
        <Link
          href="/ranked"
          className="inline-block mt-8 text-[#c8201f] font-bold"
        >
          Back to film charts →
        </Link>
      </div>
    </div>
  );
}
