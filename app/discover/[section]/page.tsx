import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { getCatalogue } from "@/lib/data/film-catalogue";
import { criticallyPanned } from "@/lib/data/home-rules";
import {
  getRegionalCollection,
  getHiddenGemCollection,
  visitorRegion,
} from "@/lib/data/home-discovery";
import { getTvRecommendations } from "@/lib/data/tv-discovery";
import { REGIONS } from "@/lib/data/availability-rules";
import {
  COLLECTIONS,
  collectionHref,
  collectionPage,
  collectionSlice,
  isCollection,
} from "@/lib/data/discovery-collections";
import {
  FilmCard,
  ReleaseCard,
  TvCard,
} from "@/components/home/discovery-cards";
import { CountryPicker } from "@/components/movie/country-picker";
import "../../home.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  return {
    title: isCollection(section) ? COLLECTIONS[section].title : "Browse movies",
  };
}
export default async function CollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ region?: string; page?: string }>;
}) {
  const [{ section }, query] = await Promise.all([params, searchParams]);
  if (!isCollection(section)) notFound();
  const region = await visitorRegion(query.region),
    page = collectionPage(query.page),
    metadata = COLLECTIONS[section];
  const href = (n: number) => collectionHref(section, region, n) as Route;
  let cards: React.ReactNode[] = [],
    hasNext = false,
    unavailable = false;
  try {
    if (section === "tv") {
      const result = collectionSlice(
        await getTvRecommendations(Number.MAX_SAFE_INTEGER),
        page,
      );
      cards = result.items.map((show) => (
        <TvCard key={show.id} show={show} region={region} />
      ));
      hasNext = result.hasNext;
    } else {
      const { films } = await getCatalogue();
      if (section === "recommendations" || section === "thumbs-down") {
        const ranked =
          section === "thumbs-down"
            ? criticallyPanned(films, new Set(), films.length)
            : films.filter((f) => f.count >= 5 && f.pct >= 75);
        const result = collectionSlice(ranked, page);
        cards = result.items.map((f) => (
          <FilmCard
            key={f.id}
            film={f}
            region={region}
            recent={section === "thumbs-down"}
          />
        ));
        hasNext = result.hasNext;
      } else if (section === "hidden-gems") {
        const result = await getHiddenGemCollection(films, page);
        cards = result.items.map((f) => (
          <FilmCard key={f.id} film={f} region={region} />
        ));
        hasNext = result.hasNext;
      } else {
        const kind =
          section === "in-cinemas"
            ? "cinemas"
            : section === "new-releases"
              ? "new"
              : section === "coming-soon"
                ? "upcoming"
                : "streaming";
        const result = await getRegionalCollection(films, kind, region, page);
        cards = result.items.map((f) => (
          <ReleaseCard
            key={f.id}
            film={f}
            region={region}
            streaming={kind === "streaming"}
            upcoming={kind === "upcoming"}
          />
        ));
        hasNext = result.hasNext;
        unavailable = result.unavailable;
      }
    }
  } catch {
    unavailable = true;
  }
  return (
    <div className="rm-home collection-page">
      <div className="wrap">
        <Link href="/" className="text-link">
          ← Home
        </Link>
        <div className="collection-intro">
          <div>
            <h1>{metadata.title}</h1>
            <p>{metadata.note}</p>
          </div>
          {metadata.regional && (
            <div className="collection-country">
              <span>{REGIONS[region]}</span>
              <CountryPicker key={region} region={region} />
            </div>
          )}
        </div>
        {unavailable ? (
          <p role="status">
            This list is temporarily unavailable. Please try again later.
          </p>
        ) : cards.length ? (
          <div className="film-grid collection-grid">{cards}</div>
        ) : (
          <p>
            No verified titles on this page
            {hasNext ? ". Try the next page." : " yet."}
          </p>
        )}
        {(page > 1 || hasNext) && (
          <nav className="collection-pager" aria-label="Collection pages">
            {page > 1 ? (
              <Link href={href(page - 1)} className="text-link">
                ← Previous
              </Link>
            ) : (
              <span />
            )}
            <span>Page {page}</span>
            {hasNext ? (
              <Link href={href(page + 1)} className="text-link">
                Next →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
