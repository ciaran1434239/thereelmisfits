import { isBlocklisted } from "../sync-helpers.ts";
import { validVideoId } from "./ingestion-policy.ts";

export type Upload = { id: string; title: string; publishedAt?: string };
type PlaylistItem = {
  contentDetails?: { videoId?: unknown; videoPublishedAt?: unknown };
  snippet?: {
    resourceId?: { videoId?: unknown };
    publishedAt?: unknown;
    title?: unknown;
  };
};
export type DiscoveryPage = {
  discovered: Upload[];
  candidates: Upload[];
  dateUnknown: string[];
  allOlder: boolean;
};

// Only the bounded playlist page and selected time window are measured.
// Unknown dates are reported separately; a single old upload is not proof
// that every later page is old (private/scheduled uploads can be out of order).
export function scanPlaylistPage(
  items: PlaylistItem[],
  cutoff: number,
): DiscoveryPage {
  const discovered = new Map<string, Upload>();
  const candidates = new Map<string, Upload>();
  const dateUnknown = new Set<string>();
  let allOlder = cutoff > 0 && items.length > 0;
  for (const item of items) {
    const id =
      item?.contentDetails?.videoId ?? item?.snippet?.resourceId?.videoId;
    const rawDate =
      item?.contentDetails?.videoPublishedAt ?? item?.snippet?.publishedAt;
    const date = typeof rawDate === "string" ? Date.parse(rawDate) : NaN;
    if (!Number.isFinite(date) || date >= cutoff) allOlder = false;
    if (!validVideoId(id)) continue;
    if (cutoff && !Number.isFinite(date)) {
      dateUnknown.add(id);
      continue;
    }
    if (cutoff && date < cutoff) continue;
    const upload = {
      id,
      title: typeof item?.snippet?.title === "string" ? item.snippet.title : "",
      ...(Number.isFinite(date)
        ? { publishedAt: new Date(date).toISOString() }
        : {}),
    };
    discovered.set(id, upload);
    if (!isBlocklisted(upload.title)) candidates.set(id, upload);
  }
  return {
    discovered: [...discovered.values()],
    candidates: [...candidates.values()],
    dateUnknown: [...dateUnknown],
    allOlder,
  };
}
export function summarizeDiscovery(input: {
  discovered: Iterable<string>;
  dateUnknown: Iterable<string>;
  candidates: Iterable<string>;
  visited: Iterable<string>;
  channels: number;
  channelsRead: number;
  channelsIncomplete: number;
}) {
  const discovered = new Set(input.discovered),
    candidates = new Set(input.candidates),
    visited = new Set(input.visited);
  const excludedByFormat = [...discovered].filter(
    (id) => !candidates.has(id),
  ).length;
  return {
    discoveredSources: discovered.size,
    excludedByFormat,
    unknownDateSources: [...new Set(input.dateUnknown)].filter(
      (id) => !discovered.has(id),
    ).length,
    candidateSources: candidates.size,
    unvisitedSources: [...candidates].filter((id) => !visited.has(id)).length,
    channels: input.channels,
    channelsRead: input.channelsRead,
    channelsIncomplete: input.channelsIncomplete,
  };
}

export async function fetchPlaylistVideos(
  playlistId: string,
  key: string,
  pages: number,
  cutoff: number,
  deadline: number,
  fetcher: typeof fetch = fetch,
  clock: () => number = Date.now,
  startToken?: string,
) {
  const discovered = new Map<string, Upload>();
  const candidates = new Map<string, Upload>();
  const dateUnknown = new Set<string>();
  let token = startToken;
  let pagesRead = 0;
  let failed = false;
  let complete = false;
  for (let page = 0; page < pages; page++) {
    const remaining = deadline - clock();
    if (remaining <= 0) break;
    const query = new URLSearchParams({
      key,
      playlistId,
      part: "snippet,contentDetails",
      maxResults: "50",
    });
    if (token) query.set("pageToken", token);
    try {
      const res = await fetcher(
        "https://www.googleapis.com/youtube/v3/playlistItems?" + query,
        {
          cache: "no-store",
          signal: AbortSignal.timeout(Math.min(12000, remaining)),
        },
      );
      if (!res.ok) throw Error("playlist_unavailable");
      const data = await res.json();
      if (!Array.isArray(data.items)) throw Error("playlist_unavailable");
      pagesRead++;
      const found = scanPlaylistPage(data.items, cutoff);
      for (const upload of found.discovered) discovered.set(upload.id, upload);
      for (const upload of found.candidates) candidates.set(upload.id, upload);
      for (const id of found.dateUnknown) dateUnknown.add(id);
      token = data.nextPageToken;
      if (!token || found.allOlder) {
        complete = true;
        break;
      }
    } catch {
      // Preserve pages already read if a later page fails.
      failed = true;
      break;
    }
  }
  return {
    discovered: [...discovered.values()],
    candidates: [...candidates.values()],
    dateUnknown: [...dateUnknown],
    pagesRead,
    failed,
    complete,
    nextPageToken: complete ? undefined : token,
  };
}

