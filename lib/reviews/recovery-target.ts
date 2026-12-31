import { normalizeTitle } from "./policy.ts";
import type { ApprovalCandidate } from "./recovery-approval.ts";

export type RecoveryTarget = {
  id: number;
  title: string;
  release_date: string;
  slug?: string;
  overview?: string | null;
  backdrop_path?: string | null;
  poster_path?: string | null;
  createMissing: boolean;
};

export function existingRecoveryTarget(
  c: ApprovalCandidate,
  row: any,
): RecoveryTarget | null {
  if (
    !row ||
    row.id !== c.targetId ||
    typeof row.title !== "string" ||
    normalizeTitle(row.title) !== normalizeTitle(c.targetTitle) ||
    typeof row.release_date !== "string" ||
    row.release_date.slice(0, 4) !== c.releaseDate.slice(0, 4)
  )
    return null;
  return {
    id: row.id,
    title: row.title,
    release_date: row.release_date,
    createMissing: false,
  };
}

// Missing catalogue rows may be created only from fresh, exact-ID TMDB metadata.
// Never use AI-generated metadata or silently overwrite an existing catalogue row.
export function missingRecoveryTarget(
  c: ApprovalCandidate,
  row: any,
): RecoveryTarget | null {
  const match = existingRecoveryTarget(c, row);
  if (
    !match ||
    !/^\d{4}-\d{2}-\d{2}$/.test(match.release_date) ||
    !Number.isFinite(Date.parse(match.release_date)) ||
    new Date(match.release_date).toISOString().slice(0, 10) !==
      match.release_date
  )
    return null;
  const path = (v: unknown) =>
    typeof v === "string" && /^\/[A-Za-z0-9._-]+$/.test(v) ? v : null;
  return {
    ...match,
    createMissing: true,
    slug:
      match.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") +
      "-" +
      match.id,
    overview:
      typeof row.overview === "string" ? row.overview.slice(0, 5000) : null,
    backdrop_path: path(row.backdrop_path),
    poster_path: path(row.poster_path),
  };
}
export async function fetchMissingRecoveryTarget(
  c: ApprovalCandidate,
  key: string,
): Promise<RecoveryTarget | null> {
  if (!key) return null;
  try {
    const response = await fetch(
      "https://api.themoviedb.org/3/movie/" +
        c.targetId +
        "?api_key=" +
        encodeURIComponent(key),
      { cache: "no-store", signal: AbortSignal.timeout(10000) },
    );
    if (!response.ok) return null;
    return missingRecoveryTarget(c, await response.json());
  } catch {
    return null;
  }
}
