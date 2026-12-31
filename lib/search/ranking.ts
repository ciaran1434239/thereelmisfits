export type SearchResult = {
  id: number;
  title: string;
  type: "movie" | "tv";
  poster_path: string | null;
  year: string | null;
  hasReviews: boolean;
};
export function searchQuery(value: string) {
  return value.trim().replace(/\s+/gu, " ").slice(0, 100);
}
export function normalizeTitle(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function titleRank(title: string, query: string, year?: string | null) {
  const t = normalizeTitle(title);
  const q = normalizeTitle(query);
  if (!q) return 0;
  if (t === q || (year && `${t} ${year}` === q)) return 4;
  if (t.startsWith(q)) return 3;
  if (t.includes(" " + q)) return 2;
  const tokens = q.split(" ");
  if (
    tokens.every((token) => t.split(" ").some((word) => word.startsWith(token)))
  )
    return 1;
  return 0;
}
export function mergeSearch(
  remote: SearchResult[],
  local: SearchResult[],
  query: string,
  limit = 30,
) {
  const map = new Map<string, SearchResult>();
  for (const result of [...remote, ...local]) {
    if (
      !Number.isSafeInteger(result.id) ||
      result.id <= 0 ||
      !result.title ||
      !["movie", "tv"].includes(result.type)
    )
      continue;
    const key = `${result.type}:${result.id}`;
    const old = map.get(key);
    map.set(
      key,
      old
        ? {
            ...old,
            hasReviews: old.hasReviews || result.hasReviews,
            poster_path: old.poster_path ?? result.poster_path,
            year: old.year ?? result.year,
          }
        : result,
    );
  }
  return [...map.values()]
    .filter((r) => titleRank(r.title, query, r.year) > 0)
    .sort(
      (a, b) =>
        titleRank(b.title, query, b.year) - titleRank(a.title, query, a.year) ||
        Number(b.hasReviews) - Number(a.hasReviews),
    )
    .slice(0, limit);
}
export function resultHref(r: SearchResult) {
  return r.type === "movie"
    ? (`/movie/${r.id}` as const)
    : (`/show/${r.id}` as const);
}
