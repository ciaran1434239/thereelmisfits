"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Menu,
  X,
  LogIn,
  LogOut,
  User,
  ChevronDown,
  Search,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/context/auth-context";

import { CatalogueSearch } from "./catalogue-search";
import { usesMisfitsShell } from "@/lib/data/public-shell";

// ── Nav structure ─────────────────────────────────────────────────────────────

const HOME_LINKS = [
  { label: "TV", href: "/tv" },
  { label: "Critics", href: "/channels" },
] as const;

const NAV = [
  {
    label: "Movies",
    href: "/reviews?type=movie",
    groups: [
      {
        heading: "Now",
        items: [
          { label: "In Cinemas Now", href: "/discover/in-cinemas" },
          { label: "Now streaming", href: "/discover/streaming" },
          { label: "Coming Soon", href: "/discover/coming-soon" },
        ],
      },
      {
        heading: "Ranked",
        items: [
          { label: "Most Reviewed", href: "/reviews?type=movie&sort=count" },
          { label: "Top Rated", href: "/reviews?type=movie&sort=score" },
        ],
      },
    ],
  },
  {
    label: "Charts",
    href: "/ranked",
    groups: [
      {
        heading: "Film charts",
        items: [
          { label: "All film charts", href: "/ranked" },
          { label: "Clash of the Critics", href: "/clash" },
        ],
      },
      {
        heading: "More",
        items: [{ label: "Box office", href: "/box-office" }],
      },
    ],
  },
] as const;

// ── Dropdown panel ────────────────────────────────────────────────────────────

