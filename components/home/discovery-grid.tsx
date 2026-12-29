import Link from 'next/link';
import { Avatar } from '@/components/home/avatar';
import { ReviewArtwork } from '@/components/home/review-artwork';
import type { DiscoveryFilm } from '@/lib/data/home-discovery';

export function MovieReviewGrid({ films, showCritics = true }: { films: DiscoveryFilm[]; showCritics?: boolean }) {
  return (
    <div className={`rm-film-grid ${films.length === 2 ? 'rm-film-grid-pair' : ''}`}>
      {films.map(film => {
        const videoId = film.youtubeVideoId && /^[A-Za-z0-9_-]{11}$/.test(film.youtubeVideoId) ? film.youtubeVideoId : null;
        const pct = film.scoredCount >= 5 ? Math.round(film.recCount / film.scoredCount * 100) : null;
        return (
          <article className="rm-movie" key={film.movieId}>
            <Link href={`/movie/${film.movieId}`} className="rm-movie-image" aria-label={`Read reviews of ${film.movieTitle}`}>
              <ReviewArtwork src={film.artwork} title={film.movieTitle} />
            </Link>
            <Link href={`/movie/${film.movieId}`} className="rm-movie-name"><h3>{film.movieTitle}</h3></Link>
            {showCritics ? (
              <div className="rm-byline">
                <Avatar name={film.creatorName} src={film.creatorAvatarUrl} size={24} />
                <div className="rm-byline-text">
                  {videoId ? (
                    <a className="rm-creator" href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${film.creatorName}'s review of ${film.movieTitle}`}>{film.creatorName}</a>
                  ) : <span className="rm-creator">{film.creatorName}</span>}
                  <span className={`rm-verdict ${film.recommend ? 'rm-positive' : 'rm-negative'}`}>{film.recommend ? 'Recommends' : 'Skips it'}</span>
                </div>
              </div>
            ) : pct !== null && <span className={`rm-aggregate ${pct >= 60 ? 'rm-positive' : pct < 50 ? 'rm-negative' : ''}`}>{pct}% recommend</span>}
          </article>
        );
      })}
    </div>
  );
}
