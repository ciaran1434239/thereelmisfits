import { Suspense } from "react";
import { getTvRecommendations } from "@/lib/data/tv-discovery";
import { weeklyCriticPicks } from "@/lib/data/critic-roster";
import { displayQuote, displayMovieTitle } from "@/lib/data/review-integrity";
import { REGIONS, type Region } from "@/lib/data/availability-rules";
import { Chart } from "@/components/home/film-chart-rail";
import Link from "next/link";
import { Avatar } from "@/components/home/avatar";
import { DiscoveryAnchor } from "@/components/home/discovery-anchor";
import { ReviewArtwork } from "@/components/home/review-artwork";
import { MeetCritics } from "@/components/home/meet-critics";
import { getHomeCharts, takes } from "@/lib/data/critics-home";
import {
  headline,
  videoId,
  criticallyPanned,
  type Film,
} from "@/lib/data/home-rules";
import {
  homeArtwork,
  selectHiddenGems,
  getAvailabilityShelves,
  visitorRegion,
  comingSoon,
  filmArtwork,
  type AvailabilityCardFilm,
} from "@/lib/data/home-discovery";
import {
  getVerdictsFeed,
  getPickQuotes,
  type VerdictItem,
} from "@/lib/data/verdicts-feed";
import { getScoreTier } from "@/lib/utils/score-tier";
import { CountryPicker } from "@/components/movie/country-picker";
import "./home.css";

