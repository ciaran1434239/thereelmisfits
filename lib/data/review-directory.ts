import { scorePercentage } from "./critic-score.ts";
import { scopedReviews, type ScopedReview } from "../reviews/scope.ts";

export const DIRECTORY_PAGE_SIZE = 36;
export type DirectorySort = "score" | "recent" | "alpha" | "count";
export type DirectoryType = "all" | "movie" | "tv";
export type DirectoryEntry = {
  id: number;
  type: "movie" | "tv";
  title: string;
  poster_path: string | null;
  date: string | null;
  latest: number;
  count: number;
  pct: number | null;
};
export function directoryQuery(params: Record<string, unknown>) {
  const value = (key: string) =>
    typeof params[key] === "string" ? (params[key] as string) : "";
  const sort = value("sort");
  const type = value("type");
  return {
    sort: (["score", "recent", "alpha", "count"].includes(sort)
      ? sort
      : "recent") as DirectorySort,
    type: (["movie", "tv"].includes(type) ? type : "all") as DirectoryType,
    search: value("search").trim().slice(0, 100),
    page: Math.max(1, Math.min(10000, Math.floor(Number(value("page")) || 1))),
    oldGenre: !![value("genre"), value("genre_id"), value("keyword")].find(
      (s) => s && s !== "all",
    ),
  };
}
export function movieDirectoryScore(film?: { yes: number; count: number }) {
  const count = film?.count ?? 0;
  return { count, pct: scorePercentage(film?.yes ?? 0, count) };
}
export function tvDirectoryScore(reviews: ScopedReview[]) {
  const result = scopedReviews(reviews, "series");
  return { count: result.total, pct: result.pct };
}
export function directoryPage(
  entries: DirectoryEntry[],
  q: ReturnType<typeof directoryQuery>,
) {
  const search = q.search.toLowerCase();
  const matches = entries.filter(
    (e) =>
      (q.type === "all" || e.type === q.type) &&
      e.title.toLowerCase().includes(search),
  );
  matches.sort((a, b) => {
    const order =
      q.sort === "alpha"
        ? a.title.localeCompare(b.title)
        : q.sort === "recent"
          ? b.latest - a.latest
          : q.sort === "count"
            ? b.count - a.count
            : (b.pct ?? -1) - (a.pct ?? -1) || b.count - a.count;
    return (
      order ||
      a.title.localeCompare(b.title) ||
      a.type.localeCompare(b.type) ||
      a.id - b.id
    );
  });
  const pages = Math.max(1, Math.ceil(matches.length / DIRECTORY_PAGE_SIZE));
  const page = Math.min(q.page, pages);
  return {
    total: matches.length,
    pages,
    page,
    entries: matches.slice(
      (page - 1) * DIRECTORY_PAGE_SIZE,
      page * DIRECTORY_PAGE_SIZE,
    ),
  };
}
