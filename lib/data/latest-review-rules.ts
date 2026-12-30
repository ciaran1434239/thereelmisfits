// Keep the newest eligible review first; never repeat a creator or film merely to fill the grid.
export function selectDiverseReviews<
  T extends { creatorId: string; movieId: number },
>(rows: T[], limit: number): T[] {
  const critics = new Set<string>();
  const films = new Set<number>();
  const selected: T[] = [];
  for (const row of rows) {
    if (selected.length >= limit) break;
    if (!row.creatorId || critics.has(row.creatorId) || films.has(row.movieId))
      continue;
    selected.push(row);
    critics.add(row.creatorId);
    films.add(row.movieId);
  }
  return selected;
}