export const dynamic = "force-dynamic";
// Match the responsive columns in home.css; cap widths at the desktop wrap.
const HERO_SIZES = "(max-width: 680px) calc(100vw - 30px), (max-width: 940px) calc(100vw - 42px), (max-width: 1150px) 57vw, (max-width: 1704px) 60vw, 1020px";
const REVIEW_SIZES = "(max-width: 360px) calc(100vw - 30px), (max-width: 680px) calc(50vw - 22px), (max-width: 940px) 30vw, (max-width: 1704px) 21vw, 350px";
const CLASH_SIZES = "(max-width: 680px) calc(100vw - 30px), (max-width: 1704px) 32vw, 540px";
const SHELF_SIZES = "(max-width: 680px) calc(50vw - 22px), (max-width: 940px) 48vw, (max-width: 1704px) 24vw, 410px";
const WEEKLY_SIZES = "(max-width: 700px) 45vw, (max-width: 1704px) 29vw, 460px";
const movies = "/reviews?type=movie&sort=recent";
function watch(video: string) {
  return "https://www.youtube.com/watch?v=" + video;
}
function Bar({ pct }: { pct: number }) {
  return (
    <div
      className="split-track"
      role="img"
      aria-label={pct + "% recommend, " + (100 - pct) + "% skip it"}
    >
      <div style={{ width: pct + "%" }} />
    </div>
  );
}
function Verdict({ yes }: { yes: boolean }) {
  return (
    <span className={"verdict-tag " + (yes ? "positive" : "negative")}>
      {yes ? "Recommends" : "Skips it"}
    </span>
  );
}
function Quote({ region, review: r }: { region: Region; review: VerdictItem }) {
  const video = videoId(r.youtubeVideoId);
  const snippet = displayQuote(r.snippet, r.recommend, 180);
  return (
    <a
      className="critic-quote"
      href={video ? watch(video) : "/movie/" + r.movieId + "?region=" + region}
      target={video ? "_blank" : undefined}
      rel="noopener noreferrer"
    >
      <div className="portrait">
        <Avatar name={r.creatorName} src={r.creatorAvatarUrl} size={90} />
      </div>
      <div className="quote-copy">
        <div className="quote-who">
          <strong>{r.creatorName}</strong>
          <Verdict yes={r.recommend} />
        </div>
        {snippet && (
          <blockquote>“{snippet.replace(/^[“"]|[”"]$/g, "")}”</blockquote>
        )}
        <span className="quote-watch">
          {video ? (
            <>
              <span className="play-icon" />
              Watch the review
            </>
          ) : (
            "See movie reviews"
          )}
        </span>
      </div>
    </a>
  );
}
async function Feature({ region, film: f }: { region: Region; film: Film }) {
  const [reviews, src] = await Promise.all([
    takes(f.id),
    homeArtwork(f.id, f.backdrop, true),
  ]);
  return (
    <section className="lead-grid" aria-labelledby="lead-title">
      <Link href={`/movie/${f.id}?region=${region}`} className="hero-image">
        <ReviewArtwork src={src} title="" eager sizes={HERO_SIZES} />
        <div className="hero-gradient" />
        <div className="hero-copy">
          <h1 id="lead-title">{headline(f.title, f.pct, f.count)}</h1>
          <span className="hero-meta">
            {f.count} scored {f.count === 1 ? "review" : "reviews"} · all time ·
            See the verdicts
          </span>
        </div>
        {f.count >= 5 ? (
          <div className={"hero-stamp " + getScoreTier(f.pct)}>
            <strong>{f.pct}%</strong>
            <span>Recommend</span>
          </div>
        ) : (
          <div className="hero-pending">Score pending</div>
        )}
      </Link>
      <div className="debate">
        <h2>
          {reviews.length === 2
            ? "Two takes on " + f.title
            : "Verdicts on " + f.title}
        </h2>
        <div className="hero-tally">
          <span className="positive">{f.yes} recommend</span>
          <span className="negative">{f.count - f.yes} skip it</span>
        </div>
        {f.count >= 5 && <Bar pct={f.pct} />}
        <div className="opposing-reviews">
          {reviews.map((r) => (
            <Quote region={region} key={r.reviewId} review={r} />
          ))}
        </div>
      </div>
    </section>
  );
}
async function Review({
  region,
  review: r,
}: {
  region: Region;
  review: VerdictItem;
}) {
  const video = videoId(r.youtubeVideoId);
  const still = await homeArtwork(r.movieId, r.movieBackdropPath ?? null);
  const snippet = displayQuote(r.snippet, r.recommend, 180);
  const verdict = r.recommend ? "Recommends" : "Skip it";
  return (
    <article className="review-card">
      <div className="review-media">
        <a
          className="review-thumb"
          href={
            video ? watch(video) : "/movie/" + r.movieId + "?region=" + region
          }
          target={video ? "_blank" : undefined}
          rel="noopener noreferrer"
          aria-label={
            video
              ? "Watch " + r.creatorName + " review " + r.movieTitle
              : "Reviews of " + r.movieTitle
          }
        >
          <ReviewArtwork src={still} title={r.movieTitle} sizes={REVIEW_SIZES} />
          {video && (
            <span className="review-play" aria-hidden="true">
              <span className="play-icon" />
            </span>
          )}
        </a>
        <div
          className={
            "review-portrait " + (r.recommend ? "is-positive" : "is-negative")
          }
        >
          <Avatar size={62} src={r.creatorAvatarUrl} name={r.creatorName} />
        </div>
        <span
          className={
            "review-stamp " + (r.recommend ? "is-positive" : "is-negative")
          }
        >
          {verdict}
        </span>
      </div>
      <div className="review-critic">
        {r.creatorHandle ? (
          <Link href={`/channel/${encodeURIComponent(r.creatorHandle)}`}>
            {r.creatorName}
          </Link>
        ) : (
          <strong>{r.creatorName}</strong>
        )}
      </div>
      <Link
        className="review-title"
        href={`/movie/${r.movieId}?region=${region}`}
      >
        {r.movieTitle}
      </Link>
      {snippet && (
        <blockquote className="review-excerpt" title={snippet}>
          “{snippet.replace(/^[“"]|[”"]$/g, "")}”
        </blockquote>
      )}
    </article>
  );
}
async function ClashCard({ region, film: f }: { region: Region; film: Film }) {
  return (
    <article className="clash-card">
      <Link className="clash-film" href={`/movie/${f.id}?region=${region}`}>
        <ReviewArtwork src={await homeArtwork(f.id, f.backdrop)} title="" sizes={CLASH_SIZES} />
        <h3>{f.title}</h3>
      </Link>
      <div className="clash-bar-labels">
        <span className="positive">{f.pct}% Recommend</span>
        <span className="negative">{100 - f.pct}% Skip it</span>
      </div>
      <Bar pct={f.pct} />
      <p className="clash-count">{f.count} scored reviews · all time</p>
    </article>
  );
}
async function FilmCard({
  region,
  film: f,
  recent = false,
}: {
  region: Region;
  film: Film;
  recent?: boolean;
}) {
  const count = recent ? f.recentCount : f.count;
  const pct = recent ? f.recentPct : f.pct;
  const pending = count < 5;
  return (
    <Link
      className={pending ? "radar-card" : "watch-card"}
      href={`/movie/${f.id}?region=${region}`}
    >
      <div className="film-image">
        <ReviewArtwork
          src={await homeArtwork(f.id, f.backdrop)}
          title={f.title}
          sizes={SHELF_SIZES}
        />
      </div>
      <div>
        <h3 className="film-name">{f.title}</h3>
        <div className="film-meta">
          {pending ? (
            <strong>Score pending</strong>
          ) : (
            <span className={"film-score " + getScoreTier(pct)}>
              {pct}% <small>recommend</small>
            </span>
          )}
          <span className="film-count">
            {count} scored {count === 1 ? "review" : "reviews"}
          </span>
        </div>
      </div>
    </Link>
  );
}

