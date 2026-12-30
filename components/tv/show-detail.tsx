import { PUBLIC_REVIEW_COLUMNS } from "@/lib/data/public-review-columns";
import { notFound } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Art } from "@/components/movie/explore";
import { AvatarPlain } from "@/components/ui/avatar-plain";
import { getScoreTier } from "@/lib/utils/score-tier";
import {
  scopeKey,
  scopeLabel,
  scopedReviews,
  verifiedNeutral,
} from "@/lib/reviews/scope";
import { displayQuote } from "@/lib/data/review-integrity";
import { videoId } from "@/lib/data/home-rules";
import { MIN_REVIEWS_FOR_VERDICT } from "@/lib/utils/consensus-config";
import { CountryPicker } from "@/components/movie/country-picker";
import { visitorRegion } from "@/lib/data/home-discovery";
import { REGIONS } from "@/lib/data/availability-rules";
import { Play } from "lucide-react";
import "@/app/home.css";
import "./tv.css";

const integer = (v: string) => (/^[1-9]\d{0,8}$/.test(v) ? Number(v) : null);
async function tmdb(path: string) {
  if (!process.env.TMDB_API_KEY) return null;
  try {
    const response = await fetch(
      "https://api.themoviedb.org/3/" +
        path +
        "?api_key=" +
        encodeURIComponent(process.env.TMDB_API_KEY) +
        "&append_to_response=credits,watch/providers",
      { next: { revalidate: 21600 }, signal: AbortSignal.timeout(10000) },
    );
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
export async function ShowDetail({
  id,
  season,
  episode,
  region: requestedRegion,
}: {
  id: string;
  season?: string;
  episode?: string;
  region?: string;
}) {
  const showId = integer(id),
    s = season ? integer(season) : null,
    e = episode ? integer(episode) : null;
  if (!showId || (season && !s) || (episode && !e)) notFound();
  const key = scopeKey(s, e);
  if (!key) notFound();
  const base = "/show/" + id;
  const path = s ? base + "/season/" + s : base;
  const [info, item, { data: show }, response] = await Promise.all([
    tmdb("tv/" + id),
    s
      ? tmdb("tv/" + id + "/season/" + s + (e ? "/episode/" + e : ""))
      : Promise.resolve(null),
    supabase
      .from("shows")
      .select("id,title,poster_path,backdrop_path,first_air_date")
      .eq("id", showId)
      .maybeSingle(),
    supabase
      .from("reviews")
      .select(`${PUBLIC_REVIEW_COLUMNS},creators(name,handle,avatar_url)`)
      .eq("show_id", showId)
      .in("quality_status", ["legacy", "verified"])
      .order("posted_at", { ascending: false }),
  ]);
  if (!info && !show) notFound();
  const rows = response.data ?? [];
  if (
    s &&
    !item &&
    !rows.some(
      (r) =>
        scopeKey(r.season_number, r.episode_number) === key ||
        (r.season_number === s && !e),
    )
  )
    notFound();
  const region = await visitorRegion(requestedRegion);
  const providers = info?.["watch/providers"]?.results?.[region];
  const title = info?.name ?? show?.title;
  const result = scopedReviews(rows, key);
  const archive = rows.filter((r) => r.quality_status === "legacy").length;
  const image =
    item?.still_path ??
    info?.backdrop_path ??
    show?.backdrop_path ??
    info?.poster_path ??
    show?.poster_path;
  const sub = e
    ? (item?.name ?? "Episode " + e)
    : s
      ? (item?.name ?? "Season " + s)
      : null;
  const seasons = [
    ...new Set<number>(
      [
        ...(info?.seasons ?? []).map((season: any) => season.season_number),
        ...rows.map((r) => r.season_number),
      ].filter((n) => Number.isInteger(n) && n > 0),
    ),
  ].sort((a, b) => a - b);
  const episodes =
    s && !e
      ? [
          ...new Set<number>(
            [
              ...(item?.episodes ?? []).map((ep: any) => ep.episode_number),
              ...rows
                .filter((r) => r.season_number === s)
                .map((r) => r.episode_number),
            ].filter((n) => Number.isInteger(n) && n > 0),
          ),
        ].sort((a, b) => a - b)
      : [];
  return (
    <div className="mx-page">
      <div className="mx-wrap">
        <nav className="tv-crumb">
          <a href="/tv">TV</a>
          {s && <a href={base}>{title}</a>}
          {e && <a href={path}>Season {s}</a>}
        </nav>
        <header className="mx-hero">
          <div className="mx-still">
            <Art path={image} wide />
          </div>
          <div className="mx-copy">
            <small>
              {scopeLabel(s, e)} ·{" "}
              {info?.first_air_date?.slice(0, 4) ??
                show?.first_air_date?.slice(0, 4)}
            </small>
            <h1>
              {title}
              {sub && (
                <>
                  <br />
                  {sub}
                </>
              )}
            </h1>
            <a className="mx-score" href="#reviews">
              <b
                className={result.pct === null ? "" : getScoreTier(result.pct)}
              >
                {response.error
                  ? "Unavailable"
                  : result.pct === null
                    ? "Score pending"
                    : result.pct + "%"}
              </b>
              <span>
                {result.pct !== null && <strong>Critics recommend</strong>}
                {!response.error && (
                  <small>
                    {result.total} scored · {result.neutral} mixed
                    {result.pct === null
                      ? " · " +
                        MIN_REVIEWS_FOR_VERDICT +
                        " scored reviews needed"
                      : " · " + result.yes + " for / " + result.no + " against"}
                  </small>
                )}
                {result.pct !== null && (
                  <span className="mx-split">
                    <span
                      style={{ width: (100 * result.yes) / result.total + "%" }}
                    />
                  </span>
                )}
              </span>
            </a>
            <nav>
              <a href="#reviews">Reviews ↓</a>
              {!e && <a href="#scopes">{s ? "Episodes" : "Seasons"} ↓</a>}
            </nav>
          </div>
        </header>
        <section className="mx-info">
          <div>
            <h2>About the {e ? "episode" : s ? "season" : "show"}</h2>
            <p>{item?.overview ?? info?.overview ?? "Synopsis unavailable."}</p>
          </div>
          <div>
            <small>{s ? "Season" : "Seasons"}</small>
            <strong>{s ?? info?.number_of_seasons ?? "Unavailable"}</strong>
          </div>
          {!s && (
            <aside className="mx-watch">
              <h2>
                Where to <em>watch</em>
              </h2>
              <CountryPicker region={region} />
              {["flatrate", "rent", "buy"].some(
                (k) => providers?.[k]?.length,
              ) ? (
                ["flatrate", "rent", "buy"].map((k, i) =>
                  providers[k]?.length ? (
                    <p key={k}>
                      <strong>{["Subscription", "Rent", "Buy"][i]}</strong>
                      {providers[k].map((p: any) => p.provider_name).join(", ")}
                    </p>
                  ) : null,
                )
              ) : (
                <p>No viewing options listed for {REGIONS[region]}.</p>
              )}
              <small>
                Availability via{" "}
                {providers?.link ? (
                  <a href={providers.link}>JustWatch</a>
                ) : (
                  "JustWatch"
                )}{" "}
                / TMDB
              </small>
            </aside>
          )}
        </section>
        <section className="tv-section" id="reviews">
          <h2>
            Critic <em>reviews</em>
          </h2>
          <p className="tv-scope-note">
            Only confirmed {e ? "episode" : s ? "full-season" : "whole-series"}{" "}
            reviews count here. Mixed verdicts are shown but excluded from the
            percentage.
          </p>
          {response.error ? (
            <p>Reviews temporarily unavailable.</p>
          ) : result.visible.length ? (
            <div className="tv-review-list">
              {result.visible.map((r) => {
                const c = Array.isArray(r.creators)
                  ? r.creators[0]
                  : r.creators;
                const quote = displayQuote(r.snippet, r.recommend, 180),
                  video = videoId(r.youtube_video_id);
                return (
                  <article className="mx-take" key={r.id}>
                    <header>
                      <AvatarPlain
                        src={c?.avatar_url}
                        name={c?.name ?? "Unknown channel"}
                        className="w-12 h-12"
                      />
                      <div>
                        <strong>{c?.name ?? "Unknown channel"}</strong>
                      </div>
                      <b
                        className={
                          verifiedNeutral(r)
                            ? ""
                            : r.recommend
                              ? "recommend"
                              : "pass"
                        }
                      >
                        {verifiedNeutral(r)
                          ? "Mixed / neutral"
                          : r.recommend
                            ? "Recommends"
                            : "Skip it"}
                      </b>
                    </header>
                    {quote && <blockquote>“{quote}”</blockquote>}
                    {video && (
                      <a
                        className="mx-link"
                        href={"https://www.youtube.com/watch?v=" + video}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Play size={14} />
                        Watch the review
                      </a>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <p>
              No confirmed reviews at this scope yet.
              {archive > 0 && !s
                ? " " +
                  archive +
                  " older reviews are awaiting source verification."
                : ""}
            </p>
          )}
        </section>
        {!e && (
          <section className="tv-section" id="scopes">
            <h2>{s ? "Browse episodes" : "Browse seasons"}</h2>
            <div className="tv-scope-grid">
              {(s ? episodes : seasons).map((n) => {
                const group = scopedReviews(
                  rows,
                  scopeKey(s ?? n, s ? n : null)!,
                );
                const label = s
                  ? (item?.episodes ?? []).find(
                      (ep: any) => ep.episode_number === n,
                    )?.name
                  : (info?.seasons ?? []).find(
                      (season: any) => season.season_number === n,
                    )?.name;
                return (
                  <a
                    className="tv-scope-card"
                    key={n}
                    href={s ? path + "/episode/" + n : base + "/season/" + n}
                  >
                    <strong>{s ? "Episode " + n : "Season " + n}</strong>
                    {label && <small>{label}</small>}
                    <b
                      className={
                        group.pct === null ? "" : getScoreTier(group.pct)
                      }
                    >
                      {group.pct === null ? "Score pending" : group.pct + "%"}
                    </b>
                    <small>
                      {group.total} scored · {group.neutral} mixed
                    </small>
                  </a>
                );
              })}
            </div>
            {!(s ? episodes : seasons).length && (
              <p>No catalogue entries available yet.</p>
            )}
          </section>
        )}
        {!s && !!info?.credits?.cast?.length && (
          <section className="tv-section">
            <h2>Cast</h2>
            <div className="mx-posters">
              {info.credits.cast.slice(0, 12).map((p: any) => (
                <a key={p.id} href={"/person/" + p.id + "?role=Acting"}>
                  <div>
                    <Art path={p.profile_path} />
                  </div>
                  <strong>{p.name}</strong>
                  <small>{p.character}</small>
                </a>
              ))}
            </div>
          </section>
        )}
        {!s && !!info?.created_by?.length && (
          <section className="tv-section">
            <h2>Created by</h2>
            {info.created_by.map((p: any) => (
              <p key={p.id}>
                <a href={"/person/" + p.id}>{p.name}</a>
              </p>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