function DropdownPanel({
  groups,
  onClose,
}: {
  groups: readonly {
    heading: string;
    items: readonly { label: string; href: string }[];
  }[];
  onClose: () => void;
}) {
  return (
    <div
      data-keep-dark
      className="absolute top-full left-1/2 -translate-x-1/2 pt-2 z-50"
    >
      {/* Arrow notch */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3 h-2 overflow-hidden">
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-3 h-3 bg-[#1E1E1E] rotate-45 translate-y-1/2 border-t border-l border-white/10" />
      </div>
      <div className="mt-1.5 bg-[#1E1E1E] rounded-2xl shadow-2xl shadow-black/60 p-5 flex gap-8 min-w-[260px] border border-white/10">
        {groups.map((group) => (
          <div key={group.heading} className="flex flex-col min-w-[110px]">
            <p className="text-[9px] font-black uppercase tracking-[0.25em] text-white/30 mb-2.5 pb-1.5 border-b border-white/10">
              {group.heading}
            </p>
            {group.items.map((item) => (
              <Link
                key={item.label}
                href={item.href as any}
                onClick={onClose}
                className="block text-[13px] font-[500] text-white/60 hover:text-white transition-colors py-1 whitespace-nowrap"
              >
                {item.label}
              </Link>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Desktop nav item ──────────────────────────────────────────────────────────

function DesktopNavItem({
  item,
  home = false,
}: {
  item: (typeof NAV)[number];
  home?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(
    () => () => {
      if (timeout.current) clearTimeout(timeout.current);
    },
    [],
  );
  function show() {
    if (timeout.current) clearTimeout(timeout.current);
    setOpen(true);
  }
  function hide() {
    timeout.current = setTimeout(() => setOpen(false), 150);
  }

  return (
    <div
      className="relative flex items-center gap-1"
      onMouseEnter={show}
      onMouseLeave={hide}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <Link
        href={item.href as any}
        className={
          home
            ? "flex items-center gap-1 whitespace-nowrap py-2 text-sm font-bold text-white hover:text-[#ff6464]"
            : `flex items-center gap-1 whitespace-nowrap text-[12px] font-[500] uppercase tracking-[0.1em] transition-colors duration-150 py-1 ${open ? "text-white" : "text-white/55 hover:text-white"}`
        }
      >
        {item.label}
      </Link>
      <button
        ref={trigger}
        aria-label={`Show ${item.label} menu`}
        aria-expanded={open}
        onClick={() => {
          if (timeout.current) clearTimeout(timeout.current);
          setOpen((v) => !v);
        }}
        className="p-1 text-white/75 hover:text-white"
      >
        <ChevronDown size={12} className={open ? "rotate-180" : ""} />
      </button>
      {open && (
        <DropdownPanel groups={item.groups} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}

// ── Mobile accordion item ─────────────────────────────────────────────────────

function MobileNavItem({
  item,
  onClose,
}: {
  item: (typeof NAV)[number];
  onClose: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center justify-between w-full text-xl font-black uppercase tracking-widest text-white"
      >
        {item.label}
        <ChevronDown
          size={18}
          className={`transition-transform duration-200 text-white/40 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="mt-3 pl-4 flex flex-col gap-4 border-l-2 border-white/15">
          <Link
            href={item.href}
            onClick={onClose}
            className="text-base font-bold text-white"
          >
            Browse {item.label.toLowerCase()}
          </Link>
          {item.groups.map((group) => (
            <div key={group.heading}>
              <p className="text-[10px] font-black uppercase tracking-widest text-white/30 mb-2">
                {group.heading}
              </p>
              <div className="flex flex-col gap-2">
                {group.items.map((link) => (
                  <Link
                    key={link.label}
                    href={link.href as any}
                    onClick={onClose}
                    className="text-base font-[500] text-white/60 hover:text-white transition-colors"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Header ────────────────────────────────────────────────────────────────────

export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const path = usePathname() ?? "/";
  const home = usesMisfitsShell(path);
  const { user, loading, signInWithGoogle, signOut } = useAuth();
  const mobileToggle = useRef<HTMLButtonElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    setMobileOpen(false);
    setMobileSearchOpen(false);
    setUserMenuOpen(false);
  }, [path]);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (!header.current?.contains(event.target as Node)) {
        setMobileOpen(false);
        setMobileSearchOpen(false);
        setUserMenuOpen(false);
      }
    };
    const desktop = window.matchMedia("(min-width: 1024px)");
    const tablet = window.matchMedia("(min-width: 768px)");
    const closeMenu = () => {
      if (desktop.matches) setMobileOpen(false);
    };
    const closeSearch = () => {
      if (tablet.matches) setMobileSearchOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    desktop.addEventListener("change", closeMenu);
    tablet.addEventListener("change", closeSearch);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      desktop.removeEventListener("change", closeMenu);
      tablet.removeEventListener("change", closeSearch);
    };
  }, []);

  return (
    <>
      <header
        ref={header}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return;
          if (mobileSearchOpen) {
            setMobileSearchOpen(false);
            searchToggle.current?.focus();
          } else if (mobileOpen) {
            setMobileOpen(false);
            mobileToggle.current?.focus();
          }
        }}
        className="sticky top-0 z-50 w-full header-dark bg-[#111]"
      >
        <div
          className={`mx-auto flex items-center justify-between px-4 sm:px-6 ${home ? "max-w-[1704px] lg:px-8 gap-3 py-1.5" : "max-w-[1140px] gap-2 sm:gap-4 py-3 xl:gap-8"}`}
        >
          {/* Homepage identity lives in the illustrated masthead above this navigation. */}
          {home ? (
            <Link
              href="/"
              className="lg:hidden shrink-0 text-sm font-black italic text-white"
              aria-label="The Reel Misfits home"
            >
              THE REEL <span className="text-[#D91420]">MISFITS</span>
            </Link>
          ) : (
            <Link
              href="/"
              className="shrink-0 flex flex-col leading-none"
              aria-label="The Reel Misfits, home"
            >
              <span className="whitespace-nowrap text-[20px] font-black italic leading-none tracking-tighter text-white sm:text-[23px]">
                THE REEL <span className="text-[#D91420]">MISFITS</span>
              </span>
            </Link>
          )}

          <nav
            aria-label="Main navigation"
            className={`hidden items-center lg:flex ${home ? "gap-5 xl:gap-7" : "gap-3 xl:gap-6"}`}
          >
            <DesktopNavItem item={NAV[0]} home={home} />
            <Link
              href="/tv"
              className="whitespace-nowrap py-2 text-sm font-bold text-white hover:text-[#ff6464]"
            >
              TV
            </Link>
            <DesktopNavItem item={NAV[1]} home={home} />
            {HOME_LINKS.filter((item) => item.href !== "/tv").map((item) => (
              <Link
                key={item.href}
                href={item.href as any}
                className="whitespace-nowrap py-2 text-sm font-bold text-white hover:text-[#ff6464]"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* ── SEARCH + AUTH ─────────────────────────────────────── */}
          <div className="flex items-center gap-1 sm:gap-3 shrink-0 ml-auto">
            <CatalogueSearch />
            <button
              ref={searchToggle}
              type="button"
              aria-label={mobileSearchOpen ? "Close search" : "Open search"}
              aria-expanded={mobileSearchOpen}
              aria-controls="mobile-search"
              className="md:hidden inline-flex h-11 w-11 items-center justify-center text-white hover:text-[#ff6464]"
              onClick={() => {
                setMobileSearchOpen((v) => !v);
                setMobileOpen(false);
                setUserMenuOpen(false);
              }}
            >
              {mobileSearchOpen ? <X size={22} /> : <Search size={22} />}
            </button>

            {/* Auth */}
            {!loading &&
              (user ? (
                <div className="relative hidden sm:block">
                  <button
                    aria-label="Account menu"
                    aria-expanded={userMenuOpen}
                    onClick={() => {
                      setUserMenuOpen(!userMenuOpen);
                      setMobileOpen(false);
                      setMobileSearchOpen(false);
                    }}
                    className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-white overflow-hidden border border-white/15"
                  >
                    {user.user_metadata?.avatar_url ? (
                      <img
                        src={user.user_metadata.avatar_url}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User size={16} />
                    )}
                  </button>
                  {userMenuOpen && (
                    <div
                      data-keep-dark
                      className="absolute right-0 top-12 w-48 bg-[#1A1A1A] rounded-xl shadow-2xl shadow-black/60 border border-white/10 py-2 z-50"
                    >
                      <div className="px-4 py-2 border-b border-white/[0.08] mb-1">
                        <p className="text-xs font-bold text-white truncate">
                          {user.user_metadata?.full_name || user.email}
                        </p>
                        <p className="text-[10px] text-white/35 truncate">
                          {user.email}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          signOut();
                          setUserMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 px-4 py-2 text-sm text-white/60 hover:bg-white/[0.06] hover:text-white transition-colors"
                      >
                        <LogOut size={14} /> Sign Out
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  onClick={signInWithGoogle}
                  className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.08] border border-white/[0.12] text-[12px] font-bold text-white/70 hover:bg-white/[0.14] hover:text-white transition-all"
                >
                  <LogIn size={12} /> Sign In
                </button>
              ))}

            {/* Mobile toggle */}
            <button
              className="lg:hidden inline-flex h-11 w-11 items-center justify-center text-white/80 hover:text-white transition-colors"
              ref={mobileToggle}
              aria-expanded={mobileOpen}
              aria-controls="mobile-menu"
              onClick={() => {
                setMobileOpen(!mobileOpen);
                setMobileSearchOpen(false);
                setUserMenuOpen(false);
              }}
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
            >
              {mobileOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>

        {mobileSearchOpen && (
          <div
            id="mobile-search"
            data-keep-dark
            className="md:hidden absolute top-full left-0 w-full bg-[#111] px-4 pb-4 pt-2 shadow-xl"
          >
            <CatalogueSearch
              mobile
              autoFocus
              onNavigate={() => setMobileSearchOpen(false)}
            />
          </div>
        )}
        {/* ── MOBILE MENU ──────────────────────────────────────────── */}
        {mobileOpen && (
          <div
            id="mobile-menu"
            data-keep-dark
            className="lg:hidden absolute top-full left-0 w-full bg-[#111] shadow-xl py-6 px-6 flex flex-col gap-5 z-50 max-h-[80dvh] overflow-y-auto overscroll-contain"
          >
            <MobileNavItem item={NAV[0]} onClose={() => setMobileOpen(false)} />
            <Link
              href="/tv"
              onClick={() => setMobileOpen(false)}
              className="text-lg font-bold text-white"
            >
              TV
            </Link>
            <MobileNavItem item={NAV[1]} onClose={() => setMobileOpen(false)} />
            {HOME_LINKS.filter((item) => item.href !== "/tv").map((item) => (
              <Link
                key={item.href}
                href={item.href as any}
                onClick={() => setMobileOpen(false)}
                className="text-lg font-bold text-white"
              >
                {item.label}
              </Link>
            ))}

            <div className="border-t border-white/[0.08] pt-5 mt-1">
              {user ? (
                <button
                  onClick={() => {
                    signOut();
                    setMobileOpen(false);
                  }}
                  className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-white/40"
                >
                  <LogOut size={14} /> Sign Out
                </button>
              ) : (
                <button
                  onClick={() => {
                    signInWithGoogle();
                    setMobileOpen(false);
                  }}
                  className="flex items-center gap-2 text-sm font-bold text-white/60"
                >
                  <LogIn size={14} /> Sign In with Google
                </button>
              )}
            </div>
          </div>
        )}
      </header>
    </>
  );
}
