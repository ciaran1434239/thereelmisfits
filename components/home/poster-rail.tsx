import Link from 'next/link';
import { getPosterRailFilms } from '@/lib/data/verdicts-feed';
import { fetchPoster } from '@/lib/data/tmdb-poster';
import { SectionTitle } from '@/components/home/section-title';

/** Some titles are stored in capitals; show those in normal title case. */
function tidyTitle(t: string) {
  if (t !== t.toUpperCase() || !/[A-Z]/.test(t)) return t;
  const small = new Set(['of', 'the', 'a', 'an', 'and', 'in', 'on', 'to', 'for']);
  return t.toLowerCase().split(' ').map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}

export async function PosterRail() {
  const films = await getPosterRailFilms(6);
  if (!films.length) return null;
  const posters = await Promise.all(films.map(f => fetchPoster(f.movieId, 'w342')));

  return (
    <section className="mt-20 sm:mt-28 py-14 sm:py-20" style={{ background: '#111' }}>
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <SectionTitle title="Most reviewed this month" href={'/movies' as any} hrefLabel="All movies" dark />

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-5 sm:gap-6 mt-10">
          {films.map((f, i) => (
            <Link key={f.movieId} href={`/movie/${f.movieId}` as any} className="group block">
              <div className="overflow-hidden shadow-[0_10px_24px_rgba(0,0,0,0.6)] transition-transform group-hover:-translate-y-1" style={{ aspectRatio: '2/3', background: '#2A2A2A' }}>
                {posters[i] && <img src={posters[i]!} alt={f.movieTitle} className="w-full h-full object-cover" />}
              </div>
              <p className="mt-3 font-display uppercase text-white line-clamp-2 group-hover:underline decoration-2 underline-offset-4" style={{ fontSize: '1.5rem', lineHeight: 0.98 }}>
                {tidyTitle(f.movieTitle)}
              </p>
              <p className="mt-1.5 inline-block font-display text-[1.25rem] leading-none px-2 py-1 text-white" style={{ background: f.pctPositive >= 50 ? '#16803A' : '#C8201F' }}>
                {f.pctPositive}% · {f.reviewCount} reviews
              </p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
