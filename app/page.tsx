import { Suspense } from "react";
import { getTvRecommendations } from "@/lib/data/tv-discovery";
import { weeklyCriticPicks } from "@/lib/data/critic-roster";
import { displayQuote } from "@/lib/data/review-integrity";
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
  type AvailabilityCardFilm,
} from "@/lib/data/home-discovery";
import {
  getVerdictsFeed,
  getPickQuotes,
  type VerdictItem,
} from "@/lib/data/verdicts-feed";
import { getScoreTier } from "@/lib/utils/score-tier";
import { ShelfRail } from "@/components/home/shelf-rail";
import {
  FilmCard,
  ReleaseCard,
  TvCard,
} from "@/components/home/discovery-cards";
import {
  collectionHref,
  type Collection,
} from "@/lib/data/discovery-collections";
import "./home.css";

export const dynamic = "force-dynamic";
// Match the responsive columns in home.css; cap widths at the desktop wrap.
const HERO_SIZES =
  "(max-width: 680px) calc(100vw - 30px), (max-width: 940px) calc(100vw - 42px), (max-width: 1150px) 57vw, (max-width: 1704px) 60vw, 1020px";
const REVIEW_SIZES =
  "(max-width: 360px) calc(100vw - 30px), (max-width: 680px) calc(50vw - 22px), (max-width: 940px) 30vw, (max-width: 1704px) 21vw, 350px";
const CLASH_SIZES =
  "(max-width: 680px) calc(100vw - 30px), (max-width: 1704px) 32vw, 540px";
const WEEKLY_SIZES = "(max-width: 700px) 75vw, (max-width: 1704px) 22vw, 365px";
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
          <ReviewArtwork
            src={still}
            title={r.movieTitle}
            sizes={REVIEW_SIZES}
          />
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
        <ReviewArtwork
          src={await homeArtwork(f.id, f.backdrop)}
          title=""
          sizes={CLASH_SIZES}
        />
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
      <ShelfRail
        id={id}
        title={
          <>
            {title} <em>{emphasis}</em>
          </>
        }
        label={title + " " + emphasis}
        href={collectionHref(id as Collection, region)}
        note={note}
        empty={
          !films.length && (
            <p className="availability">
              No titles could be verified for this section right now.
            </p>
          )
        }
      >
        {films.map((f) => (
          <ReleaseCard
            key={f.id}
            film={f}
            region={region}
            streaming={streaming}
          />
        ))}
      </ShelfRail>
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
                <Link href={movies}>
                  Latest <em>reviews</em>
                </Link>
              </h2>
              <Link className="text-link" href={movies}>
                See all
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
                <Link href="/ranked">
                  Film <em>charts</em>
                </Link>
              </h2>
              <img
                src="/brand/chart-nerd.webp"
                alt=""
                width="520"
                height="347"
                loading="lazy"
                decoding="async"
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
                loading="lazy"
                decoding="async"
                alt=""
              />
              <h2>
                <Link href="/clash">
                  Clash<span>of the</span>Critics
                </Link>
              </h2>
            </div>
            <div className="clash-intro">
              <p>Movies that divide the critics</p>
              <Link className="text-link" href="/clash">
                See all
              </Link>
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
            <p className="shelf-note">
              Checking movie availability in {REGIONS[region]}…
            </p>
          </div>
        }
      >
        <DiscoveryContent
          region={region}
          data={data}
          reserved={used}
          panned={panned}
        />
      </Suspense>
    </div>
  );
}

