import Link from 'next/link';
import { getLeadStory } from '@/lib/data/lead-story';
import type { ReviewDigest } from '@/lib/data/lead-story';
import { getPosterRailFilms } from '@/lib/data/verdicts-feed';
import type { PosterFilm, VerdictItem } from '@/lib/data/verdicts-feed';
import { fetchBackdrop } from '@/lib/data/tmdb-poster';
import { VerdictCard } from '@/components/home/verdicts-wall';
import { Avatar } from '@/components/home/avatar';

const GREEN = '#16803A';
const RED = '#C8201F';

const KICKER: Record<string, string> = {
  pinned:    "Editor's pick",
  release:   'The big release',
  fight:     'Critics divided',
  consensus: 'Everyone is talking about',
};

function Quote({ review, side }: { review: ReviewDigest; side: 'pro' | 'con' }) {
  const colour = side === 'pro' ? GREEN : RED;
  return (
    <div className="p-5 sm:p-6 flex flex-col justify-between gap-5" style={{ background: '#F2F2F2', borderLeft: `12px solid ${colour}` }}>
      <p className="text-[19px] sm:text-[21px] font-semibold leading-snug line-clamp-4" style={{ color: '#111' }}>
        &ldquo;{review.snippet}&rdquo;
      </p>
      <div className="flex items-center gap-3">
        <Avatar name={review.creatorName} src={review.avatarUrl} size={36} />
        <span className="font-display text-[1.5rem] leading-none uppercase" style={{ color: '#111' }}>{review.creatorName}</span>
        <span className="ml-auto font-display text-[1.25rem] leading-none uppercase px-2 py-1 text-white" style={{ background: colour }}>
          {side === 'pro' ? 'Recommends' : 'Skips it'}
        </span>
      </div>
    </div>
  );
}

/** Films with enough reviews to count, split between 30% and 70%, closest to 50/50 first. */
function mostArgued(films: PosterFilm[], excludeId: number | undefined) {
  return films
    .filter(f => f.movieId !== excludeId && f.reviewCount >= 4 && f.pctPositive >= 30 && f.pctPositive <= 70)
    .sort((a, b) => Math.abs(a.pctPositive - 50) - Math.abs(b.pctPositive - 50) || b.reviewCount - a.reviewCount)
    .slice(0, 5);
}

export async function LeadStoryBlock({ justIn }: { justIn: VerdictItem[] }) {
  const [story, films] = await Promise.all([getLeadStory(), getPosterRailFilms(60)]);
  const [leadImage, ...images] = await Promise.all(
    [story?.movieId, ...justIn.map(v => v.movieId)].map(id => (id ? fetchBackdrop(id) : null)),
  );
  const argued = mostArgued(films, story?.movieId);
  const pro = story?.proReviews.find(r => r.snippet);
  const con = story?.conReviews.find(r => r.snippet);
  const href = story ? (`/movie/${story.movieId}` as any) : '#';
  const good = (story?.pctPositive ?? 0) >= 50;

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-6">
      {story && (
        <article>
          <Link href={href} className="group relative block overflow-hidden" style={{ background: '#222' }}>
            <div className="relative aspect-[4/3] sm:aspect-[21/9]">
              {leadImage && <img src={leadImage} alt="" className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" />}
            </div>
            <span className="absolute top-0 left-0 font-display text-[1.5rem] sm:text-[1.9rem] leading-none uppercase text-white px-4 py-2" style={{ background: RED }}>
              {KICKER[story.mode] ?? ''}
            </span>
          </Link>

          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto]" style={{ background: '#111' }}>
            <Link href={href} className="p-5 sm:p-8 flex items-center">
              <h1 className="font-display uppercase text-white hover:underline decoration-[6px] underline-offset-[6px]" style={{ fontSize: 'clamp(3.5rem, 9vw, 8rem)', lineHeight: 0.88 }}>
                {story.headline ?? story.movieTitle}
              </h1>
            </Link>
            <Link href={href} className="flex md:flex-col items-center justify-center gap-4 md:gap-1 px-8 py-5 md:py-6 md:min-w-[280px] text-white" style={{ background: good ? GREEN : RED }}>
              <span className="font-display leading-[0.85]" style={{ fontSize: 'clamp(4.5rem, 9vw, 8rem)' }}>{story.pctPositive}%</span>
              <span className="font-display text-[1.4rem] sm:text-[1.7rem] leading-[1] uppercase md:text-center">
                of {story.reviewCount} YouTubers<br />recommend it
              </span>
            </Link>
          </div>

          {(pro || con) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              {pro && <Quote review={pro} side="pro" />}
              {con && <Quote review={con} side="con" />}
            </div>
          )}
        </article>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-10 mt-16">
        <div>
          <h2 className="font-display uppercase pb-1" style={{ fontSize: '3rem', lineHeight: 1, color: '#111', borderBottom: '8px solid #111' }}>Fresh verdicts</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-10 mt-6">
            {justIn.map((v, i) => <VerdictCard key={v.reviewId} item={v} image={images[i] ?? null} />)}
          </div>
        </div>

        {argued.length > 0 && (
          <aside className="self-start p-6 text-white" style={{ background: '#111' }}>
            <h2 className="font-display uppercase pb-1" style={{ fontSize: '3rem', lineHeight: 1, borderBottom: `8px solid ${RED}` }}>Nobody agrees</h2>
            <ol className="mt-3">
              {argued.map(f => (
                <li key={f.movieId} style={{ borderBottom: '2px solid #333' }} className="last:border-b-0">
                  <Link href={`/movie/${f.movieId}` as any} className="group block py-4">
                    <h3 className="font-display uppercase group-hover:underline decoration-4 underline-offset-4" style={{ fontSize: '2rem', lineHeight: 0.95 }}>{f.movieTitle}</h3>
                    <div className="mt-2 flex h-[12px]" style={{ background: RED }} aria-hidden="true">
                      <div style={{ width: `${f.pctPositive}%`, background: '#2FBF5A' }} />
                    </div>
                    <p className="mt-2 text-[13px] font-semibold text-white/70">
                      <span className="text-white">{f.pctPositive}%</span> recommend · {f.reviewCount} reviews
                    </p>
                  </Link>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>
    </section>
  );
}
