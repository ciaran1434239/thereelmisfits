import Link from "next/link";
import { getHomeCharts } from "@/lib/data/critics-home";
import {
  criticallyPanned,
  rankFilmCharts,
  type Film,
} from "@/lib/data/home-rules";
import { scorePercentage } from "@/lib/data/critic-score";
import { tileClasses } from "@/lib/utils/score-tier";
import { ReviewArtwork } from "@/components/home/review-artwork";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Film charts",
  description:
    "The most reviewed, best reviewed and most divisive movies according to YouTube critics.",
};

function Chart({
  title,
  note,
  films,
  variant,
}: {
  title: string;
  note: string;
  films: Film[];
  variant: "popular" | "recent" | "clash";
}) {
  return (
    <section>
      <h2 className="font-display text-4xl mb-1">{title}</h2>
      <p className="text-sm text-black/65 mb-5">{note}</p>
      {!films.length ? (
        <p className="py-5 text-black/65">
          No qualifying films in this chart yet.
        </p>
      ) : (
        <ol className="space-y-4">
          {films.map((f, index) => {
            const recent = variant === "recent";
            const score = scorePercentage(
              recent ? f.recentYes : f.yes,
              recent ? f.recentCount : f.count,
            );
            const main =
              variant === "popular"
                ? String(f.month)
                : score === null
                  ? "Pending"
                  : score + "%";
            return (
              <li key={f.id}>
                <Link
                  href={`/movie/${f.id}`}
                  className="group flex items-center gap-3 sm:gap-4"
                >
                  <span className="shrink-0 w-7 text-center text-2xl font-display text-[#c8201f]">
                    {index + 1}
                  </span>
                  <div className="relative shrink-0 w-24 sm:w-28 aspect-video bg-[#292929] rounded-sm overflow-hidden">
                    <ReviewArtwork
                      src={
                        f.backdrop
                          ? "https://image.tmdb.org/t/p/w300" + f.backdrop
                          : null
                      }
                      title={f.title}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold leading-tight group-hover:text-[#c8201f]">
                      {f.title}
                    </h3>
                    <p className="mt-1 text-xs text-black/65">
                      {variant === "popular"
                        ? "Scored reviews in 30 days"
                        : (recent ? f.recentCount : f.count) +
                          " scored reviews"}
                    </p>
                  </div>
                  <span
                    className={
                      "shrink-0 font-black tabular-nums text-sm px-2 py-1 rounded-sm " +
                      (variant === "popular" || score === null
                        ? "bg-[#191919] text-white"
                        : tileClasses(score))
                    }
                  >
                    {main}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default async function RankedPage() {
  const { films, clash } = await getHomeCharts();
  const { popular, best } = rankFilmCharts(films);
  const panned = criticallyPanned(films, new Set(), 10);
  return (
    <div className="bg-[#F8F5EE] text-[#191919] min-h-[65vh]">
      <div className="mx-auto max-w-[1500px] px-4 sm:px-8 py-12">
        <header className="flex items-center justify-between gap-6 mb-10">
          <div>
            <h1 className="font-display text-5xl sm:text-7xl">
              Film <span className="text-[#c8201f]">charts</span>
            </h1>
            <p className="mt-2 text-black/70 max-w-xl">
              What the critics are watching, loving and fighting over. All
              rankings use the latest eligible verdict per critic and film.
            </p>
          </div>
          <img
            src="/brand/chart-nerd.webp"
            alt=""
            className="hidden sm:block w-36 md:w-48"
          />
        </header>
        <div className="grid gap-x-16 gap-y-14 lg:grid-cols-2">
          <Chart
            title="Most reviewed"
            note="Last 30 days · scored reviews"
            films={popular.slice(0, 10)}
            variant="popular"
          />
          <Chart
            title="Best reviewed"
            note="Last 90 days · 70%+ recommend · at least 5 scored reviews"
            films={best.slice(0, 10)}
            variant="recent"
          />
          <Chart
            title="Clash of the Critics"
            note="All time · 40–60% recommend · at least 5 scored reviews"
            films={clash.slice(0, 10)}
            variant="clash"
          />
          <Chart
            title="Thumbs down"
            note="Last 90 days · below 40% recommend · at least 5 scored reviews"
            films={panned}
            variant="recent"
          />
        </div>
        <div className="flex flex-wrap gap-6 mt-12 text-[#c8201f] font-bold">
          <Link href="/reviews?type=movie&sort=score">
            All-time film scores →
          </Link>
          <Link href="/clash">More divided films →</Link>
          <Link href="/box-office">Box office →</Link>
          <Link href={{ pathname: "/about" }}>How we score →</Link>
        </div>
      </div>
    </div>
  );
}
