import { supabase } from "@/lib/supabase";
import {
  PUBLIC_QUALITY_STATUSES,
  displayMovieTitle,
} from "@/lib/data/review-integrity";
import { mergeSearch, searchQuery, type SearchResult } from "./ranking";
type LocalRow = {
  id: number;
  title: string;
  poster_path: string | null;
  reviews: { id: string }[];
  release_date?: string;
  first_air_date?: string;
};
async function localMatches(
  type: "movie" | "tv",
  q: string,
): Promise<{ rows: SearchResult[]; unavailable: boolean }> {
  const term = q.replace(/\s+(?:19|20)\d{2}$/, "");
  const literal = term
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((token) => token.replace(/[\\%_]/g, (c) => "\\" + c))
    .join("%");
  if (!literal) return { rows: [], unavailable: false };
  const table = type === "movie" ? "movies" : "shows";
  try {
    const { data, error } = await supabase
      .from(table)
      .select(
        type === "movie"
          ? "id,title,poster_path,release_date,reviews(id)"
          : "id,title,poster_path,first_air_date,reviews(id)",
      )
      .ilike("title", `%${literal}%`)
      .in("reviews.quality_status", PUBLIC_QUALITY_STATUSES)
      .limit(40);
    if (error) return { rows: [], unavailable: true };
    return {
      unavailable: false,
      rows: ((data ?? []) as unknown as LocalRow[]).map((r) => ({
        id: r.id,
        title: displayMovieTitle(r.title),
        type,
        poster_path: r.poster_path ?? null,
        year: (r.release_date ?? r.first_air_date)?.slice(0, 4) ?? null,
        hasReviews: (r.reviews ?? []).length > 0,
      })),
    };
  } catch {
    return { rows: [], unavailable: true };
  }
}
async function tmdbMatches(q: string): Promise<SearchResult[] | null> {
  const key = process.env.TMDB_API_KEY;
  if (!key) return null;
  try {
    const url = new URL("https://api.themoviedb.org/3/search/multi");
    url.search = new URLSearchParams({
      api_key: key,
      query: q,
      include_adult: "false",
      language: "en-US",
    }).toString();
    const res = await fetch(url, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (Array.isArray(data.results) ? data.results : []).flatMap(
      (r: any) => {
        if (r.adult || !["movie", "tv"].includes(r.media_type)) return [];
        const movie = r.media_type === "movie";
        return [
          {
            id: r.id,
            title: movie ? r.title : r.name,
            type: r.media_type,
            poster_path: r.poster_path ?? null,
            year:
              (movie ? r.release_date : r.first_air_date)?.slice(0, 4) ?? null,
            hasReviews: false,
          },
        ];
      },
    );
  } catch {
    return null;
  }
}
export async function searchCatalogue(raw: string, limit = 30) {
  const q = searchQuery(raw);
  if (q.length < 2) return { results: [], partial: false };
  const [remote, movies, shows] = await Promise.all([
    tmdbMatches(q),
    localMatches("movie", q),
    localMatches("tv", q),
  ]);
  return {
    results: mergeSearch(
      remote ?? [],
      [...movies.rows, ...shows.rows],
      q,
      limit,
    ),
    partial: remote === null || movies.unavailable || shows.unavailable,
  };
}
