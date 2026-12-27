import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';

interface SectionTitleProps {
  title: string;
  href?: any;
  hrefLabel?: string;
  below?: ReactNode;
  align?: 'center' | 'left';
  dark?: boolean;
}

export function SectionTitle({ title, href, hrefLabel, below, dark = false }: SectionTitleProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className={`flex flex-wrap items-baseline justify-between gap-3 border-b pb-3 ${dark ? 'border-white/20' : 'border-[#dedede]'}`}>
        <h2 className={`text-2xl font-extrabold tracking-tight sm:text-3xl ${dark ? 'text-white' : 'text-[#111]'}`}>{title}</h2>
        {href && hrefLabel && (
          <Link href={href} className={`inline-flex items-center gap-1.5 text-sm font-semibold hover:underline ${dark ? 'text-white' : 'text-[#b91c22]'}`}>
            {hrefLabel} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        )}
      </div>
      {below}
    </div>
  );
}
