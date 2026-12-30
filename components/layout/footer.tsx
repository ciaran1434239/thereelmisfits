import Link from 'next/link';

const BROWSE_LINKS = [
  { label: 'Movies',      href: '/reviews?type=movie' },
  { label: 'TV', href: '/tv' },
  { label: 'Box Office', href: '/box-office' },
  { label: 'The critics',   href: '/channels' },
];

const RANKED_LINKS = [
  { label: 'The Lists',   href: '/charts' },
  { label: 'Leaderboard', href: '/critics/league' },
];

const COMPANY_LINKS = [
  { label: 'About Us',         href: '/about' },
  { label: 'Submit a Channel', href: '/submit' },
  { label: 'Privacy Policy',   href: '/privacy' },
  { label: 'Contact',          href: '/contact' },
];

export function Footer({ wide = false }: { wide?: boolean } = {}) {
  return (
    <footer className="bg-[#111] text-white">
      <div className={`mx-auto px-4 sm:px-6 pt-16 pb-10 ${wide ? "max-w-[1704px] lg:px-8" : "max-w-[1200px]"}`}>

        {/* Top: logo + tagline + submit CTA */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-8 mb-8">
          <div className="flex flex-col leading-none">
            <span className="font-display italic text-[40px] leading-[0.9] text-white whitespace-nowrap">
              The Reel <span className="text-[#C8201F]">Misfits</span>
            </span>
            <p className="mt-1.5 text-[13px] text-white/60">
              The Tomatometer is broken, trust the tube.
            </p>
          </div>

          <Link
            data-keep-dark
            href={"/submit" as any}
            className="self-start sm:self-auto inline-flex items-center gap-2 bg-[#C8201F] text-white px-5 py-2.5 rounded text-[13px] font-black uppercase tracking-widest hover:bg-[#A01818] transition-colors"
          >
            + Submit a Channel
          </Link>
        </div>

        {/* Nav columns */}
        <div className="mb-8 pb-8 border-b border-white/[0.06]">

          {/* Mobile: 2-col grid */}
          <div className="grid grid-cols-2 gap-8 sm:hidden">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[0.3em] text-white/75 mb-3">Browse</p>
              <nav className="flex flex-col gap-2">
                {BROWSE_LINKS.map(({ label, href }) => (
                  <Link key={href} href={href as any} className="text-[14px] font-semibold text-white/80 hover:text-white transition-colors">{label}</Link>
                ))}
              </nav>
            </div>
            <div>
              <p className="text-[12px] font-black uppercase tracking-[0.3em] text-white/75 mb-3">Ranked</p>
              <nav className="flex flex-col gap-2">
                {RANKED_LINKS.map(({ label, href }) => (
                  <Link key={href} href={href as any} className="text-[14px] font-semibold text-white/80 hover:text-white transition-colors">{label}</Link>
                ))}
              </nav>
            </div>
            <div>
              <p className="text-[12px] font-black uppercase tracking-[0.3em] text-white/75 mb-3">Company</p>
              <nav className="flex flex-col gap-2">
                {COMPANY_LINKS.map(({ label, href }) => (
                  <Link key={href} href={href as any} className="text-[14px] font-semibold text-white/80 hover:text-white transition-colors">{label}</Link>
                ))}
              </nav>
            </div>
            <div>
              <p className="text-[12px] font-black uppercase tracking-[0.3em] text-white/75 mb-3">Follow</p>
              <div className="flex flex-col gap-2">
                {[
                  { label: 'YouTube', href: 'https://youtube.com' },
                  { label: 'Twitter / X', href: 'https://x.com' },
                  { label: 'Instagram', href: 'https://instagram.com' },
                ].map(({ label, href }) => (
                  <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="text-[14px] font-semibold text-white/80 hover:text-white transition-colors">{label}</a>
                ))}
              </div>
            </div>
          </div>

          {/* Desktop: flex — Browse+Ranked tight together, Company next, Follow far right */}
          <div className="hidden sm:flex items-start gap-12">

            {/* Browse + Ranked grouped tightly */}
            <div className="flex gap-8">
              <div>
                <p className="text-[12px] font-black uppercase tracking-[0.3em] text-white/75 mb-3">Browse</p>
                <nav className="flex flex-col gap-2">
                  {BROWSE_LINKS.map(({ label, href }) => (
                    <Link key={href} href={href as any} className="text-[14px] font-semibold text-white/80 hover:text-white transition-colors">{label}</Link>
                  ))}
                </nav>
              </div>
              <div>
                <p className="text-[12px] font-black uppercase tracking-[0.3em] text-white/75 mb-3">Ranked</p>
                <nav className="flex flex-col gap-2">
                  {RANKED_LINKS.map(({ label, href }) => (
                    <Link key={href} href={href as any} className="text-[14px] font-semibold text-white/80 hover:text-white transition-colors">{label}</Link>
                  ))}
                </nav>
              </div>
            </div>

            {/* Company */}
            <div>
              <p className="text-[12px] font-black uppercase tracking-[0.3em] text-white/75 mb-3">Company</p>
              <nav className="flex flex-col gap-2">
                {COMPANY_LINKS.map(({ label, href }) => (
                  <Link key={href} href={href as any} className="text-[14px] font-semibold text-white/80 hover:text-white transition-colors">{label}</Link>
                ))}
              </nav>
            </div>

            {/* Follow — pushed to the far right */}
            <div className="ml-auto">
              <p className="text-[12px] font-black uppercase tracking-[0.3em] text-white/75 mb-3">Follow</p>
              <div className="flex flex-col gap-2">
                {[
                  { label: 'YouTube', href: 'https://youtube.com' },
                  { label: 'Twitter / X', href: 'https://x.com' },
                  { label: 'Instagram', href: 'https://instagram.com' },
                ].map(({ label, href }) => (
                  <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="text-[14px] font-semibold text-white/80 hover:text-white transition-colors">{label}</a>
                ))}
              </div>
            </div>

          </div>
        </div>

        {/* Bottom */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[12px] font-bold text-white/70 uppercase tracking-widest">
            © {new Date().getFullYear()} THE REEL MISFITS · ALL RIGHTS RESERVED
          </p>
          <div className="flex items-center gap-3 text-white/75 text-xs max-w-sm">
            <a href="https://www.themoviedb.org/" aria-label="The Movie Database">
              <img src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_square_2-d537fb228cf3ded904ef09b136fe3fec72548ebc1fea3fbbd1ad9e36364db38b.svg" alt="TMDB" width="56" height="41" loading="lazy" />
            </a>
            <span>This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
          </div>

        </div>

      </div>
    </footer>
  );
}
