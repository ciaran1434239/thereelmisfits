import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { SectionTitle } from '@/components/home/section-title';

const TMDB_KEY = process.env.TMDB_API_KEY;
const DISPLAY  = 'var(--font-display), Impact, sans-serif';

interface ChartRow {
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

async function getBoxOffice(): Promise<{ rows: ChartRow[]; caption: string }> {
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

async function getStreaming(): Promise<ChartRow[]> {
  const since = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
  const d = await tmdb(`discover/movie?watch_region=US&with_watch_monetization_types=flatrate&sort_by=popularity.desc&primary_release_date.gte=${since}&with_original_language=en`);
  return ((d?.results ?? []) as any[]).slice(0, 5).map((m, i) => ({
    rank: i + 1,
    title: m.title,
    href: `/movie/${m.id}`,
    note: m.release_date?.slice(0, 4),
  }));
}

async function getComingSoon(): Promise<ChartRow[]> {
  const today = new Date().toISOString().slice(0, 10);
  const limit = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const [p1, p2] = await Promise.all([tmdb('movie/upcoming?region=US&page=1'), tmdb('movie/upcoming?region=US&page=2')]);
  const all = [...(p1?.results ?? []), ...(p2?.results ?? [])] as any[];
  return all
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
      <div className="px-4 py-3 text-white" style={{ background: '#111' }}>
        <h3 className="font-display uppercase" style={{ fontSize: '2.2rem', lineHeight: 1 }}>{title}</h3>
        <p className="uppercase mt-1 text-[12px] font-bold tracking-[0.1em] text-white/60">{caption}</p>
      </div>

      <ol>
        {rows.map(r => (
          <li key={`${r.rank}-${r.title}`} style={{ borderBottom: '2px solid #111' }}>
            <Link href={r.href} className="group flex items-center gap-4 h-[68px]">
              <span style={{ fontFamily: DISPLAY, fontSize: '2.6rem', lineHeight: 1, width: '1.8rem', color: r.rank === 1 ? '#C8201F' : '#111' }}>{r.rank}</span>
              <span className="flex-1 min-w-0">
                <span className="block truncate group-hover:underline underline-offset-2 text-[16px] font-bold leading-tight" style={{ color: '#111' }}>{r.title}</span>
                {r.note && <span className="block uppercase text-[12px] font-bold tracking-[0.08em]" style={{ color: '#666' }}>{r.note}</span>}
              </span>
              {r.value && <span className="shrink-0 uppercase" style={{ fontFamily: DISPLAY, fontSize: '1.3rem', letterSpacing: '0.04em', color: '#111' }}>{r.value}</span>}
            </Link>
          </li>
        ))}
      </ol>

      <div className="mt-4 h-5">
        {more && (
          <Link href={more.href} className="font-display text-[1.4rem] uppercase leading-none hover:underline decoration-4 underline-offset-4" style={{ color: '#C8201F' }}>
            {more.label} &rarr;
          </Link>
        )}
      </div>
    </div>
  );
}

export async function ChartsTrio() {
  const [box, streaming, coming] = await Promise.all([getBoxOffice(), getStreaming(), getComingSoon()]);
  if (!box.rows.length && !streaming.length && !coming.length) return null;

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-20 sm:pt-28">
      <SectionTitle title="The charts" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-x-10 gap-y-14 mt-10">
        {box.rows.length > 0 && <Chart title="Top box office" caption={box.caption} rows={box.rows} more={{ href: '/box-office', label: 'Full chart' }} />}
        {streaming.length > 0 && <Chart title="Top streaming" caption="Most popular in the US" rows={streaming} />}
        {coming.length > 0 && <Chart title="Coming soon" caption="In US cinemas next" rows={coming} more={{ href: '/reviews?type=movie', label: 'All releases' }} />}
      </div>
    </section>
  );
}
