import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { LeadStoryFilm, ReviewDigest } from '@/lib/data/lead-story';
import { getPosterRailFilms } from '@/lib/data/verdicts-feed';
import type { PosterFilm, VerdictItem } from '@/lib/data/verdicts-feed';
import { fetchBackdrop } from '@/lib/data/tmdb-poster';
import { VerdictCard } from '@/components/home/verdicts-wall';
import { Avatar } from '@/components/home/avatar';
import { SectionTitle } from '@/components/home/section-title';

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

function mostArgued(films: PosterFilm[], excludeId: number | undefined) {
  return films
    .filter(f => f.movieId !== excludeId && f.reviewCount >= 4 && f.pctPositive >= 30 && f.pctPositive <= 70)
    .sort((a, b) => Math.abs(a.pctPositive - 50) - Math.abs(b.pctPositive - 50) || b.reviewCount - a.reviewCount)
    .slice(0, 5);
}

export async function LeadStoryBlock({ story, justIn }: { story: LeadStoryFilm | null; justIn: VerdictItem[] }) {
  const [films, leadImage, images] = await Promise.all([
    getPosterRailFilms(60),
    story ? fetchBackdrop(story.movieId) : Promise.resolve(null),
    Promise.all(justIn.map(v => v.youtubeVideoId && /^[A-Za-z0-9_-]{11}$/.test(v.youtubeVideoId) ? Promise.resolve(null) : fetchBackdrop(v.movieId))),
  ]);
  const argued = mostArgued(films, story?.movieId);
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
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
      {story && (
        <section className="pt-6 sm:pt-8" aria-label="Featured film">
          <article className="grid items-start gap-5 md:grid-cols-[0.92fr_1.08fr] lg:gap-8">
            <Link href={`/movie/${story.movieId}`} className="group relative block overflow-hidden rounded-sm bg-[#eee]" aria-label={`Read reviews of ${story.movieTitle}`}>
              <div className="relative aspect-video">
                {leadImage ? <img src={leadImage} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" /> : <span className="absolute inset-0 grid place-items-center text-[#555]">{story.movieTitle}</span>}
              </div>
              <span className="absolute bottom-3 left-3 -rotate-2 bg-[#D91420] px-3 py-1 text-sm font-black italic uppercase tracking-tight text-white">{KICKER[story.mode]}</span>
            </Link>
            <div className="min-w-0">
              <Link href={`/movie/${story.movieId}`} className="block hover:underline underline-offset-4">
                <h2 className="text-2xl font-black leading-[1.05] tracking-tight text-[#111] lg:text-[2.1rem]">{story.headline ?? story.movieTitle}</h2>
              </Link>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                {story.reviewCount > 0 ? (
                  <span className="-rotate-3 text-[3.55rem] font-black italic leading-none tracking-[-0.09em] tabular-nums sm:text-[4.25rem]" style={{ color: story.pctPositive >= 50 ? GREEN : RED }}>{story.pctPositive}%</span>
                ) : <span className="text-2xl font-bold text-[#555]">Unscored</span>}
                <div className="text-sm leading-snug text-[#555]">
                  {story.reviewCount > 0 && <p className="font-bold text-[#111]">recommend it</p>}
                  <p>{story.reviewCount} scored {story.reviewCount === 1 ? 'review' : 'reviews'}</p>
                  <Link href={`/movie/${story.movieId}`} className="mt-1 inline-flex items-center gap-1 font-bold text-[#b91c22] hover:underline">All verdicts <ArrowUpRight size={14} aria-hidden="true" /></Link>
                </div>
              </div>
              {takes.length > 0 && (
                <div className="mt-4 space-y-3 border-t border-[#e5e5e5] pt-3">
                  {takes.map(({ review, side }) => <ReviewTake key={review.creatorHandle || review.creatorName} review={review} side={side} />)}
                </div>
              )}
            </div>
          </article>
        </section>
      )}

      {justIn.length > 0 && (
        <section className="mt-8 sm:mt-10">
          <SectionTitle title="Fresh verdicts" />
          <div className="mt-5 grid items-start gap-6 md:grid-cols-[1fr_1.1fr] lg:gap-10">
            <VerdictCard item={justIn[0]!} image={images[0] ?? null} />
            {justIn.length > 1 && (
              <div className="flex flex-col gap-4">
                {justIn.slice(1).map((v, i) => <VerdictCard key={v.reviewId} item={v} image={images[i + 1] ?? null} compact />)}
              </div>
            )}
          </div>
        </section>
      )}

      {argued.length > 0 && (
        <section className="mt-10 sm:mt-12">
          <SectionTitle title="Nobody agrees" />
          <ol className="mt-4 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2 sm:gap-6">
            {argued.map(f => (
              <li key={f.movieId} className="min-w-[155px] flex-1 snap-start border-l border-[#dedede] pl-4 first:border-l-0 first:pl-0">
                <Link href={`/movie/${f.movieId}`} className="group block">
                  <div className="flex items-baseline gap-1.5 whitespace-nowrap text-xl font-black italic tabular-nums tracking-tight">
                    <span style={{ color: GREEN }}>{f.pctPositive}%</span>
                    <span className="text-sm not-italic text-[#888]">/</span>
                    <span style={{ color: RED }}>{100 - f.pctPositive}%</span>
                  </div>
                  <p className="mb-2 text-[11px] font-medium text-[#555]">Recommend / Skip</p>
                  <h3 className="text-sm font-bold leading-snug text-[#111] group-hover:underline underline-offset-2">{f.movieTitle}</h3>
                  <p className="mt-1 text-xs text-[#555]">{f.reviewCount} reviews</p>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
