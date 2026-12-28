import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { SectionTitle } from '@/components/home/section-title';

const TMDB_KEY = process.env.TMDB_API_KEY;

export interface ChartRow {
  rank: number;
  title: string;
  href: any;
  value?: string;
  note?: string;
}

async function tmdb(path: string) {
  if (!TMDB_KEY) return null;
  const sep = path.includes('?') ? '&' : '?';
  return fetch(`https://api.themoviedb.org/3/${path}${sep}api_key=${TMDB_KEY}&language=en-US`, { next: { revalidate: 3600 } })
    .then(r => (r.ok ? r.json() : null)).catch(() => null);
}

function fmtMoney(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n}`;
}

export async function getBoxOffice(): Promise<{ rows: ChartRow[]; caption: string }> {
  const { data: latest } = await supabase.from('box_office').select('week_of').order('week_of', { ascending: false }).limit(1).single();
  if (!latest) return { rows: [], caption: '' };
  const { data } = await supabase
    .from('box_office').select('*')
    .eq('week_of', latest.week_of).eq('region', 'domestic')
    .order('rank', { ascending: true }).limit(5);
  const caption = `US weekend of ${new Date(latest.week_of).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
  return {
    caption,
    rows: (data ?? []).map((r: any) => ({
      rank: r.rank,
      title: r.title,
      href: '/box-office',
      value: r.weekend_gross ? fmtMoney(r.weekend_gross) : undefined,
      note: r.weeks_in_release ? `Week ${r.weeks_in_release}` : undefined,
    })),
  };
}

export async function getStreaming(): Promise<ChartRow[]> {
  const since = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
  const d = await tmdb(`discover/movie?watch_region=US&with_watch_monetization_types=flatrate&sort_by=popularity.desc&primary_release_date.gte=${since}&with_original_language=en`);
  return ((d?.results ?? []) as any[]).slice(0, 5).map((m, i) => ({
    rank: i + 1,
    title: m.title,
    href: `/movie/${m.id}`,
    note: m.release_date?.slice(0, 4),
  }));
}

export async function getComingSoon(): Promise<ChartRow[]> {
  const today = new Date().toISOString().slice(0, 10);
  const limit = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const [p1, p2] = await Promise.all([tmdb('movie/upcoming?region=US&page=1'), tmdb('movie/upcoming?region=US&page=2')]);
  const all = [...(p1?.results ?? []), ...(p2?.results ?? [])] as any[];
  return [...new Map(all.map(m => [m.id, m])).values()]
    .filter(m => m.poster_path && m.release_date > today && m.release_date <= limit)
    .sort((a, b) => a.release_date.localeCompare(b.release_date))
    .slice(0, 5)
    .map((m, i) => ({
      rank: i + 1,
      title: m.title,
      href: `/movie/${m.id}`,
      value: new Date(m.release_date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
    }));
}

function Chart({ title, caption, rows, more }: { title: string; caption: string; rows: ChartRow[]; more?: { href: any; label: string } }) {
  return (
    <div>
      <div className="border-b border-[#ccc] pb-3 text-[#111]">
        <h3 className="text-xl font-bold tracking-tight text-[#111]">{title}</h3>
        <p className="mt-1 text-xs font-medium text-[#666]">{caption}</p>
      </div>

      <ol>
        {rows.map(r => (
          <li key={`${r.rank}-${r.title}`} style={{ borderBottom: '1px solid #e5e5e5' }}>
            <Link href={r.href} className="group flex min-h-[64px] items-center gap-3 py-2">
              <span className="w-6 shrink-0 text-lg font-bold tabular-nums" style={{ color: r.rank === 1 ? '#C8201F' : '#777' }}>{r.rank}</span>
              <span className="flex-1 min-w-0">
                <span className="block group-hover:underline underline-offset-2 text-[16px] font-bold leading-tight" style={{ color: '#111' }}>{r.title}</span>
                {r.note && <span className="block uppercase text-[12px] font-bold tracking-[0.08em]" style={{ color: '#666' }}>{r.note}</span>}
              </span>
              {r.value && <span className="shrink-0 text-sm font-bold tabular-nums text-[#111]">{r.value}</span>}
            </Link>
          </li>
        ))}
      </ol>

      <div className="mt-4 h-5">
        {more && (
          <Link href={more.href} className="text-sm font-bold hover:underline underline-offset-2" style={{ color: '#C8201F' }}>
            {more.label} &rarr;
          </Link>
        )}
      </div>
    </div>
  );
}

export async function ChartsTrio({ embedded = false }: { embedded?: boolean } = {}) {
  const [box, streaming, coming] = await Promise.all([getBoxOffice(), getStreaming(), getComingSoon()]);
  if (!box.rows.length && !streaming.length && !coming.length) return null;

  return (
    <section className={embedded ? "w-full" : "max-w-[1200px] mx-auto px-4 sm:px-6 pt-12 sm:pt-16"}>
      <SectionTitle title="Film charts" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-x-8 gap-y-8 border-y border-[#ddd] bg-[#f7f7f7] px-4 py-5 sm:px-6 mt-3">
        {box.rows.length > 0 && <Chart title="Top box office" caption={box.caption} rows={box.rows} more={{ href: '/box-office', label: 'Full chart' }} />}
        {streaming.length > 0 && <Chart title="Popular on streaming" caption="TMDB popularity · US" rows={streaming} />}
        {coming.length > 0 && <Chart title="Coming soon" caption="In US cinemas next" rows={coming} more={{ href: '/reviews?type=movie', label: 'All releases' }} />}
      </div>
    </section>
  );
}

