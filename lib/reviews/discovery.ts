import { isBlocklisted } from "../sync-helpers.ts";
import { validVideoId } from "./ingestion-policy.ts";

export type Upload = { id: string; title: string };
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
) {
  const discovered = new Map<string, Upload>();
  const candidates = new Map<string, Upload>();
  const dateUnknown = new Set<string>();
  let token: string | undefined;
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
  };
}