function formatReleaseDay(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));
}

function ReleaseShelf({
  id,
  title,
  emphasis,
  note,
  films,
  region,
  streaming = false,
}: {
  id: string;
  title: string;
  emphasis: string;
  note: string;
  films: AvailabilityCardFilm[];
  region: Region;
  streaming?: boolean;
}) {
  if (!films.length && id === "new-releases") return null;
  return (
    <section id={id} className="release-shelf" aria-labelledby={id + "-title"}>
      <div className="section-heading">
        <h2 id={id + "-title"}>
          {title} <em>{emphasis}</em>
        </h2>
      </div>
      <p className="shelf-note">{note}</p>
      {!films.length && <p className="availability">No titles could be verified for this section right now.</p>}
      <div className="film-grid">
        {films.map((f) => (
          <Link
            className="watch-card release-card"
            key={f.id}
            href={`/movie/${f.id}?region=${region}`}
          >
            <div className="film-image">
              <ReviewArtwork
                src={f.artwork}
                title={displayMovieTitle(f.title)}
                sizes={SHELF_SIZES}
              />
            </div>
            <h3 className="film-name">{displayMovieTitle(f.title)}</h3>
            <p className="release-detail">
              {streaming
                ? f.providers.slice(0, 2).join(" · ") +
                  (f.providers.length > 2
                    ? " +" + (f.providers.length - 2)
                    : "")
                : "Released " + formatReleaseDay(f.date)}
            </p>
            <div className="film-meta">
              {f.score && f.score.count >= 5 ? (
                <span className={"film-score " + getScoreTier(f.score.pct)}>
                  {f.score.pct}% <small>recommend</small>
                </span>
              ) : (
                <strong className="film-count">Score pending</strong>
              )}
              {f.score && (
                <span className="film-count">
                  {f.score.count} scored{" "}
                  {f.score.count === 1 ? "review" : "reviews"}
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ region?: string }>;
}) {
  const params = await searchParams;
  const region = await visitorRegion(params.region);
  const data = await getHomeCharts();
  const { films, hero, clash, popular, best } = data;
  const featured = new Set(
    [hero, ...clash.slice(0, 3)]
      .map((f) => f?.id)
      .filter((id): id is number => id !== undefined),
  );
  const reviews = await getVerdictsFeed("all", 6, [...featured], {
    excludeShorts: true,
    distinctCritics: true,
  });
  const used = new Set([
    ...featured,
    ...best.map((f) => f.id),
    ...reviews.map((r) => r.movieId),
  ]);
  const panned = criticallyPanned(films, used);
  panned.forEach((f) => used.add(f.id));
  return (
    <div className="rm-home">
      <div className="wrap top-content">
        {hero && <Feature region={region} film={hero} />}
        <div className="main-columns">
          <section id="latest">
            <div className="section-heading">
              <h2>
                Latest <em>reviews</em>
              </h2>
              <Link className="text-link" href={movies}>
                All reviews
              </Link>
            </div>
            <div className="reviews-grid">
              {reviews.map((r) => (
                <Review region={region} key={r.reviewId} review={r} />
              ))}
            </div>
            {!reviews.length && <p>No matching reviews yet.</p>}
          </section>
          <aside className="chart-rail" id="charts">
            <div className="charts-heading">
              <h2>
                Film <em>charts</em>
              </h2>
              <img
                src="/brand/chart-nerd.webp"
                alt=""
                width="520"
                height="347"
                loading="lazy" decoding="async"
              />
            </div>
            <Chart films={popular} />
            <Chart films={best} best />
            <Link className="text-link" href="/ranked">
              Explore the rankings
            </Link>
          </aside>
        </div>
      </div>
      {!!clash.length && (
        <section className="clash-band" id="clash">
          <div className="wrap">
            <div className="clash-heading">
              <img
                src="/brand/critic-clash.webp"
                width="760"
                height="253"
                loading="lazy" decoding="async"
                alt=""
              />
              <h2>
                Clash<span>of the</span>Critics
              </h2>
            </div>
            <div className="clash-intro">
              <p>Movies that divide the critics</p>
              {clash.length > 3 && (
                <Link className="text-link" href="/clash">
                  More divided movies
                </Link>
              )}
            </div>
            <div className="clash-grid">
              {clash.slice(0, 3).map((f) => (
                <ClashCard region={region} key={f.id} film={f} />
              ))}
            </div>
          </div>
        </section>
      )}
      <Suspense
        fallback={
          <div className="wrap discovery" role="status">
            <p className="shelf-note">Checking movie availability in {REGIONS[region]}…</p>
          </div>
        }
      >
        <DiscoveryContent region={region} data={data} reserved={used} panned={panned} />
      </Suspense>
    </div>
  );
}

// Regional catalogue calls are slower than review queries. Stream this part
// separately without changing shelf selection, score rules or deduplication.
async function DiscoveryContent({
  region,
  data,
  reserved,
  panned,
}: {
  region: Region;
  data: Awaited<ReturnType<typeof getHomeCharts>>;
  reserved: Set<number>;
  panned: Film[];
}) {
  const { films, critics, votes, picks } = data;
  const used = new Set(reserved);
  const [gems, availability, tv] = await Promise.all([
    selectHiddenGems(films, used),
    getAvailabilityShelves(films, region),
    getTvRecommendations(),
  ]);
  gems.forEach((f) => used.add(f.id));
  [
    ...availability.cinemas,
    ...availability.recent,
    ...availability.streaming,
  ].forEach((f) => used.add(f.id));
  // Reserve the weekly feature before the generic recommendations shelf.
  const weekly = weeklyCriticPicks(votes, Date.now(), used);
  weekly?.picks.forEach((v) => used.add(v.movie_id));
  const watchList = picks.filter((f) => !used.has(f.id)).slice(0, 8);
  watchList.forEach((f) => used.add(f.id));
  const [upcoming, pickQuotes] = await Promise.all([
    comingSoon(region, used),
    getPickQuotes(
      weekly?.picks.flatMap((v) => (v.reviewId ? [v.reviewId] : [])) ?? [],
    ),
  ]);
  const hasAvailability =
    availability.cinemas.length +
      availability.recent.length +
      availability.streaming.length >
    0;
  return (
    <>
      <DiscoveryAnchor />
      <div className="wrap discovery">
        <div className="availability-shelves" id="availability">
          <div className="availability-control">
            <div className="availability-region">
              <strong>Movie availability</strong>
              <span>{REGIONS[region]}</span>
            </div>
            <div className="region-form">
              <span>Country</span>
              <CountryPicker key={region} region={region} />
            </div>
          </div>
          <ReleaseShelf
            id="in-cinemas"
            title="In"
            emphasis="cinemas"
            note="Recent theatrical releases listed as now playing · Check local cinema listings"
            films={availability.cinemas}
            region={region}
          />
          <ReleaseShelf
            id="new-releases"
            title="New"
            emphasis="releases"
            note="First public release within the last 30 days"
            films={availability.recent}
            region={region}
          />
          <ReleaseShelf
            id="streaming"
            title="Now"
            emphasis="streaming"
            note="Included with streaming subscriptions · Streaming data: JustWatch"
            films={availability.streaming}
            region={region}
            streaming
          />
          {!hasAvailability && (
            <p className="availability">
              No regional availability could be verified right now.
            </p>
          )}
        </div>
        {tv.length >= 2 && (
          <section id="what-to-binge" className="watch-shelf">
            <div className="section-heading">
              <h2><Link href="/tv">What to <em>binge</em></Link></h2>
              <Link className="text-link" href="/tv">See all TV</Link>
            </div>
            <p className="shelf-note">Recommended by the critics · Verified season or whole-series reviews only</p>
            <div className="film-grid">
              {tv.map(show => (
                <Link className="watch-card" key={show.id} href={`${show.href}?region=${region}` as any}>
                  <div className="film-image">
                    <ReviewArtwork src={filmArtwork(show.backdrop_path) ?? filmArtwork(show.poster_path,"w500")} title={show.title} sizes={SHELF_SIZES}/>
                  </div>
                  <h3 className="film-name">{show.title}</h3>
                  <p className="film-count">{show.label}</p>
                  <div className="film-meta"><span className={"film-score " + getScoreTier(show.pct)}>{show.pct}% <small>recommend</small></span><span className="film-count">{show.count} scored reviews</span></div>
                </Link>
              ))}
            </div>
          </section>
        )}
        {!!watchList.length && (
          <section id="watch" className="watch-shelf">
            <div className="section-heading">
              <h2>
                Smash that <em>like button</em>
              </h2>
              <Link className="text-link" href={movies}>
                Browse all movies
              </Link>
            </div>
            <div className="film-grid">
              {watchList.map((f) => (
                <FilmCard region={region} key={f.id} film={f} />
              ))}
            </div>
          </section>
        )}
        <MeetCritics critics={critics} />
      </div>
      {!!panned.length && (
        <section className="panned-band">
          <div className="wrap">
            <div className="section-heading">
              <h2>
                Thumbs <em>down</em>
              </h2>
            </div>
            <p className="shelf-note">
              The critics weren't impressed. Below 40% recommended in the last
              90 days (5+ scored reviews).
            </p>
            <div className="film-grid">
              {panned.map((f) => (
                <FilmCard region={region} key={f.id} film={f} recent />
              ))}
            </div>
          </div>
        </section>
      )}
      <div className="wrap discovery discovery-tail">
        {!!gems.length && (
          <section className="hidden-gems">
            <div className="section-heading">
              <h2>
                Hidden <em>gems</em>
              </h2>
            </div>
            <p className="shelf-note">
              Great films hardly anyone's talking about. 80%+ recommended from
              5–10 scored reviews.
            </p>
            <div className="film-grid">
              {gems.map((f) => (
                <FilmCard region={region} key={f.id} film={f} />
              ))}
            </div>
          </section>
        )}
        {weekly && (
          <section className="weekly-shelf">
            <div className="section-heading">
              <h2>
                Picks from <em>{weekly.critic.name}</em>
              </h2>
              {weekly.critic.handle && (
                <Link
                  className="text-link"
                  href={`/channel/${encodeURIComponent(weekly.critic.handle)}`}
                >
                  More from this critic
                </Link>
              )}
            </div>
            <div className="weekly-feature">
              <div className="weekly-profile">
                <Avatar
                  size={132}
                  name={weekly.critic.name}
                  src={weekly.critic.avatarUrl}
                />
                <strong>{weekly.critic.name}</strong>
                <span>Recent recommendations</span>
              </div>
              <div className="weekly-picks">
                {weekly.picks.map(async (v) => {
                  const quote = v.reviewId ? pickQuotes.get(v.reviewId) : null;
                  const video = videoId(v.youtubeVideoId ?? null);
                  return (
                    <article className="weekly-pick" key={v.movie_id}>
                      <Link
                        href={`/movie/${v.movie_id}?region=${region}`}
                        className="weekly-pick-media film-image"
                      >
                        <ReviewArtwork
                          src={await homeArtwork(v.movie_id, v.backdrop)}
                          title={v.title}
                          sizes={WEEKLY_SIZES}
                        />
                      </Link>
                      <div className="weekly-pick-copy">
                        <Link
                          href={`/movie/${v.movie_id}?region=${region}`}
                          className="film-name"
                        >
                          {v.title}
                        </Link>
                        {quote && <blockquote>“{quote}”</blockquote>}
                        {video && (
                          <a
                            className="text-link"
                            href={watch(video)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Watch the review
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        )}
        {(
          <section className="upcoming-shelf" id="coming-soon">
            <div className="section-heading">
              <h2>
                Coming <em>soon</em>
              </h2>
            </div>
            <p className="shelf-note">
              Upcoming theatrical releases · {REGIONS[region]} · TMDB
            </p>
            {!upcoming.length && <p className="availability">No upcoming releases could be verified right now.</p>}
            <div className="film-grid">
              {upcoming.map((f) => (
                <Link
                  key={f.id}
                  className="watch-card"
                  href={`/movie/${f.id}?region=${region}`}
                >
                  <div className="film-image">
                    <ReviewArtwork
                      src={filmArtwork(f.backdrop_path)}
                      title={displayMovieTitle(f.title)}
                      sizes={SHELF_SIZES}
                    />
                  </div>
                  <h3 className="film-name">{displayMovieTitle(f.title)}</h3>
                  <p className="film-count">
                    {new Intl.DateTimeFormat("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      timeZone: "UTC",
                    }).format(new Date(f.date + "T00:00:00Z"))}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
