import Link from 'next/link';
import { getPosterRailFilms, type PosterFilm } from '@/lib/data/verdicts-feed';
import { fetchPoster } from '@/lib/data/tmdb-poster';
import { ReviewArtwork } from '@/components/home/review-artwork';
import { SectionTitle } from '@/components/home/section-title';

/** Some titles are stored in capitals; show those in normal title case. */
function tidyTitle(t: string) {
  if (t !== t.toUpperCase() || !/[A-Z]/.test(t)) return t;
  const small = new Set(['of', 'the', 'a', 'an', 'and', 'in', 'on', 'to', 'for']);
  return t.toLowerCase().split(' ').map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}

export async function PosterRail({ films: suppliedFilms }: { films?: PosterFilm[] } = {}) {
  const films = suppliedFilms ?? await getPosterRailFilms(6);
  if (!films.length) return null;
  const posters = await Promise.all(films.map(f => fetchPoster(f.movieId, 'w342')));

  return (
    <section className="mt-9 border-t border-[#ddd] pt-7 sm:mt-12">
        <SectionTitle title="Most reviewed this month" href={'/movies' as any} hrefLabel="All movies" />

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-5 mt-4">
          {films.map((f, i) => (
            <Link key={f.movieId} href={`/movie/${f.movieId}` as any} className="group block">
              <div className="relative overflow-hidden rounded-sm bg-[#e5e5e5] transition-transform group-hover:-translate-y-1" style={{ aspectRatio: '2/3' }}>
                <ReviewArtwork src={posters[i] ?? null} title={f.movieTitle} />
              </div>
              <p className="mt-2 line-clamp-2 text-base font-bold leading-snug text-[#111] group-hover:underline underline-offset-2">
                {tidyTitle(f.movieTitle)}
              </p>
              {f.reviewCount >= 4 && <p title={`${f.reviewCount} scored reviews this month`} className="mt-1.5 text-xs font-semibold" style={{ color: f.pctPositive >= 50 ? '#16733b' : '#bd2026' }}>{f.pctPositive}% recommend</p>}
            </Link>
          ))}
        </div>
    </section>
  );
}