// Regional catalogue calls are slower than review queries. Stream this part
// separately; only shelf capacity changes, not score thresholds or deduplication.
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
    selectHiddenGems(films, used, 8),
    getAvailabilityShelves(films, region, 8),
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
    comingSoon(region, used, 8),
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
          <ReleaseShelf
            id="in-cinemas"
            title="In"
            emphasis="cinemas"
            note={`Recent theatrical releases · ${REGIONS[region]} · Check local cinema listings`}
            films={availability.cinemas}
            region={region}
          />
          <ReleaseShelf
            id="new-releases"
            title="New"
            emphasis="releases"
            note={`First public release within the last 30 days · ${REGIONS[region]}`}
            films={availability.recent}
            region={region}
          />
          <ReleaseShelf
            id="streaming"
            title="Now"
            emphasis="streaming"
            note={`Included with subscriptions · ${REGIONS[region]} · Streaming data: JustWatch`}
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
            <ShelfRail
              id="what-to-binge"
              title={
                <>
                  What to <em>binge</em>
                </>
              }
              label="recommended TV"
              href={collectionHref("tv", region)}
              note="Verified season or whole-series reviews only"
            >
              {tv.map((show) => (
                <TvCard key={show.id} show={show} region={region} />
              ))}
            </ShelfRail>
          </section>
        )}
        {!!watchList.length && (
          <section id="watch" className="watch-shelf">
            <ShelfRail
              id="watch"
              title={
                <>
                  Smash that <em>like button</em>
                </>
              }
              label="recommended movies"
              href={collectionHref("recommendations", region)}
            >
              {watchList.map((f) => (
                <FilmCard region={region} key={f.id} film={f} />
              ))}
            </ShelfRail>
          </section>
        )}
        <MeetCritics critics={critics} />
      </div>
      {!!panned.length && (
        <section className="panned-band">
          <div className="wrap">
            <ShelfRail
              id="thumbs-down"
              title={
                <>
                  Thumbs <em>down</em>
                </>
              }
              label="poorly reviewed movies"
              href={collectionHref("thumbs-down", region)}
              note="The critics weren't impressed. Below 40% recommended in the last 90 days (5+ scored reviews)."
            >
              {panned.map((f) => (
                <FilmCard region={region} key={f.id} film={f} recent />
              ))}
            </ShelfRail>
          </div>
        </section>
      )}
      <div className="wrap discovery discovery-tail">
        {!!gems.length && (
          <section className="hidden-gems">
            <ShelfRail
              id="hidden-gems"
              title={
                <>
                  Hidden <em>gems</em>
                </>
              }
              label="hidden gems"
              href={collectionHref("hidden-gems", region)}
              note="Great films hardly anyone's talking about. 80%+ recommended from 5–10 scored reviews."
            >
              {gems.map((f) => (
                <FilmCard region={region} key={f.id} film={f} />
              ))}
            </ShelfRail>
          </section>
        )}
        {weekly && (
          <section className="weekly-shelf">
            <div className="section-heading">
              <h2>
                {weekly.critic.handle ? (
                  <Link
                    href={`/channel/${encodeURIComponent(weekly.critic.handle)}`}
                  >
                    Picks from <em>{weekly.critic.name}</em>
                  </Link>
                ) : (
                  <>
                    Picks from <em>{weekly.critic.name}</em>
                  </>
                )}
              </h2>
              {weekly.critic.handle && (
                <Link
                  className="text-link"
                  href={`/channel/${encodeURIComponent(weekly.critic.handle)}`}
                >
                  See all
                </Link>
              )}
            </div>
            <div className="weekly-feature">
              <div className="weekly-profile">
                <Avatar
                  size={104}
                  name={weekly.critic.name}
                  src={weekly.critic.avatarUrl}
                />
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
        {
          <section className="upcoming-shelf" id="coming-soon">
            <ShelfRail
              id="coming-soon"
              title={
                <>
                  Coming <em>soon</em>
                </>
              }
              label="upcoming movies"
              href={collectionHref("coming-soon", region)}
              note={
                <>Upcoming theatrical releases · {REGIONS[region]} · TMDB</>
              }
              empty={
                !upcoming.length && (
                  <p className="availability">
                    No upcoming releases could be verified right now.
                  </p>
                )
              }
            >
              {upcoming.map((f) => (
                <ReleaseCard film={f} key={f.id} region={region} upcoming />
              ))}
            </ShelfRail>
          </section>
        }
      </div>
    </>
  );
}
