"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Props = {
  id: string;
  title: ReactNode;
  label: string;
  href: string;
  note?: ReactNode;
  children: ReactNode;
  empty?: ReactNode;
};
export function ShelfRail({
  id,
  title,
  label,
  href,
  note,
  children,
  empty,
}: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const node = track.current;
    if (!node) return;
    const update = () => {
      const left = node.scrollLeft > 2;
      const right = node.scrollLeft + node.clientWidth < node.scrollWidth - 2;
      setEdges((old) =>
        old.left === left && old.right === right ? old : { left, right },
      );
    };
    update();
    node.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(node);
    for (const card of Array.from(node.children)) resize.observe(card);
    return () => {
      resize.disconnect();
      node.removeEventListener("scroll", update);
    };
  }, [children, href]);
  function move(direction: -1 | 1) {
    const node = track.current;
    if (!node) return;
    const a = node.children[0],
      b = node.children[1];
    const step =
      a && b
        ? Math.abs(
            b.getBoundingClientRect().left - a.getBoundingClientRect().left,
          )
        : node.clientWidth;
    const distance =
      Math.max(1, Math.floor(node.clientWidth / Math.max(1, step))) * step;
    node.scrollBy({
      left: direction * distance,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return (
    <>
      <div className="section-heading shelf-heading">
        <h2 id={id + "-title"}>
          <Link href={href as Route}>{title}</Link>
        </h2>
        <div className="shelf-actions">
          <Link
            className="text-link"
            href={href as Route}
            aria-label={"See all " + label}
          >
            See all
          </Link>
          <div className="shelf-arrows" hidden={!edges.left && !edges.right}>
            <button
              type="button"
              aria-label={"Scroll " + label + " left"}
              aria-controls={id + "-cards"}
              disabled={!edges.left}
              onClick={() => move(-1)}
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={"Scroll " + label + " right"}
              aria-controls={id + "-cards"}
              disabled={!edges.right}
              onClick={() => move(1)}
            >
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      {note && <p className="shelf-note">{note}</p>}
      {empty}
      <div
        id={id + "-cards"}
        className="shelf-track"
        ref={track}
        role="region"
        aria-label={label}
        tabIndex={edges.left || edges.right ? 0 : undefined}
        onKeyDown={(event) => {
          if (
            event.target !== event.currentTarget ||
            !["ArrowLeft", "ArrowRight"].includes(event.key)
          )
            return;
          event.preventDefault();
          move(event.key === "ArrowLeft" ? -1 : 1);
        }}
      >
        {children}
      </div>
    </>
  );
}
