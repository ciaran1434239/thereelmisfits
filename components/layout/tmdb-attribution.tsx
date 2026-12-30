"use client";
import { useState } from "react";

export function TmdbAttribution() {
  const [failed, setFailed] = useState(false);
  return (
    <a
      className="shrink-0"
      href="https://www.themoviedb.org/"
      aria-label="The Movie Database"
    >
      {failed ? (
        <span className="font-bold text-white">TMDB</span>
      ) : (
        <img
          src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg"
          alt="TMDB"
          width="82"
          height="24"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}
    </a>
  );
}
