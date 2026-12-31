import Link from "next/link";
import { Film, Tv } from "lucide-react";
import { searchCatalogue } from "@/lib/search/catalogue";
import { resultHref, searchQuery } from "@/lib/search/ranking";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Search",
  robots: { index: false, follow: true },
};
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const raw = (await searchParams).q;
  const q = searchQuery(typeof raw === "string" ? raw : "");
  const { results, partial } = await searchCatalogue(q);
  return (
    <div className="bg-[#F8F5EE]">
      <div className="mx-auto max-w-[1704px] px-4 sm:px-8 py-10 md:py-16 min-h-[65vh] text-[#191919]">
        <h1 className="text-4xl font-black tracking-tight mb-5">
          Search movies &amp; TV
        </h1>
        <form action="/search" className="flex gap-2 max-w-xl mb-8">
          <input
            name="q"
            aria-label="Search catalogue"
            defaultValue={q}
            maxLength={100}
            minLength={2}
            placeholder="Movie or TV title"
            className="min-w-0 flex-1 bg-white border border-black/25 rounded px-4 py-3 text-black"
          />
          <button className="bg-[#c8201f] text-white rounded px-5 font-bold">
            Search
          </button>
        </form>
        {q.length < 2 ? (
          <p>Enter at least two characters to find a title.</p>
        ) : (
          <>
            <h2 className="text-xl font-bold mb-4">
              {results.length ? `Results for “${q}”` : `No matches for “${q}”`}
            </h2>
            {partial && (
              <p role="status" className="mb-5 text-sm">
                Some catalogue sources are temporarily unavailable. Showing the
                matches we could find.
              </p>
            )}
            <div className="grid gap-x-6 gap-y-8 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {results.map((r) => (
                <Link
                  key={`${r.type}-${r.id}`}
                  href={resultHref(r)}
                  className="group min-w-0"
                >
                  <div className="aspect-[2/3] bg-[#262626] rounded-sm overflow-hidden flex items-center justify-center">
                    {r.poster_path ? (
                      <img
                        src={`https://image.tmdb.org/t/p/w342${r.poster_path}`}
                        alt=""
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:opacity-90"
                      />
                    ) : r.type === "movie" ? (
                      <Film className="text-white/60" />
                    ) : (
                      <Tv className="text-white/60" />
                    )}
                  </div>
                  <p className="mt-2 font-bold leading-tight group-hover:text-[#c8201f]">
                    {r.title}
                  </p>
                  <p className="text-sm mt-1 text-black/65">
                    {r.type === "movie" ? "Movie" : "TV"}
                    {r.year && ` · ${r.year}`}
                    {r.hasReviews && " · Reviews"}
                  </p>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
