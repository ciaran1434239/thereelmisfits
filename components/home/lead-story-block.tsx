import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { LeadStoryFilm, ReviewDigest } from '@/lib/data/lead-story';
import { fetchBackdrop } from '@/lib/data/tmdb-poster';
import { Avatar } from '@/components/home/avatar';

const GREEN = '#16733B';
const RED = '#C8201F';
const KICKER: Record<LeadStoryFilm['mode'], string> = {
  pinned: "Editor's pick",
  release: 'The big release',
  fight: 'Critics divided',
  consensus: 'Everyone is talking about',
};

function ReviewTake({ review, side }: { review: ReviewDigest; side: 'pro' | 'con' }) {
  return (
    <div className="flex items-start gap-3">
      <Avatar name={review.creatorName} src={review.avatarUrl} size={34} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-sm font-bold text-[#111]">{review.creatorName}</span>
          <span className="text-xs font-bold" style={{ color: side === 'pro' ? GREEN : RED }}>{side === 'pro' ? 'Recommends' : 'Skips it'}</span>
        </div>
        {review.snippet && <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[#444]">{review.snippet}</p>}
      </div>
    </div>
  );
}

export async function LeadStoryBlock({ story }: { story: LeadStoryFilm | null }) {
  if (!story) return null;
  const leadImage = await fetchBackdrop(story.movieId);
  // Give both sides space when they exist; if the film is unanimous, show two different creators.
  const pro = story?.proReviews ?? [];
  const con = story?.conReviews ?? [];
  const candidates = [
    ...(pro[0] ? [{ review: pro[0], side: 'pro' as const }] : []),
    ...(con[0] ? [{ review: con[0], side: 'con' as const }] : []),
    ...pro.slice(1).map(review => ({ review, side: 'pro' as const })),
    ...con.slice(1).map(review => ({ review, side: 'con' as const })),
  ];
  const seen = new Set<string>();
  const takes = candidates.filter(({ review }) => {
    const key = review.creatorHandle || review.creatorName;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 2);

  return (
    <section aria-label="Featured film">
          <article className="grid items-center gap-6 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-10">
            <Link href={`/movie/${story.movieId}`} className="group relative block overflow-hidden rounded-sm bg-[#eee]" aria-label={`Read reviews of ${story.movieTitle}`}>
              <div className="relative aspect-video">
                {leadImage ? <img src={leadImage} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" /> : <span className="absolute inset-0 grid place-items-center text-[#555]">{story.movieTitle}</span>}
              </div>
              <span className="absolute bottom-3 left-3 -rotate-2 bg-[#D91420] px-3 py-1 text-sm font-black italic uppercase tracking-tight text-white">{KICKER[story.mode]}</span>
            </Link>
            <div className="min-w-0">
              <Link href={`/movie/${story.movieId}`} className="block hover:underline underline-offset-4">
                <h2 className="text-2xl font-black leading-[1.05] tracking-tight text-[#111] lg:text-[clamp(2rem,3vw,3rem)]">{story.headline ?? story.movieTitle}</h2>
              </Link>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                {story.reviewCount >= 5 ? (
                  <span className="-rotate-3 text-[3.55rem] font-black italic leading-none tracking-[-0.09em] tabular-nums sm:text-[4.25rem]" style={{ color: story.pctPositive >= 50 ? GREEN : RED }}>{story.pctPositive}%</span>
                ) : <span className="text-2xl font-bold text-[#555]">Unscored</span>}
                <div className="text-sm leading-snug text-[#555]">
                  {story.reviewCount >= 5 && <p className="font-bold text-[#111]">recommend it</p>}
                  <p>{story.reviewCount} scored {story.reviewCount === 1 ? 'review' : 'reviews'}</p>
                </div>
              </div>
              {takes.length > 0 && (
                <div className="mt-4 space-y-2 border-t border-[#e5e5e5] pt-3">
                  {takes.map(({ review, side }) => <ReviewTake key={review.creatorHandle || review.creatorName} review={review} side={side} />)}
                </div>
              )}
              <Link href={`/movie/${story.movieId}`} className="mt-5 inline-flex items-center gap-2 rounded-sm bg-[#111] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#C8201F]">All verdicts <ArrowUpRight size={14} aria-hidden="true" /></Link>
            </div>
          </article>
    </section>
  );
}
