import { supabase } from "@/lib/supabase";
import { Art } from "@/components/movie/explore";
import { scopedReviews } from "@/lib/reviews/scope";
import { getScoreTier } from "@/lib/utils/score-tier";
import "../home.css";
import "@/components/tv/tv.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "TV reviews · The Reel Misfits" };
const size = 36;
export default async function TV({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; page?: string }>;
}) {
  const q = await searchParams;
  const search = (q.search ?? "").trim().slice(0, 100);
  const page = Math.max(1, Math.min(1000, Math.floor(Number(q.page) || 1)));
  let query = supabase
    .from("shows")
    .select(
      "id,title,poster_path,first_air_date,reviews(id,creator_id,recommend,posted_at,quality_status,season_number,episode_number,is_neutral)",
      { count: "exact" },
    )
    .order("first_air_date", { ascending: false, nullsFirst: false })
    .order("id")
    .range((page - 1) * size, page * size - 1);
  if (search)
    query = query.ilike("title", "%" + search.replace(/[%_]/g, "") + "%");
  const { data, error, count } = await query;
  const url = (n: number) =>
    "/tv?" + new URLSearchParams({ search, page: String(n) });
  return (
    <div className="mx-page">
      <div className="mx-wrap">
        <div className="tv-browse-intro">
          <h1>
            Small screen. <em>Big opinions.</em>
          </h1>
          <p>
            Browse TV shows, seasons and episodes. Each gets its own critic
            verdict. No mixing a premiere with an entire series.
          </p>
          <form className="tv-search">
            <input
              type="search"
              name="search"
              defaultValue={search}
              placeholder="Find a TV show"
              aria-label="Find a TV show"
            />
            <button>Search</button>
          </form>
        </div>
        {error ? (
          <p>TV catalogue temporarily unavailable.</p>
        ) : !data?.length ? (
          <p>No shows found.</p>
        ) : (
          <div className="tv-directory">
            {data.map((show) => {
              const result = scopedReviews(show.reviews ?? [], "series");
              return (
                <a
                  className="tv-poster"
                  key={show.id}
                  href={"/show/" + show.id}
                >
                  <div className="tv-poster-art">
                    <Art path={show.poster_path} />
                    {result.pct !== null && (
                      <b className={getScoreTier(result.pct)}>{result.pct}%</b>
                    )}
                  </div>
                  <strong>{show.title}</strong>
                  <small>
                    {show.first_air_date?.slice(0, 4)}{" "}
                    {show.first_air_date ? " · " : ""}
                    {result.pct === null
                      ? "Series score pending"
                      : result.total + " scored reviews"}
                  </small>
                </a>
              );
            })}
          </div>
        )}
        {!error && (
          <nav className="tv-pager">
            {page > 1 && <a href={url(page - 1)}>Previous</a>}
            <small>
              Page {page} of {Math.max(1, Math.ceil((count ?? 0) / size))}
            </small>
            {page * size < (count ?? 0) && <a href={url(page + 1)}>Next</a>}
          </nav>
        )}
      </div>
    </div>
  );
}
