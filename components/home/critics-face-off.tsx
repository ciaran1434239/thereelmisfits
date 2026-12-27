import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { Avatar } from '@/components/home/avatar';
import { ReviewArtwork } from '@/components/home/review-artwork';
import { getReviewDigest, type ReviewDigest } from '@/lib/data/lead-story';
import { fetchBackdrop } from '@/lib/data/tmdb-poster';
import type { PosterFilm } from '@/lib/data/verdicts-feed';

function Take({ review, positive }: { review: ReviewDigest; positive: boolean }) {
  return (
    <div className="flex items-start gap-3">
      <Avatar name={review.creatorName} src={review.avatarUrl} size={44} />
      <div className="min-w-0">
        <p className="text-sm font-bold text-white">{review.creatorName}</p>
        <p className={positive ? 'mt-0.5 text-sm font-bold text-[#75e29c]' : 'mt-0.5 text-sm font-bold text-[#ff9090]'}>
          {positive ? 'Recommends' : 'Skips it'}
        </p>
        {review.snippet && <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#e4e4e4]">{review.snippet}</p>}
      </div>
    </div>
  );
}

export async function CriticsFaceOff({ films, excludeMovieIds }: { films: PosterFilm[]; excludeMovieIds: number[] }) {
  const eligible = films
    .filter(f => !excludeMovieIds.includes(f.movieId) && f.reviewCount >= 4 && f.pctPositive >= 30 && f.pctPositive <= 70)
    .sort((a, b) => Math.abs(a.pctPositive - 50) - Math.abs(b.pctPositive - 50) || b.reviewCount - a.reviewCount)
    .slice(0, 6);

  const digests = await Promise.all(eligible.map(async film => ({ film, digest: await getReviewDigest(film.movieId) })));
  const creatorKey = (review: ReviewDigest) => review.creatorHandle || review.creatorName;
  for (const { film, digest } of digests) {
    const pro = digest.proReviews.find(r => r.creatorName !== 'Unknown' && r.snippet && digest.conReviews.some(c => c.creatorName !== 'Unknown' && c.snippet && creatorKey(c) !== creatorKey(r)));
    const con = pro && digest.conReviews.find(r => r.creatorName !== 'Unknown' && r.snippet && creatorKey(r) !== creatorKey(pro));
    if (!pro || !con) continue;
    const image = await fetchBackdrop(film.movieId);
    return (
      <section data-keep-dark className="mt-10 border-y-4 border-[#D91420] bg-[#151515] text-white sm:mt-12">
        <div className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 sm:py-9 lg:px-8">
          <h2 className="mb-5 text-3xl font-black italic tracking-tight text-white sm:text-4xl">Nobody agrees<span className="text-[#ff5555]">.</span></h2>
          <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-10">
            <Link href={`/movie/${film.movieId}`} className="relative block aspect-video overflow-hidden rounded-sm bg-[#333]" aria-label={`Read reviews of ${film.movieTitle}`}>
              <ReviewArtwork src={image} title={film.movieTitle} />
            </Link>
            <div className="min-w-0">
              <Link href={`/movie/${film.movieId}`} className="text-2xl font-black leading-tight text-white hover:underline sm:text-3xl">{film.movieTitle}</Link>
              <div className="mt-4 grid gap-4 lg:grid-cols-2 lg:gap-6">
                <Take review={pro} positive />
                <div className="border-t border-[#444] pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0"><Take review={con} positive={false} /></div>
              </div>
              <Link href={`/movie/${film.movieId}`} className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-white underline decoration-[#ff5555] underline-offset-4 hover:text-[#ff9090]">See all verdicts <ArrowUpRight size={15} aria-hidden="true" /></Link>
            </div>
          </div>
        </div>
      </section>
    );
  }
  return null;
}
