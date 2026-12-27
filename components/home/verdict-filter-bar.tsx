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
  const pathname     = usePathname();
  const searchParams = useSearchParams();

  const setFilter = useCallback((value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value === 'all') params.delete('filter');
    else params.set('filter', value);
    const qs = params.toString();
    router.push(`${pathname}${qs ? `?${qs}` : ''}` as any, { scroll: false });
  }, [router, pathname, searchParams]);

  return (
    <div className="flex items-center gap-3" role="tablist">
      {FILTERS.map(f => {
        const active = f.value === 'all' ? (!currentFilter || currentFilter === 'all') : currentFilter === f.value;
        return (
          <button
            key={f.value}
            role="tab"
            aria-selected={active}
            onClick={() => setFilter(f.value)}
            className="font-display text-[1.5rem] uppercase leading-none px-4 py-2 transition-colors"
            style={{
              background: active ? '#111' : 'transparent',
              color: active ? '#fff' : '#111',
              border: '3px solid #111',
            }}
          >
            {f.label}
          </button>
        );
      })}
    </div>
  );
}
