"use client";
import { useEffect, useRef, useState } from "react";

export function MovieStill({
  paths,
  poster,
}: {
  paths: string[];
  poster?: string | null;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const image = useRef<HTMLImageElement>(null);
  const cover = useRef<HTMLImageElement>(null);
  const portrait =
    poster && /^\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(poster)
      ? poster
      : null;
  const path = paths.find((p) => !failed.includes(p));
  const selected =
    path || (portrait && !failed.includes(portrait) ? portrait : null);
  const fail = (src: string) =>
    setFailed((prev) => (prev.includes(src) ? prev : [...prev, src]));
  useEffect(() => {
    const node = image.current;
    if (selected && node?.complete && !node.naturalWidth) fail(selected);
    const posterNode = cover.current;
    if (portrait && posterNode?.complete && !posterNode.naturalWidth)
      fail(portrait);
  }, [selected, portrait]);
  return selected ? (
    <>
      <img
        key={selected}
        ref={image}
        className={path ? "mx-hero-image" : "mx-hero-image mx-poster-fallback"}
        src={
          "https://image.tmdb.org/t/p/" + (path ? "w1280" : "w500") + selected
        }
        alt=""
        onError={() => fail(selected)}
      />
      {path && portrait && portrait !== path && !failed.includes(portrait) && (
        <div className="mx-cover">
          <img
            ref={cover}
            src={"https://image.tmdb.org/t/p/w500" + portrait}
            alt=""
            onError={() => fail(portrait)}
          />
        </div>
      )}
    </>
  ) : (
    <span className="mx-placeholder">The Reel Misfits</span>
  );
}
