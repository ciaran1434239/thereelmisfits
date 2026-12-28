'use client';

import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useCallback } from 'react';

const FILTERS = [
  { label: 'All',       value: 'all'       },
  { label: 'Recommend', value: 'recommend' },
  { label: 'Skip It',   value: 'skip'      },
] as const;

export function VerdictFilterBar({ currentFilter }: { currentFilter: string }) {
  const router       = useRouter();
  const pathname     = usePathname() ?? '/';
  const searchParams = useSearchParams() ?? new URLSearchParams();

  const setFilter = useCallback((value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value === 'all') params.delete('filter');
    else params.set('filter', value);
    const qs = params.toString();
    router.push(`${pathname}${qs ? `?${qs}` : ''}` as any, { scroll: false });
  }, [router, pathname, searchParams]);

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter verdicts">
      {FILTERS.map(f => {
        const active = f.value === 'all' ? (!currentFilter || currentFilter === 'all') : currentFilter === f.value;
        return (
          <button
            key={f.value}
            type="button"
            aria-pressed={active}
            onClick={() => setFilter(f.value)}
            className="rounded-md px-4 py-2 text-sm font-semibold transition-colors"
            style={{
              background: active ? '#111' : '#f1f1f1',
              color: active ? '#fff' : '#111',
              border: '1px solid transparent',
            }}
          >
            {f.label}
          </button>
        );
      })}
    </div>
  );
}