// Breadth-first playlist scanning: visit each channel's first page before
// taking any deeper page. The shared deadline bounds the whole discovery pass,
// and at most three cheap YouTube requests run concurrently. Paid classifier
// calls remain sequential and subject to the separate intake budget.
type PlaylistProgress = {
  discovered: Map<string, Upload>;
  candidates: Map<string, Upload>;
  dateUnknown: Set<string>;
  pagesRead: number;
  failed: boolean;
  complete: boolean;
  nextPageToken?: string;
};
export async function discoverChannelPlaylists(
  playlistIds: string[],
  key: string,
  pages: number,
  cutoff: number,
  deadline: number,
  fetcher: typeof fetch = fetch,
  clock: () => number = Date.now,
) {
  const states = new Map<string, PlaylistProgress>();
  for (const id of playlistIds)
    if (!states.has(id))
      states.set(id, {
        discovered: new Map(),
        candidates: new Map(),
        dateUnknown: new Set(),
        pagesRead: 0,
        failed: false,
        complete: false,
      });
  const concurrency = 3;
  outer: for (let depth = 0; depth < pages; depth++) {
    const active = [...states.entries()].filter(
      ([, state]) => !state.complete && !state.failed,
    );
    if (!active.length) break;
    for (let i = 0; i < active.length; i += concurrency) {
      if (clock() >= deadline) break outer;
      await Promise.all(
        active.slice(i, i + concurrency).map(async ([id, state]) => {
          const result = await fetchPlaylistVideos(
            id,
            key,
            1,
            cutoff,
            deadline,
            fetcher,
            clock,
            state.nextPageToken,
          );
          state.pagesRead += result.pagesRead;
          state.failed = result.failed;
          state.complete = result.complete;
          state.nextPageToken = result.nextPageToken;
          for (const upload of result.discovered)
            state.discovered.set(upload.id, upload);
          for (const upload of result.candidates)
            state.candidates.set(upload.id, upload);
          for (const videoId of result.dateUnknown)
            state.dateUnknown.add(videoId);
        }),
      );
    }
  }
  return new Map(
    [...states].map(([id, state]) => [
      id,
      {
        discovered: [...state.discovered.values()],
        candidates: [...state.candidates.values()],
        dateUnknown: [...state.dateUnknown],
        pagesRead: state.pagesRead,
        failed: state.failed,
        complete: state.complete,
      },
    ]),
  );
}

// These are spending priorities, NOT eligibility decisions. Unmarked titles
// deliberately receive slots because some critics use opinionated headlines
// instead of the word "review". No source is discarded or scored here.
type IntakeUpload = Upload & { due?: boolean };
type Work<T> = { creator: T; uploads: IntakeUpload[] };
type PlannedSource<T> = { creator: T; upload: IntakeUpload };
type Priority = "due" | "review" | "other";

export function intakePriority(upload: IntakeUpload): Priority {
  if (upload.due) return "due";
  return /\breview\b/i.test(upload.title) &&
    !/\b(?:trailer reaction|trailer breakdown|review bomb(?:ing|ed)?|roundup|tier list|rank(?:ed|ing)|top\s+\d+)\b/i.test(
      upload.title,
    )
    ? "review"
    : "other";
}

// Scheduled intake is film-only. Prefer explicit whole-film review framing,
// while retaining generic and opinion-led titles. A suspected non-film or
// roundup title is a low spending priority, not an eligibility decision.
export type FilmIntakePriority = "due" | "film" | "review" | "other" | "background";

