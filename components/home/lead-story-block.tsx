import Link from 'next/link';
import type { LeadStoryFilm, ReviewDigest } from '@/lib/data/lead-story';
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
    <div className="flex flex-col justify-between gap-3 border-t border-[#e5e5e5] pt-4">
      <p className="text-[15px] leading-relaxed line-clamp-4 text-[#333]">
        {review.snippet}
      </p>
      <div className="flex items-center gap-3">
        <Avatar name={review.creatorName} src={review.avatarUrl} size={36} />
        <span className="min-w-0 flex-1 text-sm font-bold text-[#111]">{review.creatorName}</span>
        <span className="shrink-0 text-xs font-bold" style={{ color: colour }}>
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

export async function LeadStoryBlock({ story, justIn }: { story: LeadStoryFilm | null; justIn: VerdictItem[] }) {
  const [films, leadImage, images] = await Promise.all([
    getPosterRailFilms(60),
    story ? fetchBackdrop(story.movieId) : Promise.resolve(null),
    Promise.all(justIn.map(v => v.youtubeVideoId && /^[A-Za-z0-9_-]{11}$/.test(v.youtubeVideoId) ? Promise.resolve(null) : fetchBackdrop(v.movieId))),
  ]);
  const argued = mostArgued(films, story?.movieId);
  const pro = story?.proReviews.find(r => r.snippet);
  const con = story?.conReviews.find(r => r.snippet);
  const href = story ? (`/movie/${story.movieId}` as any) : '#';
  const good = (story?.pctPositive ?? 0) >= 50;

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-6">
      {story && (
        <article>
          <div className="grid items-start gap-5 lg:grid-cols-[1.35fr_1fr] lg:gap-8">
            <Link href={href} className="group relative block overflow-hidden rounded-lg bg-[#eee]" aria-label={`Read reviews of ${story.movieTitle}`}>
              <div className="relative aspect-video">
                {leadImage ? <img src={leadImage} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" /> : <span className="absolute inset-0 grid place-items-center text-[#555]">{story.movieTitle}</span>}
              </div>
            </Link>
            <div className="flex h-full flex-col justify-center py-1">
              <p className="text-xs font-bold uppercase tracking-wider text-[#b91c22]">{KICKER[story.mode]}</p>
              <Link href={href} className="mt-2 hover:underline underline-offset-4">
                <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-[#111] sm:text-4xl">{story.headline ?? story.movieTitle}</h1>
              </Link>
              <div className="mt-5 flex items-center gap-3">
                <span className="text-5xl font-extrabold tracking-tighter tabular-nums" style={{ color: good ? GREEN : RED }}>{story.pctPositive}%</span>
                <div className="text-sm text-[#555]">
                  <p className="font-bold text-[#111]">Recommend it</p>
                  <p>{story.reviewCount} scored reviews</p>
                </div>
              </div>
              <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-[#C8201F]" aria-hidden="true">
                <div className="bg-[#16803A]" style={{ width: `${story.pctPositive}%` }} />
              </div>
              <Link href={href} className="mt-5 self-start rounded-md bg-[#111] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#333]">See the film verdict →</Link>
            </div>
          </div>

          {(pro || con) && (
            <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
              {pro && <Quote review={pro} side="pro" />}
              {con && <Quote review={con} side="con" />}
            </div>
          )}
        </article>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-8 mt-12">
        <div>
          <h2 className="border-b border-[#dedede] pb-3 text-2xl font-extrabold tracking-tight text-[#111] sm:text-3xl">Fresh verdicts</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-8 mt-6">
            {justIn.map((v, i) => <VerdictCard key={v.reviewId} item={v} image={images[i] ?? null} />)}
          </div>
        </div>

        {argued.length > 0 && (
          <aside className="self-start rounded-lg border border-[#dedede] p-5 text-[#111]">
            <h2 className="border-b-2 border-[#C8201F] pb-3 text-2xl font-extrabold tracking-tight text-[#111]">Nobody agrees</h2>
            <ol className="mt-3">
              {argued.map(f => (
                <li key={f.movieId} style={{ borderBottom: '1px solid #e5e5e5' }} className="last:border-b-0">
                  <Link href={`/movie/${f.movieId}` as any} className="group block py-4">
                    <h3 className="text-base font-bold text-[#111] group-hover:underline underline-offset-2">{f.movieTitle}</h3>
                    <div className="mt-2 flex h-2 overflow-hidden rounded-full" style={{ background: RED }} aria-hidden="true">
                      <div style={{ width: `${f.pctPositive}%`, background: '#2FBF5A' }} />
                    </div>
                    <p className="mt-2 text-[13px] font-medium text-[#555]">
                      <span className="font-bold text-[#111]">{f.pctPositive}%</span> recommend · {f.reviewCount} reviews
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
