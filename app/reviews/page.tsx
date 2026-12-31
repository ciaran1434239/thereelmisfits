import Link from "next/link";
import { getCatalogue } from "@/lib/data/film-catalogue";
import {
  PUBLIC_QUALITY_STATUSES,
  displayMovieTitle,
} from "@/lib/data/review-integrity";
import { supabase } from "@/lib/supabase";
import {
  directoryQuery,
  directoryPage,
  movieDirectoryScore,
  tvDirectoryScore,
  type DirectoryEntry,
} from "@/lib/data/review-directory";
import { tileClasses } from "@/lib/utils/score-tier";
import { ReviewArtwork } from "@/components/home/review-artwork";
import "../home.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Browse reviews",
  description: "Browse films and television reviewed by YouTube critics.",
};

const batch = 500;
async function movies(): Promise<DirectoryEntry[]> {
  const { films } = await getCatalogue();
  const scores = new Map(films.map((f) => [f.id, f]));
  const rows: DirectoryEntry[] = [];
  for (let offset = 0; ;) {
    const { data, error, count } = await supabase
      .from("movies")
      .select("id,title,poster_path,release_date,reviews!inner(id,posted_at)", {
        count: "exact",
      })
      .in("reviews.quality_status", PUBLIC_QUALITY_STATUSES)
      .order("id")
      .range(offset, offset + batch - 1);
    if (error) throw error;
    for (const m of data) {
      const film = scores.get(m.id);
      rows.push({
        id: m.id,
        type: "movie",
        title: displayMovieTitle(m.title),
        poster_path: m.poster_path,
        date: m.release_date,
        latest:
          film?.latest ??
          Math.max(0, ...m.reviews.map((r) => Date.parse(r.posted_at) || 0)),
        ...movieDirectoryScore(film),
      });
    }
    offset += data.length;
    if (!data.length || offset >= (count ?? Infinity)) break;
  }
  return rows;
}
async function shows(): Promise<DirectoryEntry[]> {
  const rows: DirectoryEntry[] = [];
  for (let offset = 0; ;) {
    const { data, error, count } = await supabase
      .from("shows")
      .select(
        "id,title,poster_path,first_air_date,reviews!inner(id,creator_id,recommend,posted_at,quality_status,season_number,episode_number,is_neutral)",
        { count: "exact" },
      )
      .in("reviews.quality_status", PUBLIC_QUALITY_STATUSES)
      .order("id")
      .range(offset, offset + batch - 1);
    if (error) throw error;
    for (const s of data) {
      rows.push({
        id: s.id,
        type: "tv",
        title: s.title,
        poster_path: s.poster_path,
        date: s.first_air_date,
        latest: Math.max(
          0,
          ...s.reviews.map((r) => Date.parse(r.posted_at) || 0),
        ),
        ...tvDirectoryScore(s.reviews),
      });
    }
    offset += data.length;
    if (!data.length || offset >= (count ?? Infinity)) break;
  }
  return rows;
}

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = directoryQuery(await searchParams);
  const responses = await Promise.allSettled([
    q.type === "tv" ? Promise.resolve([]) : movies(),
    q.type === "movie" ? Promise.resolve([]) : shows(),
  ]);
  const partial = responses.some((r) => r.status === "rejected");
  const all = responses.flatMap((r) =>
    r.status === "fulfilled" ? r.value : [],
  );
  const { entries, total, page, pages } = directoryPage(all, q);
  const href = (n: number) => ({ pathname: "/reviews", query: { type: q.type, search: q.search, sort: q.sort, page: String(n) } });
  return (
    <div className="bg-[#F8F5EE] py-12 min-h-[65vh] text-[#191919]">
      <div className="mx-auto max-w-[1704px] px-4 sm:px-8">
        <h1 className="text-4xl sm:text-5xl font-black tracking-tight mb-3">
          Browse <span className="text-[#c8201f]">reviews</span>
        </h1>
        <p className="mb-6 text-black/70">
          Find a film or series reviewed by the critics. Scores need at least
          five distinct critics.
        </p>
        <form action="/reviews" className="flex flex-wrap gap-3 items-end mb-7">
          <label className="flex flex-col gap-1 font-bold flex-1 min-w-[180px]">
            Title
            <input
              name="search"
              defaultValue={q.search}
              maxLength={100}
              type="search"
              placeholder="Find a title"
              className="bg-white border border-black/25 rounded px-3 py-2 font-normal"
            />
          </label>
          <label className="flex flex-col gap-1 font-bold">
            Format
            <select
              name="type"
              defaultValue={q.type}
              className="bg-white border border-black/25 rounded px-3 py-2 font-normal"
            >
              <option value="all">All titles</option>
              <option value="movie">Movies</option>
              <option value="tv">TV series</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 font-bold">
            Sort
            <select
              name="sort"
              defaultValue={q.sort}
              className="bg-white border border-black/25 rounded px-3 py-2 font-normal"
            >
              <option value="recent">Most recent</option>
              <option value="score">Top scoring</option>
              <option value="count">Most reviewed</option>
              <option value="alpha">A–Z</option>
            </select>
          </label>
          <button className="bg-[#c8201f] text-white rounded font-bold px-5 py-2.5">
            Show results
          </button>
        </form>
        {q.oldGenre && (
          <p role="status" className="mb-4">
            Genre filtering is temporarily unavailable while catalogue
            classifications are being improved.
          </p>
        )}
        {partial && (
          <p role="status" className="mb-4">
            Part of the review catalogue is temporarily unavailable. Showing
            what we could retrieve.
          </p>
        )}
        {total ? (
          <p className="mb-5 text-sm font-bold">
            {total} {total === 1 ? "title" : "titles"} · Page {page} of {pages}
          </p>
        ) : (
          <p>
            {partial
              ? "No titles could be loaded. Please try again later."
              : "No titles match your search."}
          </p>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-5 gap-y-8">
          {entries.map((e) => (
            <Link
              key={e.type + e.id}
              href={e.type === "movie" ? `/movie/${e.id}` : `/show/${e.id}`}
              className="group min-w-0"
            >
              <div className="relative aspect-[2/3] bg-[#262626] overflow-hidden rounded-sm">
                <ReviewArtwork
                  src={
                    e.poster_path
                      ? "https://image.tmdb.org/t/p/w342" + e.poster_path
                      : null
                  }
                  title={e.title}
                />
              </div>
              <h2 className="mt-2 font-bold leading-tight group-hover:text-[#c8201f]">
                {e.title}
              </h2>
              <p className="mt-1 text-sm text-black/65">
                {e.type === "movie" ? "Movie" : "TV series"}
                {e.date ? " · " + e.date.slice(0, 4) : ""}
              </p>
              <p className="mt-1 text-sm">
                {e.pct === null ? (
                  <strong>
                    {e.type === "tv" ? "Series score pending" : "Score pending"}
                  </strong>
                ) : (
                  <strong className={"inline-block px-1.5 py-0.5 rounded-sm " + tileClasses(e.pct)}>
                    {e.pct}% recommend
                  </strong>
                )}{" "}
                · {e.count} scored {e.count === 1 ? "review" : "reviews"}
              </p>
            </Link>
          ))}
        </div>
        {pages > 1 && (
          <nav
            aria-label="Review pages"
            className="flex items-center justify-between gap-4 mt-10 font-bold"
          >
            {page > 1 ? (
              <Link className="text-[#c8201f]" href={href(page - 1)}>
                ← Previous
              </Link>
            ) : (
              <span />
            )}
            <span>
              Page {page} of {pages}
            </span>
            {page < pages ? (
              <Link className="text-[#c8201f]" href={href(page + 1)}>
                Next →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
