import Link from 'next/link';
import type { ReactNode } from 'react';

interface SectionTitleProps {
  title: string;
  href?: any;
  hrefLabel?: string;
  below?: ReactNode;
  align?: 'center' | 'left';
  dark?: boolean;
}

export function SectionTitle({ title, href, hrefLabel, below, align = 'center', dark = false }: SectionTitleProps) {
  const ink = dark ? '#fff' : '#111';
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 pb-1" style={{ borderBottom: `8px solid ${ink}` }}>
        <h2 className="font-display uppercase" style={{ fontSize: 'clamp(2.75rem, 5vw, 4.25rem)', lineHeight: 1, color: ink }}>
          {title}
        </h2>
        {href && hrefLabel && (
          <Link href={href} className="font-display text-[1.5rem] uppercase leading-none px-3 py-1.5 mb-1.5 text-white hover:bg-[#8E1414] transition-colors" style={{ background: '#C8201F' }}>
            {hrefLabel} &rarr;
          </Link>
        )}
      </div>
      {below}
    </div>
  );
}
