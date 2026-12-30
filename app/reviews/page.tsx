import { getCatalogue } from "@/lib/data/film-catalogue";
import {
  distinctScored,
  tally,
  scorePercentage,
} from "@/lib/data/critic-score";
import {
  PUBLIC_QUALITY_STATUSES,
  displayMovieTitle,
} from "@/lib/data/review-integrity";
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { BrowseFilterBar } from "@/components/browse/browse-filter-bar";
import { TitleCard } from "@/components/domain/title-card";
import { supabase } from "@/lib/supabase";
import { isSuperhero } from "@/lib/data/home-discovery";

export const metadata: Metadata = {
  title: "The Reviews · The Reel Misfits",
  description:
    "Every film and TV show on The Reel Misfits, with the YouTube reviewer consensus for each.",
};

type SortKey = "score" | "recent" | "alpha" | "count";
type TypeKey = "all" | "movie" | "tv";
const isSortKey = (s: string | undefined): s is SortKey =>
  !!s && ["score", "recent", "alpha", "count"].includes(s);
const isTypeKey = (s: string | undefined): s is TypeKey =>
  !!s && ["all", "movie", "tv"].includes(s);

const DEFAULT_PALETTE: [string, string, string] = [
  "#1a1a2e",
  "#16213e",
  "#0f3460",
];

interface PageProps {
  searchParams: Promise<{
    genre?: string;
    sort?: string;
    type?: string;
    search?: string;
    keyword?: string;
  }>;
}

async function getTMDBDetails(movieId: number, keywords = false) {
  const apiKey = process.env.TMDB_API_KEY;
  const data = await fetch(
    `https://api.themoviedb.org/3/movie/${movieId}?api_key=${apiKey}${keywords ? "&append_to_response=keywords" : ""}`,
    { next: { revalidate: 86400 } },
  ).then((r) => (r.ok ? r.json() : null));
  return data;
}

