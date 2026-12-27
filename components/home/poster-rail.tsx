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
    <section className="mt-12 sm:mt-16 py-8 sm:py-10 border-y border-[#e5e5e5] bg-[#f7f7f7]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <SectionTitle title="Most reviewed this month" href={'/movies' as any} hrefLabel="All movies" />

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-5 sm:gap-6 mt-6">
          {films.map((f, i) => (
            <Link key={f.movieId} href={`/movie/${f.movieId}` as any} className="group block">
              <div className="overflow-hidden rounded-md bg-[#e5e5e5] transition-transform group-hover:-translate-y-1" style={{ aspectRatio: '2/3' }}>
                {posters[i] && <img src={posters[i]!} alt={f.movieTitle} className="w-full h-full object-cover" />}
              </div>
              <p className="mt-3 line-clamp-2 text-sm font-bold leading-snug text-[#111] group-hover:underline underline-offset-2">
                {tidyTitle(f.movieTitle)}
              </p>
              {f.reviewCount >= 4 && <p title={`${f.reviewCount} scored reviews this month`} className="mt-1.5 text-xs font-semibold" style={{ color: f.pctPositive >= 50 ? '#16733b' : '#bd2026' }}>{f.pctPositive}% recommend</p>}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
