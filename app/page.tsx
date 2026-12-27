import { Suspense }           from 'react';
import { LeadStoryBlock }     from '@/components/home/lead-story-block';
import { VerdictFilterBar }   from '@/components/home/verdict-filter-bar';
import { VerdictsWall }       from '@/components/home/verdicts-wall';
import { PosterRail }         from '@/components/home/poster-rail';
import { SectionTitle }       from '@/components/home/section-title';
import { ChartsTrio }         from '@/components/home/charts-trio';
import { getVerdictsFeed }    from '@/lib/data/verdicts-feed';
import { getLeadStory }       from '@/lib/data/lead-story';
import type { VerdictFilter } from '@/lib/data/verdicts-feed';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const { filter = 'all' } = await searchParams;
  const safeFilter = (['all', 'recommend', 'skip'].includes(filter) || filter.startsWith('channel:'))
    ? (filter as VerdictFilter)
    : 'all';

  const lead = await getLeadStory();
  const exclude = lead ? [lead.movieId] : [];

  const [latest, filtered] = await Promise.all([
    getVerdictsFeed('all', 12, exclude),
    safeFilter === 'all' ? Promise.resolve(null) : getVerdictsFeed(safeFilter, 12, exclude),
  ]);
  const justIn = latest.slice(0, 4);
  const wall   = filtered ?? latest.slice(4);

  return (
    <div className="w-full pb-20 text-[#111]">
      <LeadStoryBlock story={lead} justIn={justIn} />

      <Suspense fallback={null}>
        <PosterRail />
      </Suspense>

       <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-12 sm:pt-16">
        <SectionTitle
          title="Latest verdicts"
          href="/reviews"
          hrefLabel="Browse all"
          below={
            <Suspense>
              <VerdictFilterBar currentFilter={safeFilter} />
            </Suspense>
          }
        />
        <div className="mt-6">
          <VerdictsWall items={wall} />
        </div>
      </section>

      <details className="mx-auto mt-12 max-w-[1200px] px-4 sm:px-6">
        <summary className="cursor-pointer border-y border-[#e5e5e5] py-4 text-lg font-bold text-[#111] hover:text-[#C8201F]">Film charts</summary>
        <Suspense fallback={null}>
          <ChartsTrio embedded />
        </Suspense>
      </details>
    </div>
  );
}
