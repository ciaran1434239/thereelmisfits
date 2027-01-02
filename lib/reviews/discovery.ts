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