export function filmIntakePriority(upload: IntakeUpload): FilmIntakePriority {
  if (upload.due) return "due";
  const title = upload.title;
  if (
    /\b(?:seasons?\s+\d+|(?:episodes?|eps?\.?)\s*\d+|s\d{1,2}e\d{1,3}|(?:tv|web|(?:television|anime))\s+(?:series|show)\s+review|(?:series|season|episode)\s+review|trailer\s+(?:review|reaction|breakdown)|review\s+roundup|tier\s+list|box\s+office|charts\s+with\s+dan|friday\s+night\s+tights|honou?rable\s+mentions)\b/i.test(title) ||
    /\b(?:top\s+\d+|(?:best|worst|most\s+anticipated|most\s+underrated)\s+(?:\w+\s+){0,2}(?:movies|films|shows|games)\b|rank(?:ed|ing)\s+(?:every|all|the\s+best))\b/i.test(title)
  ) return "background";
  if (/\b(?:movie|film)\s+reviews?\b/i.test(title)) return "film";
  return intakePriority(upload) === "review" ? "review" : "other";
}

export function* orderFilmIntakeCandidates<T>(
  work: Work<T>[],
): Generator<PlannedSource<T>> {
  const tiers = ["due", "film", "review", "other", "background"] as const;
  const pools = Object.fromEntries(tiers.map(t => [t, []])) as unknown as
    Record<FilmIntakePriority, PlannedSource<T>[][]>;
  for (const { creator, uploads } of work) {
    const queues = Object.fromEntries(tiers.map(t => [t, []])) as unknown as
      Record<FilmIntakePriority, PlannedSource<T>[]>;
    for (const upload of uploads)
      queues[filmIntakePriority(upload)].push({ creator, upload });
    for (const tier of tiers)
      if (queues[tier].length) pools[tier].push(queues[tier]);
  }
  function* roundRobin(queues: PlannedSource<T>[][]) {
    for (let i = 0; queues.some(q => q.length > i); i++)
      for (const q of queues) if (q[i]) yield q[i]!;
  }
  const it = {
    due: roundRobin(pools.due),
    film: roundRobin(pools.film),
    review: roundRobin(pools.review),
    other: roundRobin(pools.other),
    background: roundRobin(pools.background),
  };
  // Six-slot budget: up to three explicit film reviews; one due retry,
  // one generic review and one opinion-led title when available.
  // Unused slots fall through to the remaining pools. Background titles
  // still remain available when higher-priority work has been exhausted.
  const pattern = ["due", "film", "film", "review", "film", "other"] as const;
  while (true) {
    let found = false;
    for (const tier of pattern) {
      let next = it[tier].next();
      if (next.done) {
        for (const fallback of ["film", "review", "other", "due"] as const) {
          if (fallback === tier) continue;
          next = it[fallback].next();
          if (!next.done) break;
        }
      }
      if (!next.done) {
        found = true;
        yield next.value;
      }
    }
    if (!found) break;
  }
  yield* it.background;
}

export function* orderIntakeCandidates<T>(
  work: Work<T>[],
): Generator<PlannedSource<T>> {
  // Round-robin within each pool so a prolific creator cannot monopolize
  // a priority. Then interleave pools with a free slot for unmarked titles.
  const pools: Record<Priority, PlannedSource<T>[][]> = {
    due: [],
    review: [],
    other: [],
  };
  for (const { creator, uploads } of work) {
    const channel: Record<Priority, PlannedSource<T>[]> = {
      due: [],
      review: [],
      other: [],
    };
    for (const upload of uploads)
      channel[intakePriority(upload)].push({ creator, upload });
    for (const tier of ["due", "review", "other"] as const) {
      if (channel[tier].length) pools[tier].push(channel[tier]);
    }
  }
  function* roundRobin(queues: PlannedSource<T>[][]) {
    for (let i = 0; queues.some((q) => q.length > i); i++) {
      for (const queue of queues) if (queue[i]) yield queue[i]!;
    }
  }
  const iterators = {
    due: roundRobin(pools.due),
    review: roundRobin(pools.review),
    other: roundRobin(pools.other),
  };
  const pattern = ["due", "review", "other", "review"] as const;
  while (true) {
    let found = false;
    for (const tier of pattern) {
      const next = iterators[tier].next();
      if (!next.done) {
        found = true;
        yield next.value;
      }
    }
    if (!found) return;
  }
}
