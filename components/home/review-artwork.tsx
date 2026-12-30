"use client";

import { useState } from "react";

export function ReviewArtwork({
  src,
  title,
  eager = false,
}: {
  src: string | null;
  title: string;
  eager?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) {
    return (
      <span className="absolute inset-0 grid place-items-center px-6 text-center text-sm font-semibold text-[#777]">
        {title}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      data-artwork-poster={src.includes("/t/p/w500/") ? "true" : undefined}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailedSrc(src)}
      className={
        "absolute inset-0 h-full w-full " +
        (src.includes("/t/p/w500/")
          ? "object-contain bg-[#191919]"
          : "object-cover")
      }
    />
  );
}
