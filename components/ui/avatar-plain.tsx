"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  if (!first) return "?";
  if (/^\d[A-Z]/i.test(first)) return first.slice(0, 2).toUpperCase();
  return (
    words.length > 1
      ? first.charAt(0) + (words.at(-1) ?? "").charAt(0)
      : first.slice(0, 2)
  ).toUpperCase();
}

export function AvatarPlain({
  src,
  name,
  className = "w-11 h-11",
  style,
  decorative = false,
  lazy = false,
  fallbackClassName = "",
}: {
  src: string | null | undefined;
  name: string;
  className?: string;
  style?: CSSProperties;
  decorative?: boolean;
  lazy?: boolean;
  fallbackClassName?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const image = useRef<HTMLImageElement>(null);
  const visible = !!src && failedSrc !== src;
  useEffect(() => {
    const node = image.current;
    if (visible && src && node?.complete && !node.naturalWidth)
      setFailedSrc(src);
  }, [src, visible]);
  if (!visible) {
    const colours = ["#9e2525", "#245b74", "#59418a", "#31704b", "#805321"];
    const colour =
      colours[
        Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0) %
          colours.length
      ];
    return (
      <span
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : name}
        aria-hidden={decorative || undefined}
        className={`${className} rounded-full shrink-0 flex items-center justify-center text-[15px] font-bold text-white ${fallbackClassName}`}
        style={{ ...style, background: colour }}
      >
        {initials(name)}
      </span>
    );
  }
  return (
    <img
      ref={image}
      src={src!}
      alt={decorative ? "" : name}
      referrerPolicy="no-referrer"
      loading={lazy ? "lazy" : undefined}
      onError={() => setFailedSrc(src!)}
      className={`${className} rounded-full object-cover shrink-0`}
      style={style}
    />
  );
}
