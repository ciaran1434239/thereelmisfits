"use client";
import { useEffect, useRef, useState } from "react";

// Film-specific editorial choices. Only use an identified still from the
// film's official promotional material; the catalogue backdrop is the fallback.
const FEATURED_STILLS: Record<
  number,
  { url: string; source: string; alt: string }
> = {
  1300968: {
    url: "https://images.ctfassets.net/c4ucztjx9pmu/ZNB0BsjSQUThONu6NxrCd/4726f827139c2e44a10eed3be2c86baf/solstice-final-feature-grab-260807-00032rc.jpg",
    source:
      "https://www.imax.com/movie/the-hunger-games-sunrise-on-the-reaping",
    alt: "Joseph Zada as Haymitch Abernathy in the arena",
  },
};

export function MovieStill({
  movieId,
  path,
}: {
  movieId: number;
  path?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  const selected = FEATURED_STILLS[movieId];
  const featured = !failed && selected;
  // An image can fail before the client hydrates. Check the source afterwards too.
  useEffect(() => {
    const node = image.current;
    if (node?.complete && !node.naturalWidth) {
      if (featured) setFailed(true);
      else setFallbackFailed(true);
    }
  }, [featured, path]);
  if (featured)
    return (
      <>
        <img
          ref={image}
          className="mx-hero-image"
          src={featured.url}
          alt={featured.alt}
          onError={() => setFailed(true)}
        />
        <a
          className="mx-art-credit"
          href={featured.source}
          target="_blank"
          rel="noreferrer"
        >
          Still via IMAX
        </a>
      </>
    );
  if (!fallbackFailed && path?.startsWith("/"))
    return (
      <img
        ref={image}
        onError={() => setFallbackFailed(true)}
        className="mx-hero-image"
        src={"https://image.tmdb.org/t/p/w1280" + path}
        alt=""
      />
    );
  return <span className="mx-placeholder">The Reel Misfits</span>;
}
