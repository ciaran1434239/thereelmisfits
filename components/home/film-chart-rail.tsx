import Link from 'next/link';
import type { Film } from '@/lib/data/home-rules';
import { getScoreTier } from '@/lib/utils/score-tier';

export function Chart({
  films,
  best = false,
}: {
  films: Film[];
  best?: boolean;
}) {
  if (!films.length) return null;
  return (
    <section className={'chart-group ' + (best ? 'best-chart' : '')}>
      <h3>{best ? 'Best reviewed' : 'Most reviewed'}</h3>
      <p>
        {best
          ? 'Last 90 days · 70%+ · At least 5 scored reviews'
          : 'Last 30 days · scored reviews'}
      </p>
      <ol className="chart-list">
        {films.map((f, i) => (
          <li className="chart-item" key={f.id}>
            <Link href={`/movie/${f.id}`}>
              <span className="rank">{i + 1}</span>
              <span className="chart-title">{f.title}</span>
              <span className="chart-result">
                <strong
                  className={
                    'chart-value ' + (best ? getScoreTier(f.recentPct) : '')
                  }
                >
                  {best ? f.recentPct + '%' : f.month}
                </strong>
                {best && (
                  <span className="chart-count">{f.recentCount} reviews</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
