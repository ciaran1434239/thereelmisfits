import type { Region } from "./availability-rules.ts";

export const COLLECTIONS = {
  "in-cinemas": {
    title: "In cinemas",
    note: "Recent first theatrical releases listed as now playing. Check your local cinema for showtimes.",
    regional: true,
  },
  "new-releases": {
    title: "New releases",
    note: "First public release in the last 30 days, with at least five scored critic reviews.",
    regional: true,
  },
  streaming: {
    title: "Now streaming",
    note: "Included with a subscription in your selected country. Streaming data: JustWatch.",
    regional: true,
  },
  "coming-soon": {
    title: "Coming soon",
    note: "First local theatrical release in the next 60 days.",
    regional: true,
  },
  recommendations: {
    title: "Smash that like button",
    note: "Movies recommended by at least 75% of five or more distinct critics, all time.",
    regional: false,
  },
  "thumbs-down": {
    title: "Thumbs down",
    note: "Below 40% recommended in the last 90 days, from at least five distinct critics in that period.",
    regional: false,
  },
  "hidden-gems": {
    title: "Hidden gems",
    note: "80%+ recommended from 5–10 scored reviews, and independently checked for low audience reach.",
    regional: false,
  },
  tv: {
    title: "What to binge",
    note: "75%+ recommended by at least five distinct critics on the same verified season or whole series.",
    regional: false,
  },
} as const;
export type Collection = keyof typeof COLLECTIONS;
export function isCollection(v: unknown): v is Collection {
  return typeof v === "string" && Object.hasOwn(COLLECTIONS, v);
}
export function collectionHref(section: Collection, region?: Region, page = 1) {
  const params = new URLSearchParams();
  if (region) params.set("region", region);
  if (page > 1) params.set("page", String(page));
  return "/discover/" + section + (params.size ? "?" + params.toString() : "");
}
export function collectionPage(value: unknown) {
  return typeof value === "string" && /^\d{1,3}$/.test(value)
    ? Math.min(500, Math.max(1, Number(value)))
    : 1;
}
export function collectionSlice<T>(rows: T[], page: number, perPage = 24) {
  return {
    items: rows.slice((page - 1) * perPage, page * perPage),
    hasNext: page * perPage < rows.length,
  };
}
