import { FooterCountry } from "./footer-country";
import { TmdbAttribution } from "./tmdb-attribution";
import Link from "next/link";
import type { Route } from "next";

const groups = [
  {
    title: "Browse",
    links: [
      { label: "Movies", href: "/reviews?type=movie" },
      { label: "TV", href: "/tv" },
      { label: "Critics", href: "/channels" },
    ],
  },
  {
    title: "Charts",
    links: [
      { label: "Film charts", href: "/ranked" },
      { label: "Box office", href: "/box-office" },
      { label: "Clash of the Critics", href: "/clash" },
    ],
  },
  {
    title: "The Reel Misfits",
    links: [{ label: "About & how we score", href: "/about" }],
  },
] as const;

export function Footer({ wide = false }: { wide?: boolean } = {}) {
  return (
    <footer className="bg-[#111] text-white">
      <div
        className={`mx-auto px-4 sm:px-6 pt-12 pb-8 ${wide ? "max-w-[1704px] lg:px-8" : "max-w-[1200px]"}`}
      >
        <Link href="/" className="inline-block">
          <span className="font-display italic text-[40px] leading-[0.9] text-white whitespace-nowrap">
            The Reel <span className="text-[#C8201F]">Misfits</span>
          </span>
          <p className="mt-1.5 text-[13px] text-white/75">
            The Tomatometer is broken, trust the tube.
          </p>
        </Link>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-8 mt-8 mb-8 pb-8 border-b border-white/15">
          {groups.map((group) => (
            <nav
              key={group.title}
              aria-label={"Footer " + group.title}
              className="flex flex-col gap-2"
            >
              <h2 className="text-xs font-black uppercase tracking-widest text-white/75 mb-1">
                {group.title}
              </h2>
              {group.links.map(({ label, href }) => (
                <Link
                  key={href}
                  href={href as Route}
                  className="text-sm font-semibold text-white/80 hover:text-white"
                >
                  {label}
                </Link>
              ))}
            </nav>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-xs font-bold text-white/70">
            © {new Date().getFullYear()} The Reel Misfits · All rights reserved
          </p>
          <FooterCountry />
          <div className="flex items-center gap-3 text-white/75 text-xs max-w-sm">
            <TmdbAttribution />
            <span>
              This product uses the TMDB API but is not endorsed or certified by
              TMDB.
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
