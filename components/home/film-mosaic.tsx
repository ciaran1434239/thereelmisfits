import Link from 'next/link';
import { ReviewArtwork } from '@/components/home/review-artwork';
import type { LeadStoryFilm } from '@/lib/data/lead-story';
import type { DiscoveryFilm } from '@/lib/data/home-discovery';
import { fetchBackdrop } from '@/lib/data/tmdb-poster';

export interface Spotlight {
  film: DiscoveryFilm;
  label: string;
}

const KICKER: Record<LeadStoryFilm['mode'], string> = {
  pinned: "Editor's pick",
  release: 'Big release',
  fight: 'Critics divided',
  consensus: 'In the spotlight',
};

export async function FilmMosaic({ lead, leadArtwork, features }: { lead: LeadStoryFilm | null; leadArtwork?: string | null; features: Spotlight[] }) {
  if (!lead && !features.length) return null;
  const main = lead ?? (features[0] ? {
    mode: 'consensus' as const,
    movieId: features[0].film.movieId,
    movieTitle: features[0].film.movieTitle,
    headline: null,
    reviewCount: features[0].film.scoredCount,
    pctPositive: features[0].film.scoredCount ? Math.round(features[0].film.recCount / features[0].film.scoredCount * 100) : 0,
    proReviews: [],
    conReviews: [],
  } : null);
  if (!main) return null;
  const siblings = features.filter(f => f.film.movieId !== main.movieId).slice(0, 2);
  const mainImage = leadArtwork ?? features.find(f => f.film.movieId === main.movieId)?.film.artwork ?? await fetchBackdrop(main.movieId);
  return (
    <section className={`rm-mosaic ${siblings.length === 2 ? 'rm-mosaic-pair' : siblings.length === 1 ? 'rm-mosaic-single' : 'rm-mosaic-full'}`} aria-label="Featured films">
      <Link href={`/movie/${main.movieId}`} className="rm-feature rm-picture-link">
        <ReviewArtwork src={mainImage} title={main.movieTitle} eager />
        <span className="rm-kicker">{KICKER[main.mode]}</span>
        <div className="rm-feature-copy">
          <div className="min-w-0">
            <h2>{main.headline ?? main.movieTitle}</h2>
            <span className="rm-feature-link">{main.reviewCount ? `See all ${main.reviewCount} scored ${main.reviewCount === 1 ? 'review' : 'reviews'}` : 'See film details'} ↗</span>
          </div>
          {main.reviewCount >= 5 && (
            <div className={`rm-feature-score ${main.pctPositive >= 60 ? 'rm-feature-score-positive' : ''}`}>
              <strong>{main.pctPositive}%</strong>
              <span>Recommend</span>
            </div>
          )}
        </div>
      </Link>
      {siblings.length > 0 && <div className="rm-feature-stack">
        {siblings.map(({ film, label }) => (
          <Link className="rm-feature-tile rm-picture-link" key={film.movieId} href={`/movie/${film.movieId}`}>
            <ReviewArtwork src={film.artwork} title={film.movieTitle} eager />
            <div className="rm-tile-copy">
              <span className="rm-tile-kicker">{label}</span>
              <h3>{film.movieTitle}</h3>
              {film.scoredCount >= 5 && <p>{Math.round(film.recCount / film.scoredCount * 100)}% recommend</p>}
            </div>
          </Link>
        ))}
      </div>}
    </section>
  );
}
