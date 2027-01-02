// Server-side private caption cache for local preview and scheduled verification. Never import from a client component at runtime.
// Store only validated source captions, not model conclusions, API keys or DB rows.
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, readdir, rename, unlink } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import { MAX_TRANSCRIPT_CHARS } from "./policy.ts";
import {
  fetchRecoveryTranscript,
  type CaptionAttempt,
  type RecoveryCaption,
} from "./source.ts";

export const CAPTION_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const CAPTION_CACHE_MAX_ENTRIES = 256;
const VERSION = 1;
const MAX_FILE_BYTES = 800_000;
const formats = ["webvtt", "json_webvtt", "supadata_segments"] as const;
type Format = (typeof formats)[number];
type Provider = CaptionAttempt["provider"];
type CachedSource = {
  version: number;
  videoId: string;
  channelId: string;
  language: "en";
  fetchedAt: number;
  provider: Provider;
  format: Format;
  transcript: string;
};
export type CaptionCacheInfo = {
  status: "hit" | "saved" | "not_saved" | "unavailable";
  provider?: Provider;
  fetchedAt?: string;
};
type CachedRecovery = RecoveryCaption & { captionCache: CaptionCacheInfo };
type Options = {
  directory?: string;
  now?: () => number;
  retrieve?: typeof fetchRecoveryTranscript;
};
// Only the server's isolated worker supplies this path, never request data.
export function scheduledCaptionDirectory(configured: string | undefined) {
  return configured && isAbsolute(configured) && basename(configured) === ".review-cache-private"
    ? configured : undefined;
}
const hash = (value: string) =>
  createHash("sha256").update(value, "utf8").digest("hex");
const validTranscript = (value: unknown): value is string =>
  typeof value === "string" &&
  value.trim().length >= 50 &&
  value.length <= MAX_TRANSCRIPT_CHARS;
const validFormat = (provider: unknown, format: unknown) =>
  (provider === "rapidapi" &&
    (format === "webvtt" || format === "json_webvtt")) ||
  (provider === "supadata" && format === "supadata_segments");

async function privateDirectory(directory: string) {
  await mkdir(directory, { mode: 0o700, recursive: true });
  const stat = await lstat(directory);
  return stat.isDirectory() && !stat.isSymbolicLink() && !(stat.mode & 0o077);
}
async function readEntry(
  path: string,
  videoId: string,
  channelId: string,
  now: number,
): Promise<CachedSource | null> {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.mode & 0o077 || stat.size > MAX_FILE_BYTES)
      return null;
    // Read a bounded buffer even if the file changed after stat.
    const buffer = Buffer.alloc(MAX_FILE_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(
        buffer,
        length,
        buffer.length - length,
        length,
      );
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > MAX_FILE_BYTES) return null;
    const envelope = JSON.parse(buffer.toString("utf8", 0, length));
    if (
      typeof envelope.payload !== "string" ||
      hash(envelope.payload) !== envelope.sha256
    )
      return null;
    const item = JSON.parse(envelope.payload) as CachedSource;
    if (
      item.version !== VERSION ||
      item.videoId !== videoId ||
      item.channelId !== channelId ||
      item.language !== "en" ||
      !Number.isSafeInteger(item.fetchedAt) ||
      item.fetchedAt > now ||
      now - item.fetchedAt >= CAPTION_CACHE_TTL_MS ||
      !validFormat(item.provider, item.format) ||
      !validTranscript(item.transcript)
    )
      return null;
    return item;
  } finally {
    await file.close();
  }
}
async function writeEntry(path: string, item: CachedSource) {
  const payload = JSON.stringify(item);
  const raw = JSON.stringify({ payload, sha256: hash(payload) });
  if (Buffer.byteLength(raw) > MAX_FILE_BYTES) return false;
  const temp = path + "." + randomUUID() + ".tmp";
  try {
    const file = await open(temp, "wx", 0o600);
    try {
      await file.writeFile(raw, "utf8");
    } finally {
      await file.close();
    }
    await rename(temp, path);
    return true;
  } finally {
    await unlink(temp).catch(() => {});
  }
}

