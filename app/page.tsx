import Link from 'next/link';
import { Suspense } from 'react';
import { FilmMosaic, type Spotlight } from '@/components/home/film-mosaic';
import { MovieReviewGrid } from '@/components/home/discovery-grid';
import { FilmChartRail } from '@/components/home/film-chart-rail';
import { getLeadStory } from '@/lib/data/lead-story';
import { getPosterRailFilms, type VerdictFilter } from '@/lib/data/verdicts-feed';
import { getDiscoveryFilms, getAvailabilityIds, matchesAvailability, buildGenreShelves, AVAILABILITY_REGION_LABEL, type Availability } from '@/lib/data/home-discovery';
import './home.css';

export const dynamic = 'force-dynamic';

const tabs: { value: Availability; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'cinemas', label: 'In cinemas' },
  { value: 'new', label: 'New releases' },
  { value: 'streaming', label: 'Streaming' },
];

function SectionHead({ title, href, label = 'See all' }: { title: string; href: string; label?: string }) {
  return <div className="rm-section-head"><h2>{title}</h2><Link href={href}>{label} →</Link></div>;
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ filter?: string; availability?: string }> }) {
  const params = await searchParams;
  const availability = tabs.find(t => t.value === params.availability)?.value ?? 'all';
  const filter = typeof params.filter === 'string' && (['recommend', 'skip'].includes(params.filter) || params.filter.startsWith('channel:'))
    ? params.filter as VerdictFilter : 'all';
  const [lead, popular, films, ids] = await Promise.all([
    getLeadStory(), getPosterRailFilms(60), getDiscoveryFilms('all'), getAvailabilityIds(availability),
  ]);
  const features: Spotlight[] = [];
  const marked = new Set<number>();
  const add = (film: typeof films[number] | undefined, label: string) => {
    if (!film || marked.has(film.movieId)) return;
    marked.add(film.movieId);
    features.push({ film, label });
  };
  if (lead) {
    marked.add(lead.movieId);
  } else add(films[0], 'In the spotlight');
  const byId = new Map(films.map(f => [f.movieId, f]));
  const division = popular.filter(f => f.reviewCount >= 4 && f.pctPositive >= 30 && f.pctPositive <= 70 && !marked.has(f.movieId) && byId.has(f.movieId))
    .sort((a,b) => Math.abs(a.pctPositive - 50) - Math.abs(b.pctPositive - 50))[0];
  if (division) add(byId.get(division.movieId), 'Critics divided');
  const trending = popular.find(f => !marked.has(f.movieId) && byId.has(f.movieId));
  if (trending) add(byId.get(trending.movieId), 'Popular this month');
  while (features.length < (lead ? 2 : 3)) {
    const next = films.find(f => !marked.has(f.movieId));
    if (!next) break;
    add(next, 'Fresh reviews');
  }
  const eligible = filter === 'all' ? films : await getDiscoveryFilms(filter);
  const available = eligible.filter(f => !marked.has(f.movieId) && matchesAvailability(f, availability, ids));
  // A featured movie remains accessible even if it's the only matching release.
  const browse = (available.length ? available : eligible.filter(f => matchesAvailability(f, availability, ids))).slice(0, 6);
  const excluded = new Set([...marked, ...browse.map(f => f.movieId)]);
  const { shelves, used } = buildGenreShelves(films, excluded);
  const more = films.filter(f => !used.has(f.movieId)).slice(0, shelves.length ? 9 : 18);
  const tabHref = (value: Availability) => {
    const q = new URLSearchParams();
    if (value !== 'all') q.set('availability', value);
    if (filter !== 'all') q.set('filter', filter);
    return q.size ? '/?' + q.toString() : '/';
  };

  return (
    <div className="rm-home">
      <Suspense fallback={null}><FilmMosaic lead={lead} leadArtwork={lead ? byId.get(lead.movieId)?.artwork : undefined} features={features} /></Suspense>
      <div className="rm-main-columns">
        <div className="rm-discovery">
          <section aria-labelledby="rm-what-to-watch">
            <div className="rm-section-head"><h2 id="rm-what-to-watch">What to watch</h2><Link href="/reviews?type=movie&sort=recent">All movies →</Link></div>
            <nav className="rm-tabs" aria-label="Film availability">
              {tabs.map(t => <Link key={t.value} href={tabHref(t.value)} scroll={false} aria-current={availability === t.value ? 'page' : undefined}>{t.label}</Link>)}
            </nav>
            {(availability !== 'all' || filter !== 'all') && <p className="rm-filter-note">
              {availability === 'new' ? 'Released in the last 90 days. ' : availability !== 'all' ? `${AVAILABILITY_REGION_LABEL} listings from TMDB. ` : ''}
              {filter !== 'all' && <Link href={availability === 'all' ? '/' : '/?availability=' + availability} scroll={false}>Clear verdict filter</Link>}
            </p>}
            {browse.length ? <MovieReviewGrid films={browse} /> : <p className="rm-empty">No reviewed films found in this category. <Link href="/" scroll={false}>See all films →</Link></p>}
          </section>
          {shelves.map(shelf => <section key={shelf.title} className="rm-genre"><SectionHead title={shelf.title} href={shelf.href} /><MovieReviewGrid films={shelf.films} showCritics={false} /></section>)}
          {more.length > 0 && <section className="rm-genre"><SectionHead title="More movies" href="/reviews?type=movie&sort=recent" label="Browse films" /><MovieReviewGrid films={more} /></section>}
        </div>
        <Suspense fallback={null}><FilmChartRail popular={popular} /></Suspense>
      </div>
    </div>
  );
}
