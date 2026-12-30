import { notFound } from "next/navigation";
import { getCatalogue } from "@/lib/data/critics-home";
import { displayMovieTitle } from "@/lib/data/review-integrity";
import { getScoreTier } from "@/lib/utils/score-tier";
import { MIN_REVIEWS_FOR_VERDICT as minimum } from "@/lib/utils/consensus-config";
import "./explore.css";

export async function details(kind: "movie" | "person", id: string) {
  if (!/^[1-9]\d{0,14}$/.test(id)) notFound();
  const key = process.env.TMDB_API_KEY;
  if (!key) throw Error("TMDB configuration missing");
  const extra =
    kind === "movie"
      ? "credits,videos,recommendations,watch/providers,images"
      : "movie_credits";
  const r = await fetch(
    "https://api.themoviedb.org/3/" +
      kind +
      "/" +
      id +
      "?append_to_response=" +
      extra +
      (kind === "movie" ? "&include_image_language=en,null" : "") +
      "&api_key=" +
      encodeURIComponent(key),
    { next: { revalidate: 21600 }, signal: AbortSignal.timeout(10000) },
  );
  if (r.status === 404) notFound();
  if (!r.ok) throw Error("Film information temporarily unavailable");
  return r.json();
}
export function Art({ path, wide = false }: { path?: string; wide?: boolean }) {
  return path?.startsWith("/") ? (
    <img
      alt=""
      loading={wide ? "eager" : "lazy"}
      src={"https://image.tmdb.org/t/p/" + (wide ? "w1280" : "w500") + path}
    />
  ) : (
    <span className="mx-placeholder">
      The Reel
      <br />
      Misfits
    </span>
  );
}
export type Credit = {
  id: number;
  title: string;
  poster_path?: string;
  release_date?: string;
  character?: string;
  job?: string;
  department?: string;
};
export async function Posters({
  films,
  limit,
  region,
}: {
  films: Credit[];
  limit?: number;
  region: string;
}) {
  const catalogue = await getCatalogue().catch(() => null);
  const scores = new Map(catalogue?.films.map((f) => [f.id, f]));
  const scored = (film: Credit) => (scores.get(film.id)?.count ?? 0) >= minimum;
  const visible = limit
    ? [...films]
        .sort((a, b) => Number(scored(b)) - Number(scored(a)))
        .slice(0, limit)
    : films;
  return (
    <div className="mx-posters">
      {visible.map((f) => {
        const score = scores.get(f.id);
        return (
          <a key={f.id} href={"/movie/" + f.id + "?region=" + region}>
            <div>
              <Art path={f.poster_path} />
              {score && score.count >= minimum && (
                <b className={getScoreTier(score.pct)}>{score.pct}%</b>
              )}
            </div>
            <strong>{displayMovieTitle(f.title)}</strong>
            <small>
              {[f.release_date?.slice(0, 4), f.character || f.job]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </a>
        );
      })}
    </div>
  );
}
