// Candidate V6 only. Reuse all V5 extraction/verification gates and add a
// bounded, credit-corroborated catalogue fallback. No production writes.
import { evaluateCandidate } from "./candidate.ts";
import { extractCandidateReview, verifyCandidateReview } from "./model.ts";
import { resolveTarget, type CatalogMatch } from "./resolve.ts";
import {
  catalogueTitle,
  containsExactWords,
  targetIssue,
  titleMention,
  type Identity,
  type Source,
} from "./policy.ts";
import type { Evaluation, StoredReview } from "./evaluate.ts";

type Credits = {
  cast?: { name?: string; order?: number }[];
  crew?: { name?: string; job?: string }[];
};
type MovieDetails = {
  id: number;
  title: string;
  release_date: string;
  backdrop_path?: string | null;
  poster_path?: string | null;
  credits?: Credits;
};
export type CreditMatch = CatalogMatch & {
  catalogueEvidence: {
    method: "title_and_distinct_credits";
    director: string[];
    cast: string[];
  };
};

// A stored ID is only a candidate, never identity evidence. Require literal
// source evidence for exact title, medium and two independently credited people.
// Keep the old year/version/episode/sequel gates, including the retrospective rule.
export function creditCorroboratedMovie(
  identity: Identity,
  source: Source,
  transcript: string,
  stored: StoredReview,
  hit: MovieDetails,
): CreditMatch | null {
  if (
    identity.medium !== "movie" ||
    stored.medium !== "movie" ||
    stored.season !== null ||
    hit.id !== stored.id ||
    typeof hit.title !== "string" ||
    typeof hit.release_date !== "string"
  )
    return null;
  const target: CatalogMatch = {
    id: hit.id,
    title: hit.title,
    medium: "movie",
    season: null,
    releaseDate: hit.release_date,
    backdrop_path: hit.backdrop_path ?? null,
    poster_path: hit.poster_path ?? null,
  };
  if (
    catalogueTitle(identity.title ?? "", true) !==
      catalogueTitle(hit.title, true) ||
    targetIssue(identity, source, target, transcript, true)
  )
    return null;
  if (!titleMention(source.title, hit.title, true)) return null;
  // Require a direct movie cue in the video title or near the title itself
  // in the transcript. A mention in a social-media footer does not count.
  const titleKey = catalogueTitle(hit.title, true);
  const titleContext = catalogueTitle(transcript, true);
  const pos = titleContext.indexOf(titleKey);
  const context =
    pos < 0
      ? ""
      : titleContext.slice(Math.max(0, pos - 100), pos + titleKey.length + 100);
  if (
    !/\b(?:film|movie)\b/i.test(source.title) &&
    !/\b(?:film|movie)\b/.test(context)
  )
    return null;
  const present = (name: unknown): name is string =>
    typeof name === "string" &&
    name.trim().split(/\s+/).length >= 2 &&
    containsExactWords(transcript, name);
  const director = [
    ...new Set(
      (Array.isArray(hit.credits?.crew) ? hit.credits.crew : [])
        .filter((c) => c.job === "Director" && present(c.name))
        .map((c) => c.name!),
    ),
  ];
  const cast = [
    ...new Set(
      (Array.isArray(hit.credits?.cast) ? hit.credits.cast : [])
        .filter(
          (c) => typeof c.order === "number" && c.order < 12 && present(c.name),
        )
        .map((c) => c.name!),
    ),
  ];
  const distinct = new Set([...director, ...cast].map((n) => n.toLowerCase()));
  if (distinct.size < 2 || cast.length === 0) return null;
  return {
    ...target,
    catalogueEvidence: { method: "title_and_distinct_credits", director, cast },
  };
}
export async function resolveV6Target(
  identity: Identity,
  source: Source,
  key: string,
  transcript: string | undefined,
  stored: StoredReview,
  resolve = resolveTarget,
): Promise<CatalogMatch | null> {
  const normal = await resolve(identity, source, key, transcript, true);
  if (normal) return normal; // Never override a contradictory independently resolved ID.
  if (
    !key ||
    !transcript ||
    stored.medium !== "movie" ||
    identity.medium !== "movie" ||
    !Number.isSafeInteger(stored.id) ||
    stored.id <= 0
  )
    return null;
  try {
    const query = new URLSearchParams({
      api_key: key,
      language: "en-US",
      append_to_response: "credits",
    });
    const r = await fetch(
      `https://api.themoviedb.org/3/movie/${stored.id}?${query}`,
      { signal: AbortSignal.timeout(10000) },
    );
    if (!r.ok) return null;
    return creditCorroboratedMovie(
      identity,
      source,
      transcript,
      stored,
      await r.json(),
    );
  } catch {
    return null;
  }
}
export function evaluateCandidateV6(
  source: Source,
  transcript: string,
  stored: StoredReview,
  keys: { ai: string; tmdb: string },
  model = "gpt-6-luna",
): Promise<Evaluation> {
  return evaluateCandidate(
    source,
    transcript,
    stored,
    keys,
    model,
    {
      extract: (s, t, k, m, reason) =>
        extractCandidateReview(s, t, k, m, reason, true),
      resolve: (i, s, k, t) => resolveV6Target(i, s, k, t, stored),
      verify: (s, t, target, p, k, m) =>
        verifyCandidateReview(s, t, target, p, k, m, true),
    },
    true,
  );
}
