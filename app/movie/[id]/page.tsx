import { Art, details, Posters } from "@/components/movie/explore";
import { visitorRegion } from "@/lib/data/home-discovery";
import { REGIONS } from "@/lib/data/availability-rules";
import {
  displayMovieTitle,
  displayQuote,
  PUBLIC_QUALITY_STATUSES,
} from "@/lib/data/review-integrity";
import { verdictKicker, videoId } from "@/lib/data/home-rules";
import { getScoreTier } from "@/lib/utils/score-tier";
import { MIN_REVIEWS_FOR_VERDICT as minimum } from "@/lib/utils/consensus-config";
import { supabase } from "@/lib/supabase";
import { AvatarPlain } from "@/components/ui/avatar-plain";
import "../../home.css";
import { CountryPicker } from "@/components/movie/country-picker";
import { MovieStill } from "@/components/movie/movie-still";
import { Play } from "lucide-react";

type Person = {
  id: number;
  name: string;
  character?: string;
  profile_path?: string;
  job?: string;
  department?: string;
};
const money = (n: number) =>
  n > 0
    ? "$" +
      n.toLocaleString("en-US", {
        notation: "compact",
        maximumFractionDigits: 1,
      })
    : "Unavailable";
export default async function Movie({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ region?: string; filter?: string; all?: string }>;
}) {
  const { id } = await params,
    q = await searchParams,
    region = await visitorRegion(q.region);
  const [m, reviews] = await Promise.all([
    details("movie", id),
    supabase
      .from("reviews")
      .select(
        "id,recommend,snippet,posted_at,youtube_video_id,quality_status,creators(name,handle,avatar_url)",
      )
      .in("quality_status", PUBLIC_QUALITY_STATUSES)
      .eq("movie_id", Number(id))
      .order("posted_at", { ascending: false }),
  ]);
  const rows = (reviews.data ?? []).map((r) => ({
    ...r,
    critic: Array.isArray(r.creators) ? r.creators[0] : r.creators,
    quote: displayQuote(r.snippet, r.recommend, 180),
  }));
  type Review = (typeof rows)[number];
  const yes = rows.filter((r) => r.recommend === true),
    no = rows.filter((r) => r.recommend === false),
    count = yes.length + no.length;
  const pct = count >= minimum ? Math.round((100 * yes.length) / count) : null;
  const choices: Record<string, Review[]> = {
    All: rows,
    Recommends: yes,
    "Skip it": no,
  };
  const filter =
    q.filter && Object.hasOwn(choices, q.filter) ? q.filter : "All";
  const crew: Person[] = m.credits?.crew ?? [],
    cast: Person[] = m.credits?.cast ?? [];
  const link = (p: Person, role: string) =>
    "/person/" + p.id + "?region=" + region + "&role=" + role;
  const names = (people: Person[], role: string) =>
    [...new Map(people.map((p) => [p.id, p])).values()].map((p, i) => (
      <span key={p.id}>
        {i ? ", " : ""}
        <a href={link(p, role)}>{p.name}</a>
      </span>
    ));
  const director = names(
      crew.filter((p) => p.job === "Director"),
      "Directing",
    ),
    writers = names(
      crew.filter((p) => p.department === "Writing"),
      "Writing",
    );
  const providers = m["watch/providers"]?.results?.[region];
  const trailer = m.videos?.results
    ?.filter(
      (v: any) =>
        v.site === "YouTube" && v.type === "Trailer" && videoId(v.key),
    )
    .sort((a: any, b: any) => Number(b.official) - Number(a.official))[0];
  function standout(list: Review[], pattern: RegExp, exclude?: string) {
    return list
      .filter(
        (r) =>
          r.quote &&
          r.critic?.handle &&
          r.critic.handle !== exclude &&
          videoId(r.youtube_video_id) &&
          pattern.test(r.quote),
      )
      .sort(
        (a, b) =>
          Number(b.quality_status === "verified") -
          Number(a.quality_status === "verified"),
      )[0];
  }
  const pro = standout(
    yes,
    /\b(?:favorite|favourite|loved|brilliant|masterpiece|best|excellent|great|strongest|fantastic|spectacular|outstanding)\b/i,
  );
  const con = standout(
    no,
    /\b(?:boring|tedious|worst|hated|awful|terrible|painful|disaster|a mess|dreadful|unwatchable|waste)\b/i,
    pro?.critic?.handle,
  );
  const hasClash =
    pct !== null && !!pro && !!con && pro.critic?.handle !== con.critic?.handle;
  const featuredIds = new Set(hasClash ? [pro.id, con.id] : []);
  const selected = choices[filter] ?? rows;
  const initialReviews = selected
    .filter((r) => !featuredIds.has(r.id))
    .slice(0, 6);
  const expanded = q.all === "1";
  const displayed = expanded ? selected : initialReviews;
  function take(r: Review) {
    const v = videoId(r.youtube_video_id),
      name = r.critic?.name || "Unknown channel";
    return (
      <article key={r.id} data-review-id={r.id} className="mx-take">
        <header>
          <AvatarPlain
            src={r.critic?.avatar_url}
            name={name}
            className="w-12 h-12"
          />
          <div>
            {r.critic?.handle ? (
              <a href={"/channel/" + encodeURIComponent(r.critic.handle)}>
                {name}
              </a>
            ) : (
              name
            )}
            <small>
              {r.posted_at &&
                new Date(r.posted_at).toLocaleDateString("en-IE", {
                  dateStyle: "medium",
                  timeZone: "UTC",
                })}
            </small>
          </div>
          <b
            className={
              r.recommend === null ? "" : r.recommend ? "recommend" : "pass"
            }
          >
            {r.recommend === null
              ? "Unscored"
              : r.recommend
                ? "Recommends"
                : "Skip it"}
          </b>
        </header>
        {r.quote && <blockquote>“{r.quote}”</blockquote>}
        {v && (
          <a
            className="mx-link"
            href={"https://www.youtube.com/watch?v=" + v}
            target="_blank"
            rel="noreferrer"
          >
            <Play size={14} fill="currentColor" />
            Watch the review
          </a>
        )}
      </article>
    );
  }
  function portrait(p: Person) {
    return (
      <a key={p.id} href={link(p, "Acting")}>
        <div>
          <Art path={p.profile_path} />
        </div>
        <strong>{p.name}</strong>
        <small>{p.character}</small>
      </a>
    );
  }
  return (
    <div className="mx-page">
      <div className="mx-wrap">
        <header className="mx-hero">
          <div className="mx-still">
            <MovieStill
              key={id}
              movieId={Number(id)}
              path={m.backdrop_path || m.poster_path}
            />
            {m.poster_path && m.backdrop_path && (
              <div className="mx-cover">
                <Art path={m.poster_path} />
              </div>
            )}
          </div>
          <div className="mx-copy">
            <small>
              {[
                m.release_date?.slice(0, 4),
                m.genres?.map((g: any) => g.name).join(" / "),
                m.runtime ? m.runtime + " min" : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
            {!reviews.error && count > 0 && (
              <div className="mx-kicker">{verdictKicker(pct ?? 0, count)}</div>
            )}
            <h1>{displayMovieTitle(m.title)}</h1>
            {!!director.length && <p>Directed by {director}</p>}
            <a href="#reviews" className="mx-score">
              <b className={pct === null ? "" : getScoreTier(pct)}>
                {reviews.error
                  ? "Unavailable"
                  : pct === null
                    ? "Score pending"
                    : pct + "%"}
              </b>
              <span>
                {pct !== null && <strong>Critics recommend</strong>}
                {!reviews.error && (
                  <small>
                    {count} scored reviews ·{" "}
                    {pct === null
                      ? minimum + " needed"
                      : yes.length + " for / " + no.length + " against"}
                  </small>
                )}
                {pct !== null && (
                  <span className="mx-split" aria-hidden="true">
                    <span style={{ width: (yes.length / count) * 100 + "%" }} />
                  </span>
                )}
              </span>
            </a>
            <nav>
              <a href="#reviews">Reviews ↓</a>
              <a href="#cast">Cast ↓</a>
              {trailer && (
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={"https://www.youtube.com/watch?v=" + trailer.key}
                >
                  ▶ Trailer
                </a>
              )}
            </nav>
          </div>
        </header>
        {hasClash && pro && con && (
          <section className="mx-clash" aria-labelledby="movie-clash-title">
            <div className="mx-clash-head">
              <span className="mx-fighter mx-fighter-left" aria-hidden="true">
                <img src="/brand/critic-clash.webp" alt="" />
              </span>
              <h2 id="movie-clash-title">
                Best take <em>v</em> worst take
              </h2>
              <span className="mx-fighter mx-fighter-right" aria-hidden="true">
                <img src="/brand/critic-clash.webp" alt="" />
              </span>
            </div>
            <div className="mx-pair">
              {take(pro)}
              {take(con)}
            </div>
          </section>
        )}
        <section className="mx-info">
          <div>
            <h2>
              About the <em>movie</em>
            </h2>
            {m.overview && <p>{m.overview}</p>}
            {!!writers.length && <div>Writing credits · {writers}</div>}
          </div>
          <div className="mx-finances">
            <div>
              <small>Production budget</small>
              <strong>{money(m.budget)}</strong>
            </div>
            <div>
              <small>Worldwide box office</small>
              <strong>{money(m.revenue)}</strong>
            </div>
          </div>
          <aside className="mx-watch" id="watch">
            <h2>
              Where to <em>watch</em>
            </h2>
            <CountryPicker key={region} region={region} />
            {["flatrate", "rent", "buy"].some((k) => providers?.[k]?.length) ? (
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
        </section>
        <div className="mx-body">
          <section id="reviews">
            <h2>
              Critic <em>reviews</em>
            </h2>
            {reviews.error ? (
              <p>Reviews are temporarily unavailable.</p>
            ) : rows.length ? (
              <>
                <nav className="mx-tabs">
                  {Object.entries(choices).map(([k, list]) => (
                    <a
                      key={k}
                      aria-current={filter === k ? "page" : undefined}
                      href={
                        "?region=" +
                        region +
                        "&filter=" +
                        encodeURIComponent(k) +
                        "#reviews"
                      }
                    >
                      {k} ({list.length})
                    </a>
                  ))}
                </nav>
                {choices[filter]?.length ? (
                  <>
                    {displayed.length ? (
                      <div className="mx-review-grid">
                        {displayed.map(take)}
                      </div>
                    ) : (
                      <p>
                        The matching reviews are featured in Best take v worst
                        take above.
                      </p>
                    )}
                    {selected.length > initialReviews.length && (
                      <a
                        className="mx-expand"
                        href={
                          "?region=" +
                          region +
                          "&filter=" +
                          encodeURIComponent(filter) +
                          "&all=" +
                          (q.all === "1" ? "0" : "1") +
                          "#reviews"
                        }
                      >
                        {q.all === "1"
                          ? "Show fewer"
                          : "Show all " + selected.length}
                      </a>
                    )}
                  </>
                ) : (
                  <p>No reviews in this filter.</p>
                )}
              </>
            ) : (
              <p>No critic reviews yet.</p>
            )}
          </section>
        </div>
        {!!cast.length && (
          <section id="cast">
            <h2>Cast</h2>
            <div className="mx-posters">{cast.slice(0, 6).map(portrait)}</div>
            {cast.length > 6 && (
              <details>
                <summary>Full cast ({cast.length})</summary>
                <div className="mx-posters">{cast.slice(6).map(portrait)}</div>
              </details>
            )}
          </section>
        )}
        {!!m.recommendations?.results?.length && (
          <section>
            <h2>
              More to <em>explore</em>
            </h2>
            <Posters
              films={m.recommendations.results}
              limit={6}
              region={region}
            />
          </section>
        )}
      </div>
    </div>
  );
}
