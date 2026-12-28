import Link from 'next/link';
import { getBoxOffice, getStreaming, getComingSoon, type ChartRow } from '@/components/home/charts-trio';
import type { PosterFilm } from '@/lib/data/verdicts-feed';
import { HomePoll } from '@/components/home/home-poll';

function RankedList({ title, caption, rows, more }: { title: string; caption: string; rows: ChartRow[]; more?: { href: string; label: string } }) {
  if (!rows.length) return null;
  return (
    <section className="rm-ranked">
      <h3>{title}</h3>
      <p className="rm-chart-caption">{caption}</p>
      <ol>
        {rows.map(row => (
          <li key={row.rank + '-' + row.title}>
            <Link href={row.href}>
              <span className="rm-rank" aria-hidden="true">{row.rank}</span>
              <span className="rm-rank-title">{row.title}{row.note && <small>{row.note}</small>}</span>
              {row.value && <strong className="rm-rank-value">{row.value}</strong>}
            </Link>
          </li>
        ))}
      </ol>
      {more && <Link className="rm-more" href={more.href}>{more.label} →</Link>}
    </section>
  );
}

function Clash({ films }: { films: PosterFilm[] }) {
  if (!films.length) return null;
  return (
    <section className="rm-clash">
      <div className="rm-clash-head">
        <img src="/brand/critic-clash.webp" width={760} height={253} alt="" loading="lazy" />
        <h2>Clash<span>of the</span>Critics</h2>
      </div>
      <p className="rm-clash-subtitle">Films that divide the critics</p>
      <p className="rm-chart-caption">Last 30 days · 4+ scored reviews</p>
      <div className="rm-clash-legend"><span>Recommend</span><span>Skip it</span></div>
      <ul>
        {films.map(f => (
          <li key={f.movieId}>
            <Link href={`/movie/${f.movieId}`}>
              <div className="rm-split-title"><strong>{f.movieTitle}</strong><span>{f.pctPositive}%</span></div>
              <div className="rm-split-bar" role="img" aria-label={`${f.pctPositive}% recommend; ${100 - f.pctPositive}% skip it`}>
                <span style={{ width: f.pctPositive + '%' }} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export async function FilmChartRail({ popular }: { popular: PosterFilm[] }) {
  const [box, streaming, coming] = await Promise.all([getBoxOffice(), getStreaming(), getComingSoon()]);
  const best = popular.filter(f => f.reviewCount >= 4).sort((a,b) => b.pctPositive - a.pctPositive || b.reviewCount - a.reviewCount).slice(0, 5);
  const divided = popular.filter(f => f.reviewCount >= 4 && f.pctPositive >= 30 && f.pctPositive <= 70)
    .sort((a,b) => Math.abs(a.pctPositive - 50) - Math.abs(b.pctPositive - 50) || b.reviewCount - a.reviewCount).slice(0, 4);
  const rows = (films: PosterFilm[], value: (f: PosterFilm) => string): ChartRow[] => films.map((f,i) => ({
    rank: i+1, title: f.movieTitle, href: `/movie/${f.movieId}`, value: value(f),
  }));
  return (
    <aside className="rm-rail" aria-label="Film charts and audience voting">
      <div className="rm-chart-heading">
        <h2>Film <span>charts</span></h2>
        <img src="/brand/chart-nerd.webp" width={520} height={347} alt="" loading="lazy" />
      </div>
      <RankedList title="Most reviewed" caption="Scored reviews · last 30 days" rows={rows(popular.slice(0,5), f => String(f.reviewCount))} />
      <RankedList title="Best reviewed" caption="Recommend · last 30 days · 4+ scored reviews" rows={rows(best, f => f.pctPositive + '%')} />
      <Clash films={divided} />
      <HomePoll />
      <RankedList title="Box office" caption={box.caption} rows={box.rows} more={{href:'/box-office',label:'Full box office'}} />
      <RankedList title="Popular on streaming" caption="TMDB popularity · US subscriptions" rows={streaming} />
      <RankedList title="Coming soon" caption="Upcoming US cinema releases" rows={coming} />
      <Link href="/ranked" className="rm-more">Explore rankings →</Link>
    </aside>
  );
}
