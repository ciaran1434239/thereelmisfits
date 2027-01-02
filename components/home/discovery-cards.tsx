import Link from "next/link";
import type { Route } from "next";
import { ReviewArtwork } from "./review-artwork";
import { displayMovieTitle } from "@/lib/data/review-integrity";
import { getScoreTier } from "@/lib/utils/score-tier";
import {
  homeArtwork,
  filmArtwork,
  type AvailabilityCardFilm,
} from "@/lib/data/home-discovery";
import type { getTvRecommendations } from "@/lib/data/tv-discovery";
import type { Region } from "@/lib/data/availability-rules";
import type { Film } from "@/lib/data/home-rules";
const SHELF_SIZES =
  "(max-width: 680px) calc(62vw - 15px), (max-width: 940px) 43vw, (max-width: 1704px) 24vw, 410px";
export async function FilmCard({
  region,
  film: f,
  recent = false,
}: {
  region: Region;
  film: Film;
  recent?: boolean;
}) {
  const count = recent ? f.recentCount : f.count;
  const pct = recent ? f.recentPct : f.pct;
  const pending = count < 5;
  return (
    <Link
      className={pending ? "radar-card" : "watch-card"}
      href={`/movie/${f.id}?region=${region}`}
    >
      <div className="film-image">
        <ReviewArtwork
          src={await homeArtwork(f.id, f.backdrop)}
          title={f.title}
          sizes={SHELF_SIZES}
        />
      </div>
      <div>
        <h3 className="film-name">{f.title}</h3>
        <div className="film-meta">
          {pending ? (
            <strong>Score pending</strong>
          ) : (
            <span className={"film-score " + getScoreTier(pct)}>
              {pct}% <small>recommend</small>
            </span>
          )}
          <span className="film-count">
            {count} scored {count === 1 ? "review" : "reviews"}
          </span>
        </div>
      </div>
    </Link>
  );
}

export function formatReleaseDay(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));
}

export function ReleaseCard({
  film: f,
  region,
  streaming = false,
  upcoming = false,
}: {
  film: AvailabilityCardFilm;
  region: Region;
  streaming?: boolean;
  upcoming?: boolean;
}) {
  return (
    <Link
      className="watch-card release-card"
      href={`/movie/${f.id}?region=${region}`}
    >
      <div className="film-image">
        <ReviewArtwork
          src={f.artwork}
          title={displayMovieTitle(f.title)}
          sizes={SHELF_SIZES}
        />
      </div>
      <h3 className="film-name">{displayMovieTitle(f.title)}</h3>
      <p className="release-detail">
        {streaming
          ? f.providers.slice(0, 2).join(" · ") +
            (f.providers.length > 2 ? " +" + (f.providers.length - 2) : "")
          : (upcoming ? "Expected " : "Released ") + formatReleaseDay(f.date)}
      </p>
      {!upcoming && (
        <div className="film-meta">
          {f.score && f.score.count >= 5 ? (
            <span className={"film-score " + getScoreTier(f.score.pct)}>
              {f.score.pct}% <small>recommend</small>
            </span>
          ) : (
            <strong className="film-count">Score pending</strong>
          )}
          {f.score && (
            <span className="film-count">
              {f.score.count} scored{" "}
              {f.score.count === 1 ? "review" : "reviews"}
            </span>
          )}
        </div>
      )}
    </Link>
  );
}
export function TvCard({
  show,
  region,
}: {
  show: Awaited<ReturnType<typeof getTvRecommendations>>[number];
  region: Region;
}) {
  return (
    <Link
      className="watch-card"
      href={`${show.href}?region=${region}` as Route}
    >
      <div className="film-image">
        <ReviewArtwork
          src={
            filmArtwork(show.backdrop_path) ??
            filmArtwork(show.poster_path, "w500")
          }
          title={show.title}
          sizes={SHELF_SIZES}
        />
      </div>
      <h3 className="film-name">{show.title}</h3>
      <p className="film-count">{show.label}</p>
      <div className="film-meta">
        <span className={"film-score " + getScoreTier(show.pct)}>
          {show.pct}% <small>recommend</small>
        </span>
        <span className="film-count">{show.count} scored reviews</span>
      </div>
    </Link>
  );
}
