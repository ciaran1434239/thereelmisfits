import Link from 'next/link';
import { getHomeCharts } from '@/lib/data/critics-home';
import { getScoreTier } from '@/lib/utils/score-tier';
export const dynamic = 'force-dynamic';
export default async function ClashPage() {
  const { clash } = await getHomeCharts();
  return (
    <section className="mx-auto max-w-4xl px-5 py-10 text-white">
      <Link className="text-sm" href="/#clash">
        ← Back to the homepage
      </Link>
      <h1 className="mt-6 font-display text-5xl">Clash of the Critics</h1>
      <p className="mb-6 text-white/80">
        40–60% recommend · At least 5 scored reviews · All time
      </p>
      {clash.map((f) => (
        <Link
          className="flex items-center justify-between gap-5 py-3 hover:underline"
          key={f.id}
          href={`/movie/${f.id}`}
        >
          <strong>{f.title}</strong>
          <span className="shrink-0">
            {f.count} reviews ·{' '}
            <b
              className={
                getScoreTier(f.pct) === 'pass'
                  ? 'text-red-400'
                  : 'text-amber-400'
              }
            >
              {f.pct}% recommend
            </b>
          </span>
        </Link>
      ))}
      {!clash.length && <p>No qualifying movies yet.</p>}
    </section>
  );
}