// Best-effort cleanup on cache writes. Do not delete unrelated files, follow
// symlinks, or evict the file just saved. Expired entries are never served.
async function pruneCache(directory: string, keep: string) {
  const files = (await readdir(directory, { withFileTypes: true }))
    .filter(d => d.isFile() && /^[\w-]{11}\.json$/.test(d.name));
  const entries = (await Promise.all(files.map(async d => {
    const path = join(directory, d.name);
    const stat = await lstat(path).catch(() => null);
    return stat?.isFile() ? { path, modified: stat.mtimeMs } : null;
  }))).filter(e => e !== null).sort((a,b) => b.modified - a.modified);
  const now = Date.now();
  const others = entries.filter(e => e.path !== keep);
  await Promise.all(others.filter((e,i) =>
    now - e.modified >= CAPTION_CACHE_TTL_MS || i >= CAPTION_CACHE_MAX_ENTRIES - 1
  ).map(e => unlink(e.path).catch(() => {})));
}

// Call only after fresh video metadata has confirmed the exact stored channel.
// A cache hit skips caption-provider calls, not identity or AI verification.
export async function fetchCachedRecoveryTranscript(
  videoId: string,
  channelId: string,
  rapidKey: string,
  fallbackKey?: string,
  options: Options = {},
): Promise<CachedRecovery> {
  const retrieve = options.retrieve ?? fetchRecoveryTranscript;
  const now = options.now ?? Date.now;
  const directory =
    options.directory ?? join(process.cwd(), ".review-cache-private");
  let path: string | null = null;
  if (/^[\w-]{11}$/.test(videoId) && channelId && channelId.length <= 128) {
    try {
      if (await privateDirectory(directory)) {
        path = join(directory, videoId + ".json");
        const item = await readEntry(path, videoId, channelId, now()).catch(
          () => null,
        );
        if (item)
          return {
            ok: true,
            transcript: item.transcript,
            format: item.format,
            attempts: 0,
            captionChecks: [],
            captionCache: {
              status: "hit",
              provider: item.provider,
              fetchedAt: new Date(item.fetchedAt).toISOString(),
            },
          };
      }
    } catch {
      path = null;
    }
  }
  const result = await retrieve(videoId, rapidKey, fallbackKey);
  if (!result.ok)
    return {
      ...result,
      captionCache: { status: path ? "not_saved" : "unavailable" },
    };
  const provider = result.captionChecks.find(
    (check) => check.outcome === "ok",
  )?.provider;
  const fetchedAt = now();
  const saved =
    !!path &&
    !!provider &&
    validFormat(provider, result.format) &&
    validTranscript(result.transcript) &&
    (await writeEntry(path, {
      version: VERSION,
      videoId,
      channelId,
      language: "en",
      fetchedAt,
      provider,
      format: result.format,
      transcript: result.transcript,
    }).catch(() => false));
  if (saved && path) await pruneCache(directory, path).catch(() => {});
  return {
    ...result,
    captionCache: {
      status: saved ? "saved" : path ? "not_saved" : "unavailable",
      ...(provider ? { provider } : {}),
      fetchedAt: new Date(fetchedAt).toISOString(),
    },
  };
}

// Read only: never fetch a provider, create a directory, or charge for captions.
export async function readCachedCaption(
  videoId: string,
  channelId: string,
  options: Pick<Options, "directory" | "now"> = {},
): Promise<string | null> {
  if (!/^[\w-]{11}$/.test(videoId) || !channelId || channelId.length > 128)
    return null;
  const directory =
    options.directory ?? join(process.cwd(), ".review-cache-private");
  try {
    const stat = await lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink() || stat.mode & 0o077)
      return null;
    return (
      (
        await readEntry(
          join(directory, videoId + ".json"),
          videoId,
          channelId,
          (options.now ?? Date.now)(),
        )
      )?.transcript ?? null
    );
  } catch {
    return null;
  }
}
