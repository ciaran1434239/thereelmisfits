"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { Search, Film, Tv } from "lucide-react";
import {
  resultHref,
  searchQuery,
  type SearchResult,
} from "@/lib/search/ranking";

export function CatalogueSearch({
  onNavigate,
  mobile = false,
  autoFocus = false,
}: {
  onNavigate?: () => void;
  mobile?: boolean;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const q = searchQuery(query);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [partial, setPartial] = useState(false);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  useEffect(() => {
    setResults([]);
    setActive(-1);
    setPartial(false);
    if (q.length < 2 || !open) {
      setLoading(false);
      return;
    }
    const abort = new AbortController();
    let live = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
          signal: abort.signal,
        });
        if (!res.ok) throw Error("Search unavailable");
        const data = await res.json();
        if (live) {
          setResults(Array.isArray(data.results) ? data.results : []);
          setPartial(data.partial === true);
        }
      } catch {
        if (live) setPartial(true);
      } finally {
        if (live) setLoading(false);
      }
    }, 220);
    return () => {
      live = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [q, open]);
  function go(href: string) {
    setOpen(false);
    setQuery("");
    onNavigate?.();
    router.push(href as Route);
  }
  const expanded = open && q.length >= 2;
  const allHref = `/search?q=${encodeURIComponent(q)}`;
  return (
    <div
      ref={root}
      className={mobile ? "relative w-full" : "relative hidden md:block"}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.length >= 2)
            go(
              expanded && active >= 0 && results[active]
                ? resultHref(results[active])
                : allHref,
            );
        }}
        className="relative"
      >
        <Search
          className="absolute left-3 top-1/2 -translate-y-1/2 text-white/60 pointer-events-none"
          size={15}
        />
        <input
          ref={input}
          role="combobox"
          aria-label="Search movies and TV"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? id : undefined}
          aria-activedescendant={
            expanded && active >= 0 ? `${id}-${active}` : undefined
          }
          value={query}
          maxLength={100}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && expanded) {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              setActive(-1);
            }
            if (
              (e.key === "ArrowDown" || e.key === "ArrowUp") &&
              q.length >= 2
            ) {
              e.preventDefault();
              setOpen(true);
              const next =
                e.key === "ArrowDown"
                  ? Math.min(results.length - 1, active + 1)
                  : Math.max(-1, active - 1);
              setActive(next);
              if (next >= 0) {
                document
                  .getElementById(`${id}-${next}`)
                  ?.scrollIntoView({ block: "nearest" });
              }
            }
          }}
          placeholder="Search movies & TV…"
          autoComplete="off"
          className={`rounded-md pl-9 pr-3 py-2 text-base md:text-sm border border-white/25 bg-white/10 text-white placeholder:text-white/65 focus:outline focus:outline-2 focus:outline-red-400 ${mobile ? "w-full" : "w-44 xl:w-56"}`}
        />
      </form>
      {expanded && (
        <div
          data-keep-dark
          className={`z-50 mt-2 bg-[#1a1a1a] border border-white/20 rounded-lg shadow-xl overflow-hidden ${mobile ? "relative" : "absolute right-0 min-w-[330px] w-full"}`}
        >
          <div
            role="status"
            className="text-sm text-white/70 px-3 py-2"
            hidden={!loading && !partial && results.length > 0}
          >
            {loading
              ? "Searching…"
              : partial
                ? "Some results may be unavailable"
                : results.length === 0
                  ? "No matches found"
                  : ""}
          </div>
          <ul
            role="listbox"
            id={id}
            aria-label="Matching titles"
            className="max-h-[45dvh] overflow-y-auto overscroll-contain"
          >
            {results.map((r, i) => (
              <li
                role="option"
                aria-selected={i === active}
                id={`${id}-${i}`}
                key={`${r.type}-${r.id}`}
                onPointerMove={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(resultHref(r))}
                className={`flex cursor-pointer gap-3 p-3 items-center ${i === active ? "bg-white/15" : "hover:bg-white/10"}`}
              >
                <div className="w-9 aspect-[2/3] shrink-0 rounded overflow-hidden bg-white/10 flex items-center justify-center">
                  {r.poster_path ? (
                    <img
                      src={`https://image.tmdb.org/t/p/w92${r.poster_path}`}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : r.type === "movie" ? (
                    <Film size={16} className="text-white/60" />
                  ) : (
                    <Tv size={16} className="text-white/60" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm leading-tight font-bold text-white">
                    {r.title}
                  </p>
                  <p className="text-xs mt-1 text-white/65">
                    {r.type === "movie" ? "Movie" : "TV"}
                    {r.year && ` · ${r.year}`}
                    {r.hasReviews && " · Reviews"}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => go(allHref)}
            className="w-full text-left px-3 py-3 text-sm font-bold text-white border-t border-white/15 hover:bg-white/10"
          >
            See all results
          </button>
        </div>
      )}
    </div>
  );
}
