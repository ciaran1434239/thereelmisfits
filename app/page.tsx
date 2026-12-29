import { Chart } from '@/components/home/film-chart-rail';
import Link from 'next/link';
import { Avatar } from '@/components/home/avatar';
import { ReviewArtwork } from '@/components/home/review-artwork';
import { MeetCritics } from '@/components/home/meet-critics';
import { getHomeCharts, takes } from '@/lib/data/critics-home';
import {
  headline,
  videoId,
  excerptScore,
  type Film,
} from '@/lib/data/home-rules';
import {
  homeArtwork,
  watchSelection,
  type Availability,
} from '@/lib/data/home-discovery';
import {
  getVerdictsFeed,
  type VerdictItem,
  type VerdictFilter,
} from '@/lib/data/verdicts-feed';
import { getScoreTier } from '@/lib/utils/score-tier';
import './home.css';

export const dynamic = 'force-dynamic';
const movies = '/reviews?type=movie&sort=recent';
const tabs: [Availability, string][] = [
  ['all', 'All'],
  ['cinemas', 'In cinemas'],
  ['new', 'New releases'],
  ['streaming', 'Streaming'],
];
const filters = [
  ['all', 'All'],
  ['recommend', 'Recommend'],
  ['skip', 'Skip it'],
] as const;
function watch(video: string) {
  return 'https://www.youtube.com/watch?v=' + video;
}
function Bar({ pct }: { pct: number }) {
  return (
    <div
      className="split-track"
      role="img"
      aria-label={pct + '% recommend, ' + (100 - pct) + '% skip it'}
    >
      <div style={{ width: pct + '%' }} />
    </div>
  );
}
function Verdict({ yes }: { yes: boolean }) {
  return (
    <span className={'verdict-tag ' + (yes ? 'positive' : 'negative')}>
      {yes ? 'Recommends' : 'Skips it'}
    </span>
  );
}
function Quote({ review: r }: { review: VerdictItem }) {
  const video = videoId(r.youtubeVideoId);
  const snippet = r.snippet?.trim();
  return (
    <a
      className="critic-quote"
      href={video ? watch(video) : '/movie/' + r.movieId}
      target={video ? '_blank' : undefined}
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
        {snippet && excerptScore(snippet) > 0 && (
          <blockquote>“{snippet.replace(/^[“"]|[”"]$/g, '')}”</blockquote>
        )}
        <span className="quote-watch">
          {video ? (
            <>
              <span className="play-icon" />
              Watch the review
            </>
          ) : (
            'See movie reviews'
          )}
        </span>
      </div>
    </a>
  );
}
async function Feature({ film: f }: { film: Film }) {
  const [reviews, src] = await Promise.all([
    takes(f.id),
    homeArtwork(f.id, f.backdrop, true),
  ]);
  return (
    <section className="lead-grid" aria-labelledby="lead-title">
      <Link href={`/movie/${f.id}`} className="hero-image">
        <ReviewArtwork src={src} title="" eager />
        <div className="hero-gradient" />
        <div className="hero-copy">
          <h1 id="lead-title">{headline(f.title, f.pct, f.count)}</h1>
          <span className="hero-meta">
            {f.count} scored {f.count === 1 ? 'review' : 'reviews'} · all time ·
            See the verdicts
          </span>
        </div>
        <div className={'hero-stamp ' + getScoreTier(f.pct)}>
          <strong>{f.pct}%</strong>
          <span>Recommend</span>
        </div>
      </Link>
      <div className="debate">
        <h2>
          {reviews.length === 2
            ? 'Two takes on ' + f.title
            : 'Verdicts on ' + f.title}
        </h2>
        <div className="hero-tally">
          <span className="positive">{f.yes} recommend</span>
          <span className="negative">{f.count - f.yes} skip it</span>
        </div>
        <Bar pct={f.pct} />
        <div className="opposing-reviews">
          {reviews.map((r) => (
            <Quote key={r.reviewId} review={r} />
          ))}
        </div>
      </div>
    </section>
  );
}
async function Review({ review: r }: { review: VerdictItem }) {
  const video = videoId(r.youtubeVideoId);
  const still = await homeArtwork(r.movieId, r.movieBackdropPath ?? null);
  const snippet = r.snippet?.trim();
  const verdict = r.recommend ? 'Recommends' : 'Skip it';
  return (
    <article className="review-card">
      <div className="review-media">
        <a
          className="review-thumb"
          href={video ? watch(video) : '/movie/' + r.movieId}
          target={video ? '_blank' : undefined}
          rel="noopener noreferrer"
          aria-label={
            video
              ? 'Watch ' + r.creatorName + ' review ' + r.movieTitle
              : 'Reviews of ' + r.movieTitle
          }
        >
          <ReviewArtwork src={still} title={r.movieTitle} />
          {video && (
            <span className="review-play" aria-hidden="true">
              <span className="play-icon" />
            </span>
          )}
        </a>
        <div
          className={
            'review-portrait ' + (r.recommend ? 'is-positive' : 'is-negative')
          }
        >
          <Avatar size={62} src={r.creatorAvatarUrl} name={r.creatorName} />
        </div>
        <span
          className={
            'review-stamp ' + (r.recommend ? 'is-positive' : 'is-negative')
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
      <Link className="review-title" href={`/movie/${r.movieId}`}>
        {r.movieTitle}
      </Link>
      {snippet && excerptScore(snippet) > 0 && (
        <blockquote className="review-excerpt" title={snippet}>
          “{snippet.replace(/^[“"]|[”"]$/g, '')}”
        </blockquote>
      )}
    </article>
  );
}
async function ClashCard({ film: f }: { film: Film }) {
  return (
    <article className="clash-card">
      <Link className="clash-film" href={`/movie/${f.id}`}>
        <ReviewArtwork src={await homeArtwork(f.id, f.backdrop)} title="" />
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
async function FilmCard({ film: f }: { film: Film }) {
  const pending = f.count < 4;
  return (
    <Link
      className={pending ? 'radar-card' : 'watch-card'}
      href={`/movie/${f.id}`}
    >
      <div className="film-image">
        <ReviewArtwork
          src={await homeArtwork(f.id, f.backdrop)}
          title={f.title}
        />
      </div>
      <div>
        <h3 className="film-name">{f.title}</h3>
        <div className="film-meta">
          {pending ? (
            <strong>Score pending</strong>
          ) : (
            <span className={'film-score ' + getScoreTier(f.pct)}>
              {f.pct}% <small>recommend</small>
            </span>
          )}
          <span className="film-count">
            {f.count} scored {f.count === 1 ? 'review' : 'reviews'}
          </span>
        </div>
      </div>
    </Link>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; availability?: string }>;
}) {
  const params = await searchParams;
  const tab = tabs.find(([id]) => id === params.availability)?.[0] ?? 'all';
  const filter: VerdictFilter =
    filters.find(([id]) => id === params.filter)?.[0] ??
    (typeof params.filter === 'string' && params.filter.startsWith('channel:')
      ? (params.filter as VerdictFilter)
      : 'all');
  const { films, critics, hero, clash, popular, best, picks } =
    await getHomeCharts();
  const featured = new Set(
    [hero, ...clash.slice(0, 3)]
      .map((f) => f?.id)
      .filter((id): id is number => id !== undefined),
  );
  const reviews = await getVerdictsFeed(filter, 6, [...featured], {
    excludeShorts: true,
  });
  const used = new Set([...featured, ...reviews.map((r) => r.movieId)]);
  const watchList = await watchSelection(
    picks.filter((f) => !used.has(f.id)),
    tab,
    8,
  );
  watchList.forEach((f) => used.add(f.id));
  const radar = films.filter((f) => f.count < 4 && !used.has(f.id)).slice(0, 3);
  function url(nextFilter: string, nextTab: string) {
    const q = new URLSearchParams();
    if (nextFilter !== 'all') q.set('filter', nextFilter);
    if (nextTab !== 'all') q.set('availability', nextTab);
    return q.size ? (`/?${q.toString()}` as const) : ('/' as const);
  }
  return (
    <div className="rm-home">
      <div className="wrap top-content">
        {hero && <Feature film={hero} />}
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
            <nav className="tabs" aria-label="Filter individual reviews">
              {filters.map(([id, label]) => (
                <Link
                  key={id}
                  href={url(id, tab)}
                  scroll={false}
                  aria-current={filter === id ? 'page' : undefined}
                >
                  {label}
                </Link>
              ))}
            </nav>
            <div className="reviews-grid">
              {reviews.map((r) => (
                <Review key={r.reviewId} review={r} />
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
                <ClashCard key={f.id} film={f} />
              ))}
            </div>
          </div>
        </section>
      )}
      <div className="wrap discovery">
        <section id="watch">
          <div className="section-heading">
            <h2>
              What to <em>watch</em>
            </h2>
            <Link className="text-link" href={movies}>
              Browse all movies
            </Link>
          </div>
          <nav className="tabs" aria-label="Movie availability">
            {tabs.map(([id, label]) => (
              <Link
                key={id}
                href={url(filter, id)}
                scroll={false}
                aria-current={tab === id ? 'page' : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>
          {tab !== 'all' && (
            <p className="availability">
              {tab === 'new'
                ? 'Released in the last 90 days'
                : 'UK availability via TMDB'}
            </p>
          )}
          <div className="film-grid">
            {watchList.map((f) => (
              <FilmCard key={f.id} film={f} />
            ))}
          </div>
          {!watchList.length && (
            <p>
              No additional recommendations here yet.{' '}
              <Link className="text-link" href={movies}>
                Browse all movies
              </Link>
            </p>
          )}
        </section>
        <MeetCritics critics={critics} />
        {!!radar.length && (
          <section className="under-radar">
            <div className="section-heading">
              <h2>
                Under the <em>radar</em>
              </h2>
            </div>
            <div className="radar-grid">
              {radar.map((f) => (
                <FilmCard key={f.id} film={f} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
