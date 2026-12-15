import Link from 'next/link';
import { getLeadStory } from '@/lib/data/lead-story';
import type { ReviewDigest } from '@/lib/data/lead-story';
import { getPosterRailFilms } from '@/lib/data/verdicts-feed';
import type { PosterFilm, VerdictItem } from '@/lib/data/verdicts-feed';
import { fetchBackdrop } from '@/lib/data/tmdb-poster';
import { formatDate, quoteOf } from '@/components/home/verdicts-wall';

const HEADLINE = 'var(--font-headline), Georgia, serif';
const GREEN = '#16803A';
const RED = '#C8201F';

const KICKER: Record<string, string> = {
  pinned:    "Editor's pick",
  release:   'The big release',
  fight:     'Critics divided',
  consensus: 'Everyone is talking about',
};

const LABEL = 'text-[11px] font-bold uppercase tracking-[0.14em]';

function ColumnHead({ children }: { children: string }) {
  return <h2 className={`${LABEL} pb-2`} style={{ borderBottom: '3px solid #111', color: '#111' }}>{children}</h2>;
}

function Still({ src, ratio }: { src: string | null; ratio: string }) {
  return (
    <div className="relative overflow-hidden" style={{ aspectRatio: ratio, background: '#E8E8E8' }}>
      {src && <img src={src} alt="" className="absolute inset-0 w-full h-full object-cover" />}
    </div>
  );
}

function Quote({ review, side }: { review: ReviewDigest; side: 'pro' | 'con' }) {
  return (
    <div className="pt-3" style={{ borderTop: `3px solid ${side === 'pro' ? GREEN : RED}` }}>
      <p className="italic text-[17px] leading-snug line-clamp-4" style={{ fontFamily: HEADLINE, color: '#222' }}>
        &ldquo;{review.snippet}&rdquo;
      </p>
      <p className={`mt-2 ${LABEL}`} style={{ color: '#111' }}>
        <span style={{ color: side === 'pro' ? GREEN : RED }}>{side === 'pro' ? 'Recommends' : 'Skips it'}</span> · {review.creatorName}
      </p>
    </div>
  );
}

/** Films with enough reviews to count, split between 30% and 70%, closest to 50/50 first. */
function mostArgued(films: PosterFilm[], excludeId: number | undefined) {
  return films
    .filter(f => f.movieId !== excludeId && f.reviewCount >= 4 && f.pctPositive >= 30 && f.pctPositive <= 70)
    .sort((a, b) => Math.abs(a.pctPositive - 50) - Math.abs(b.pctPositive - 50) || b.reviewCount - a.reviewCount)
    .slice(0, 6);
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

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-8">
      {/* Lead comes first on mobile, sits in the middle on desktop. */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1fr_2.2fr_1fr] gap-y-12">
        {story && (
          <article className="md:col-span-2 lg:col-span-1 lg:order-2 lg:px-6 lg:border-x lg:border-[#111]">
            <Link href={href} className="block"><Still src={leadImage ?? null} ratio="16/10" /></Link>

            <p className={`mt-5 ${LABEL}`} style={{ color: RED }}>{KICKER[story.mode] ?? ''}</p>
            <Link href={href}>
              <h1
                className="mt-2 hover:underline decoration-2 underline-offset-4"
                style={{ fontFamily: HEADLINE, fontWeight: 900, fontSize: 'clamp(2.5rem, 4.4vw, 3.75rem)', lineHeight: 0.98, letterSpacing: '-0.025em', color: '#111' }}
              >
                {story.headline ?? story.movieTitle}
              </h1>
            </Link>

            <Link href={href} className="group mt-5 flex items-center gap-4 py-4" style={{ borderTop: '1px solid #111', borderBottom: '1px solid #111' }}>
              <span style={{ fontFamily: HEADLINE, fontWeight: 900, fontSize: '3.75rem', lineHeight: 1, letterSpacing: '-0.03em', color: story.pctPositive >= 50 ? GREEN : RED }}>
                {story.pctPositive}%
              </span>
              <span className="text-[14px] leading-snug" style={{ color: '#111' }}>
                of {story.reviewCount} YouTube critics recommend it
                <span className={`block mt-1 ${LABEL} group-hover:underline underline-offset-4`} style={{ color: RED }}>Read the verdicts &rarr;</span>
              </span>
            </Link>

            {(pro || con) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-5">
                {pro && <Quote review={pro} side="pro" />}
                {con && <Quote review={con} side="con" />}
              </div>
            )}
          </article>
        )}

        <div className="md:pr-6 lg:order-1">
          <ColumnHead>Fresh verdicts</ColumnHead>
          {justIn.map((v, i) => {
            const quote = quoteOf(v, 90);
            return (
              <Link key={v.reviewId} href={`/movie/${v.movieId}` as any} className="group block py-4" style={{ borderBottom: '1px solid #D8D8D8' }}>
                {i === 0 && <div className="mb-3"><Still src={images[i] ?? null} ratio="16/9" /></div>}
                <p className={LABEL} style={{ color: v.recommend ? GREEN : RED }}>{v.recommend ? 'Recommends' : 'Skips it'}</p>
                <h3 className="mt-1 group-hover:underline underline-offset-2" style={{ fontFamily: HEADLINE, fontWeight: 900, fontSize: '1.35rem', lineHeight: 1.08, letterSpacing: '-0.015em', color: '#111' }}>
                  {v.movieTitle}
                </h3>
                {quote && <p className="mt-1 italic text-[14px] leading-snug line-clamp-2" style={{ fontFamily: HEADLINE, color: '#333' }}>&ldquo;{quote}&rdquo;</p>}
                <p className="mt-1.5 text-[12px]" style={{ color: '#666' }}>{v.creatorName} · {formatDate(v.postedAt)}</p>
              </Link>
            );
          })}
        </div>

        {argued.length > 0 && (
          <div className="md:pl-6 lg:order-3">
            <ColumnHead>Nobody agrees</ColumnHead>
            <ol>
              {argued.map(f => (
                <li key={f.movieId} style={{ borderBottom: '1px solid #D8D8D8' }}>
                  <Link href={`/movie/${f.movieId}` as any} className="group block py-4">
                    <h3 className="group-hover:underline underline-offset-2" style={{ fontFamily: HEADLINE, fontWeight: 900, fontSize: '1.2rem', lineHeight: 1.1, letterSpacing: '-0.015em', color: '#111' }}>
                      {f.movieTitle}
                    </h3>
                    <div className="mt-2 flex h-[6px]" style={{ background: RED }} aria-hidden="true">
                      <div style={{ width: `${f.pctPositive}%`, background: GREEN }} />
                    </div>
                    <p className="mt-1.5 text-[12px]" style={{ color: '#555' }}>
                      <span className="font-bold" style={{ color: '#111' }}>{f.pctPositive}%</span> recommend · {f.reviewCount} reviews
                    </p>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
