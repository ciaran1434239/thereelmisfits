import { Suspense } from 'react';
import { LeadStoryBlock } from '@/components/home/lead-story-block';
import { CriticsFaceOff } from '@/components/home/critics-face-off';
import { VerdictFilterBar } from '@/components/home/verdict-filter-bar';
import { VerdictsWall } from '@/components/home/verdicts-wall';
import { PosterRail } from '@/components/home/poster-rail';
import { SectionTitle } from '@/components/home/section-title';
import { ChartsTrio } from '@/components/home/charts-trio';
import { getPosterRailFilms, getVerdictsFeed } from '@/lib/data/verdicts-feed';
import { getLeadStory } from '@/lib/data/lead-story';
import type { VerdictFilter } from '@/lib/data/verdicts-feed';

export const dynamic = 'force-dynamic';

const PAGE_WIDTH = 'mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8';
const FRESH_COUNT = 3;
const WALL_COUNT = 24;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const { filter = 'all' } = await searchParams;
  const safeFilter = (['all', 'recommend', 'skip'].includes(filter) || filter.startsWith('channel:'))
    ? (filter as VerdictFilter)
    : 'all';

  const [lead, popular] = await Promise.all([getLeadStory(), getPosterRailFilms(60)]);
  const exclude = lead ? [lead.movieId] : [];
  const latest = await getVerdictsFeed('all', FRESH_COUNT + WALL_COUNT, exclude);
  const fresh = latest.slice(0, FRESH_COUNT);
  const wall = safeFilter === 'all'
    ? latest.slice(FRESH_COUNT)
    : await getVerdictsFeed(safeFilter, WALL_COUNT, [...exclude, ...fresh.map(v => v.movieId)]);

  return (
    <div className="w-full pb-16 text-[#111]">
      <div className={PAGE_WIDTH + ' pt-6 sm:pt-8'}>
        <Suspense fallback={null}><LeadStoryBlock story={lead} /></Suspense>

        <Suspense fallback={null}>
          <PosterRail films={popular.filter(f => f.movieId !== lead?.movieId).slice(0, 6)} />
        </Suspense>

        {fresh.length > 0 && (
          <section className="mt-10 border-t border-[#ddd] pt-7 sm:mt-12">
            <SectionTitle title="Fresh verdicts" href="/reviews?sort=recent" hrefLabel="All reviews" />
            <div className="mt-4">
              <VerdictsWall items={fresh} featured />
            </div>
          </section>
        )}
      </div>

      <Suspense fallback={null}>
        <CriticsFaceOff films={popular} excludeMovieIds={[...exclude, ...fresh.map(v => v.movieId)]} />
      </Suspense>

      <div className={PAGE_WIDTH + ' mt-10 sm:mt-12'}>
        <Suspense fallback={null}><ChartsTrio embedded /></Suspense>

        <section className="mt-10 border-t border-[#ddd] pt-7 sm:mt-12">
          <SectionTitle
            title="Latest verdicts"
            href="/reviews"
            hrefLabel="Browse all"
            below={<Suspense><VerdictFilterBar currentFilter={safeFilter} /></Suspense>}
          />
          <div className="mt-5">
            <VerdictsWall items={wall} />
          </div>
        </section>
      </div>
    </div>
  );
}