export default async function ReviewsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const genreFilter = params.genre ?? "all";
  const superheroFilter = params.keyword === "superhero";
  const sortKey: SortKey = isSortKey(params.sort) ? params.sort : "recent";
  const typeFilter: TypeKey = isTypeKey(params.type) ? params.type : "all";
  const searchQuery = params.search?.trim().toLowerCase() ?? "";

  const [{ data: movies }, { data: shows }, catalogue] = await Promise.all([
    supabase
      .from("movies")
      .select("id, title, backdrop_path, reviews(recommend, score, posted_at)")
      .in("reviews.quality_status", PUBLIC_QUALITY_STATUSES)
      .order("title"),
    supabase
      .from("shows")
      .select(
        "id, title, backdrop_path, reviews(id, creator_id, season_number, recommend, score, posted_at, quality_status)",
      )
      .in("reviews.quality_status", PUBLIC_QUALITY_STATUSES)
      .order("title"),
    getCatalogue(),
  ]);

  const filmScores = new Map(catalogue.films.map((f) => [f.id, f]));
  const moviesWithReviews = (movies || []).filter(
    (m) => Array.isArray(m.reviews) && m.reviews.length > 0,
  );
  const showsWithReviews = (shows || []).filter(
    (s) => Array.isArray(s.reviews) && s.reviews.length > 0,
  );

  const enriched = await Promise.all([
    ...moviesWithReviews.map(async (movie) => {
      const tmdb = await getTMDBDetails(movie.id, superheroFilter);

      const reviews = movie.reviews as {
        recommend: boolean | null;
        score: number;
        posted_at: string;
      }[];

      const film = filmScores.get(movie.id);
      const recCount = film?.yes ?? 0;
      const passCount = (film?.count ?? 0) - recCount;
      const recPct = scorePercentage(recCount, film?.count ?? 0);
      const latestDate = reviews.reduce(
        (latest, r) => (r.posted_at > latest ? r.posted_at : latest),
        reviews[0]?.posted_at ?? "",
      );

      const genres: string[] =
        tmdb?.genres?.map((g: { name: string }) => g.name) ?? [];
      const year = tmdb?.release_date
        ? parseInt(tmdb.release_date.substring(0, 4))
        : 0;
      const posterUrl = tmdb?.poster_path
        ? `https://image.tmdb.org/t/p/w500${tmdb.poster_path}`
        : null;

      return {
        title: {
          id: String(movie.id),
          title: displayMovieTitle(movie.title || "Unknown"),
          year,
          director: "",
          genre: genres,
          poster: DEFAULT_PALETTE,
          posterUrl: posterUrl ?? undefined,
          type: "movie" as const,
          runtime: tmdb?.runtime ? `${tmdb.runtime}m` : undefined,
          synopsis: tmdb?.overview ?? "",
          slug: "",
          featured: false,
        },
        consensus: {
          score: null,
          recPct,
          recCount,
          passCount,
          total: recCount + passCount,
        },
        latestDate,
        genres,
        superhero: isSuperhero(
          (tmdb?.keywords?.keywords ?? []).map((k: { name: string }) => k.name),
        ),
      };
    }),
    ...showsWithReviews.map(async (show) => {
      const apiKey = process.env.TMDB_API_KEY;
      const tmdb = await fetch(
        `https://api.themoviedb.org/3/tv/${show.id}?api_key=${apiKey}`,
        { next: { revalidate: 86400 } },
      ).then((r) => (r.ok ? r.json() : null));

      const reviews = show.reviews as {
        id: string;
        creator_id: string;
        season_number: number | null;
        recommend: boolean | null;
        score: number;
        posted_at: string;
        quality_status: string;
      }[];
      // Series scores require verified series-level reviews. Never pool seasons.
      const votes = distinctScored(
        reviews.filter(
          (r) => r.quality_status === "verified" && r.season_number === null,
        ),
        (r) => ({ target: String(show.id), creator: r.creator_id }),
      );
      const { yes: recCount, no: passCount, pct: recPct } = tally(votes);
      const latestDate = reviews.reduce(
        (latest, r) => (r.posted_at > latest ? r.posted_at : latest),
        reviews[0]?.posted_at ?? "",
      );

      const genres: string[] =
        tmdb?.genres?.map((g: { name: string }) => g.name) ?? [];
      const year = tmdb?.first_air_date
        ? parseInt(tmdb.first_air_date.substring(0, 4))
        : 0;
      const posterUrl = tmdb?.poster_path
        ? `https://image.tmdb.org/t/p/w500${tmdb.poster_path}`
        : null;

      return {
        title: {
          id: String(show.id),
          title: show.title || "Unknown",
          year,
          director: "",
          genre: genres,
          poster: DEFAULT_PALETTE,
          posterUrl: posterUrl ?? undefined,
          type: "tv" as const,
          synopsis: tmdb?.overview ?? "",
          slug: "",
          featured: false,
        },
        consensus: {
          score: null,
          recPct,
          recCount,
          passCount,
          total: recCount + passCount,
        },
        latestDate,
        genres,
        superhero: false,
      };
    }),
  ]);

  const allGenres = Array.from(
    new Set(enriched.flatMap((e) => e.genres)),
  ).sort();

  const filtered = enriched.filter((e) => {
    if (typeFilter !== "all" && e.title.type !== typeFilter) return false;
    if (superheroFilter && !e.superhero) return false;
    if (genreFilter !== "all" && !e.genres.includes(genreFilter)) return false;
    if (searchQuery && !e.title.title.toLowerCase().includes(searchQuery))
      return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (sortKey === "alpha") return a.title.title.localeCompare(b.title.title);
    if (sortKey === "recent") return b.latestDate.localeCompare(a.latestDate);
    if (sortKey === "count") return b.consensus.total - a.consensus.total;
    // 'score' — sort by recommend % then review count as tiebreak
    const aPct = a.consensus.recPct ?? -1;
    const bPct = b.consensus.recPct ?? -1;
    if (aPct !== bPct) return bPct - aPct;
    return b.consensus.total - a.consensus.total;
  });

  return (
    <div className="min-h-screen flex flex-col">
      <div className="max-w-[1140px] w-full mx-auto px-4 sm:px-6 pt-4 flex-1 flex flex-col">
        <header className="pt-8 mb-8">
          <div className="flex items-center gap-3 mb-3">
            <div className="h-2 w-2 rounded-full bg-white/20 animate-pulse" />
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#777777]">
              The Critics Database
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#333333] pb-4">
            <h1 className="text-4xl sm:text-6xl font-[950] uppercase tracking-[-0.02em] text-white leading-none">
              {searchQuery ? (
                <>
                  <span className="text-[#E21D1D]">"{params.search}"</span>
                </>
              ) : superheroFilter ? (
                <>
                  SUPERHERO <span className="text-[#E21D1D]">FILMS</span>
                </>
              ) : (
                <>
                  THE <span className="text-[#E21D1D]">REVIEWS</span>
                </>
              )}
            </h1>
            <div className="flex flex-col items-start sm:items-end">
              <p className="text-[11px] font-bold text-[#999999] uppercase tracking-widest">
                {searchQuery
                  ? "Search results"
                  : "The best reviews from across YouTube"}
              </p>
              <p className="text-[10px] font-black text-[#E21D1D] uppercase tracking-widest mt-1">
                {filtered.length} {searchQuery ? "results" : "Titles Analyzed"}
              </p>
            </div>
          </div>
        </header>

        <div className="mb-8 border-b border-[#333333] pb-8">
          <BrowseFilterBar
            genres={allGenres}
            activeType={typeFilter}
            activeGenre={genreFilter}
            activeSort={sortKey}
          />
        </div>

        {filtered.length === 0 ? (
          <div className="py-20 flex flex-col items-center justify-center">
            <p className="text-sm font-bold text-[#777777] uppercase tracking-widest">
              {moviesWithReviews.length === 0 && showsWithReviews.length === 0
                ? "No reviews yet — run /api/sync to populate"
                : "No titles match those filters"}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-6 gap-y-10 pb-20">
            {filtered.map(({ title, consensus }) => (
              <TitleCard
                key={`${title.type}-${title.id}`}
                title={{
                  ...(title as any),
                  href:
                    title.type === "tv"
                      ? `/show/${title.id}`
                      : `/movie/${title.id}`,
                }}
                consensus={consensus}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
