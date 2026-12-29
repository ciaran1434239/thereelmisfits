'use client';

import { usePathname } from 'next/navigation';
import { Header } from './header';
import { Footer } from './footer';
import { MisfitsMasthead } from '@/components/home/misfits-masthead';
import type { ReactNode, CSSProperties } from 'react';

const isLight = (path: string) => path === '/' || path.startsWith('/movie/');

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  // Admin has its own control-room navigation and a link back to the public site.
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return <main role="main">{children}</main>;
  }
  const light = isLight(pathname);
  const bg = pathname === '/' ? '#F8F5EE' : light ? '#FFFFFF' : '#181818';

  return (
    <div
      className={`min-h-screen ${light ? 'shell-light' : ''}`}
      style={{ '--shell-bg': bg, backgroundColor: bg } as CSSProperties}
    >
      {pathname === '/' && <MisfitsMasthead />}
      <Header />
      <main role="main">{children}</main>
      <Footer wide={pathname === '/'} />
    </div>
  );
}
