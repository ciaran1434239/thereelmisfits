import {
  MAX_TRANSCRIPT_CHARS,
  thumbnailForVideo,
  type Source,
} from "./policy.ts";

export async function fetchVideoSource(
  videoId: string,
  key: string,
): Promise<Source | null> {
  if (!/^[\w-]{11}$/.test(videoId) || !key) return null;
  try {
    const query = new URLSearchParams({ id: videoId, part: "snippet", key });
    const response = await fetch(
      "https://www.googleapis.com/youtube/v3/videos?" + query,
      { cache: "no-store", signal: AbortSignal.timeout(10_000) },
    );
    if (!response.ok) return null;
    const item = (await response.json()).items?.find(
      (i: any) => i.id === videoId,
    );
    const s = item?.snippet;
    if (
      !s ||
      typeof s.title !== "string" ||
      typeof s.channelId !== "string" ||
      !Number.isFinite(Date.parse(s.publishedAt))
    )
      return null;
    const thumb =
      ["maxres", "standard", "high", "medium", "default"]
        .map((k) => thumbnailForVideo(videoId, s.thumbnails?.[k]?.url))
        .find(Boolean) ?? null;
    return {
      videoId,
      title: s.title,
      description:
        typeof s.description === "string" ? s.description.slice(0, 12000) : "",
      publishedAt: s.publishedAt,
      thumbnailUrl: thumb,
      channelId: s.channelId,
    };
  } catch {
    return null;
  }
}
// Keep chronological text and punctuation. Deduplicate identical rolling-caption
// overlap by token sequence; do not strip statement fragments or join separate sources.
function readWebVTT(raw: string): string | null {
  if (!/^\s*WEBVTT\b/.test(raw)) return null;
  const blocks = raw.replace(/\r/g, "").split(/\n\s*\n/);
  const tokens: string[] = [];
  let lastSpeaker: string | null = null;
  for (const block of blocks) {
    const lines = block.split("\n");
    const timing = lines.findIndex((l) => l.includes("-->"));
    if (timing < 0) continue;
    const markup = lines.slice(timing + 1).join(" ");
    let unlabelled = "";
    if (lastSpeaker && !/<v(?:\.[^\s>]+)*\s+[^>]+>/i.test(markup)) {
      unlabelled = "[Speaker: unknown] ";
      lastSpeaker = null;
    }
    const next = (unlabelled + markup)
      // WebVTT voice tags are real source evidence. Preserve them when they
      // identify a new speaker, instead of flattening a panel into one voice.
      .replace(/<v(?:\.[^\s>]+)*\s+([^>]+)>/gi, (_, name: string) => {
        const speaker = name.trim().replace(/[[\]<>]/g, "");
        if (!speaker || speaker === lastSpeaker) return "";
        lastSpeaker = speaker;
        return " [Speaker: " + speaker + "] ";
      })
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&nbsp;/g, " ")
      .replace(/&#39;/g, "'")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    let overlap = 0;
    for (let n = Math.min(40, tokens.length, next.length); n >= 3; n--) {
      if (tokens.slice(-n).join(" ") === next.slice(0, n).join(" ")) {
        overlap = n;
        break;
      }
    }
    tokens.push(...next.slice(overlap));
  }
  return tokens.join(" ").trim();
}
export function parseWebVTT(raw: string): string | null {
  const text = readWebVTT(raw);
  return text !== null &&
    text.length >= 50 &&
    text.length <= MAX_TRANSCRIPT_CHARS
    ? text
    : null;
}

export type TranscriptFailure =
  | "caption_invalid_request"
  | "caption_access_denied"
  | "caption_rate_limited"
  | "caption_not_found"
  | "caption_source_restricted"
  | "caption_no_native_track"
  | "caption_provider_error"
  | "caption_http_error"
  | "caption_network_error"
  | "caption_timeout"
  | "caption_payload_too_large"
  | "caption_format_unrecognised"
  | "caption_too_short"
  | "caption_too_long"
  | "caption_language_unavailable";
export type TranscriptFetch =
  | {
      ok: true;
      transcript: string;
      attempts: number;
      format: "webvtt" | "json_webvtt" | "supadata_segments";
    }
  | {
      ok: false;
      reason: TranscriptFailure;
      attempts: number;
      httpStatus?: number;
    };

const MAX_CAPTION_RESPONSE = 2_000_000;

type CaptionOps = { fetch: typeof fetch; pause: (ms: number) => Promise<void> };
const defaultCaptionOps = (): CaptionOps => ({
  fetch: globalThis.fetch,
  pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

async function boundedBody(response: Response): Promise<string | null> {
  if (Number(response.headers.get("content-length")) > MAX_CAPTION_RESPONSE) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  if (!response.body) return "";
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let count = 0,
    text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      count += value.byteLength;
      if (count > MAX_CAPTION_RESPONSE) {
        await reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

function captionHttpFailure(code: number): TranscriptFailure {
  return code === 401 || code === 403
    ? "caption_access_denied"
    : code === 402 || code === 429
      ? "caption_rate_limited"
      : code === 404 || code === 410
        ? "caption_not_found"
        : code >= 500
          ? "caption_provider_error"
          : "caption_http_error";
}
function captionException(e: unknown): TranscriptFailure {
  return e instanceof Error &&
    (e.name === "TimeoutError" || e.name === "AbortError")
    ? "caption_timeout"
    : "caption_network_error";
}

// Accept only actual VTT, including a bounded JSON envelope containing VTT.
// Do not turn provider messages, descriptions or arbitrary plain text into evidence.
export function decodeCaptionBody(
  raw: string,
):
  | Omit<Extract<TranscriptFetch, { ok: true }>, "attempts">
  | Omit<Extract<TranscriptFetch, { ok: false }>, "attempts"> {
  if (raw.length > MAX_CAPTION_RESPONSE)
    return { ok: false, reason: "caption_payload_too_large" };
  let vtt = raw,
    format: "webvtt" | "json_webvtt" = "webvtt";
  if (!/^\s*WEBVTT\b/.test(vtt)) {
    try {
      const o = JSON.parse(raw);
      const fields = [
        o,
        o?.webvtt,
        o?.vtt,
        o?.data,
        o?.data?.webvtt,
        o?.data?.vtt,
      ];
      const found = fields.find(
        (x) => typeof x === "string" && /^\s*WEBVTT\b/.test(x),
      );
      if (!found) return { ok: false, reason: "caption_format_unrecognised" };
      vtt = found;
      format = "json_webvtt";
    } catch {
      return { ok: false, reason: "caption_format_unrecognised" };
    }
  }
  const transcript = readWebVTT(vtt);
  if (transcript === null)
    return { ok: false, reason: "caption_format_unrecognised" };
  if (transcript.length < 50) return { ok: false, reason: "caption_too_short" };
  if (transcript.length > MAX_TRANSCRIPT_CHARS)
    return { ok: false, reason: "caption_too_long" };
  return { ok: true, transcript, format };
}

export async function fetchTranscriptDetailed(
  videoId: string,
  key: string,
  ops: CaptionOps = defaultCaptionOps(),
  // Only preview callers opt into the longer second attempt.
  timeouts: readonly [number, number] = [20_000, 20_000],
  maxAttempts: 1 | 2 = 2,
): Promise<TranscriptFetch> {
  if (!key || !/^[\w-]{11}$/.test(videoId))
    return { ok: false, reason: "caption_invalid_request", attempts: 0 };
  const host =
    "youtube-captions-transcript-subtitles-video-combiner.p.rapidapi.com";
  let failure: TranscriptFetch = {
    ok: false,
    reason: "caption_network_error",
    attempts: 0,
  };
  for (let attempts = 1; attempts <= maxAttempts; attempts++) {
    try {
      const response = await ops.fetch(
        `https://${host}/download-webvtt/${videoId}?language=en&response_mode=default`,
        {
          headers: { "x-rapidapi-host": host, "x-rapidapi-key": key },
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(timeouts[attempts - 1]!),
        },
      );
      if (response.ok) {
        const raw = await boundedBody(response);
        if (raw === null)
          return { ok: false, reason: "caption_payload_too_large", attempts };
        return { ...decodeCaptionBody(raw), attempts };
      }
      const code = response.status;
      failure = {
        ok: false,
        attempts,
        httpStatus: code,
        reason: captionHttpFailure(code),
      };
      // Quota and auth problems should not spend additional calls. Only
      // transient network/provider errors are retried once.
      if (code < 500) return failure;
    } catch (e) {
      failure = {
        ok: false,
        attempts,
        reason: captionException(e),
      };
    }
    if (attempts < maxAttempts) await ops.pause(500);
  }
  return failure;
}
export async function fetchTranscript(
  videoId: string,
  key: string,
): Promise<string | null> {
  const result = await fetchTranscriptDetailed(videoId, key);
  return result.ok ? result.transcript : null;
}

// Optional recovery-only native-caption fallback. No generated transcription,
// no audio downloads, no arbitrary URLs or provider-supplied redirects.
// Contract: https://docs.supadata.ai/get-transcript (text=false, mode=native).
export function decodeSupadataCaption(raw: string): TranscriptFetch {
  const fail = (reason: TranscriptFailure): TranscriptFetch => ({
    ok: false,
    reason,
    attempts: 1,
  });
  if (raw.length > MAX_CAPTION_RESPONSE)
    return fail("caption_payload_too_large");
  try {
    const o = JSON.parse(raw);
    if (!o || !Array.isArray(o.content) || typeof o.lang !== "string")
      return fail("caption_format_unrecognised");
    const english = (lang: unknown) =>
      typeof lang === "string" && /^en(?:-[a-z]{2})?$/i.test(lang);
    if (!english(o.lang)) return fail("caption_language_unavailable");
    let lastOffset = -1;
    const lines: string[] = [];
    for (const segment of o.content) {
      if (
        !segment ||
        typeof segment.text !== "string" ||
        !Number.isFinite(segment.offset) ||
        segment.offset < 0 ||
        segment.offset < lastOffset ||
        !Number.isFinite(segment.duration) ||
        segment.duration < 0 ||
        !english(segment.lang)
      )
        return fail("caption_format_unrecognised");
      lastOffset = segment.offset;
      lines.push(segment.text.trim());
    }
    const transcript = lines
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (transcript.length < 50) return fail("caption_too_short");
    if (transcript.length > MAX_TRANSCRIPT_CHARS)
      return fail("caption_too_long");
    return { ok: true, transcript, attempts: 1, format: "supadata_segments" };
  } catch {
    return fail("caption_format_unrecognised");
  }
}
async function fetchNativeFallback(
  videoId: string,
  key: string,
  ops: CaptionOps,
): Promise<TranscriptFetch> {
  try {
    const query = new URLSearchParams({
      url: `https://www.youtube.com/watch?v=${videoId}`,
      lang: "en",
      text: "false",
      mode: "native",
    });
    const response = await ops.fetch(
      "https://api.supadata.ai/v1/transcript?" + query,
      {
        headers: { "x-api-key": key },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(25_000),
      },
    );
    // Supadata uses 403 for a restricted resource, unlike an invalid key (401).
    // Require its documented structured error code before treating it as source-
    // specific. An opaque 403 still stops the worker as a possible auth failure.
    // 206 can confirm that no native caption track exists; do not generate audio.
    // https://docs.supadata.ai/errors/forbidden
    // https://docs.supadata.ai/errors/transcript-unavailable
    if (response.status !== 200) {
      let reason = response.status === 206
        ? "caption_not_found" as TranscriptFailure
        : captionHttpFailure(response.status);
      if (response.status === 403 || response.status === 206) {
        try {
          const raw = await boundedBody(response);
          const error = raw === null ? null : JSON.parse(raw);
          if (response.status === 403 && error?.error === "forbidden")
            reason = "caption_source_restricted";
          if (response.status === 206 && error?.error === "transcript-unavailable")
            reason = "caption_no_native_track";
        } catch {
          // A malformed error body is not evidence of a source restriction.
        }
      } else {
        await response.body?.cancel().catch(() => {});
      }
      return { ok: false, attempts: 1, httpStatus: response.status, reason };
    }
    const raw = await boundedBody(response);
    return raw === null
      ? { ok: false, reason: "caption_payload_too_large", attempts: 1 }
      : decodeSupadataCaption(raw);
  } catch (e) {
    return { ok: false, reason: captionException(e), attempts: 1 };
  }
}
export type CaptionAttempt = {
  provider: "rapidapi" | "supadata";
  attempts: number;
  outcome: "ok" | TranscriptFailure;
  httpStatus?: number;
};
export type RecoveryCaption = TranscriptFetch & {
  captionChecks: CaptionAttempt[];
};
const describeCaption = (
  provider: CaptionAttempt["provider"],
  result: TranscriptFetch,
): CaptionAttempt => ({
  provider,
  attempts: result.attempts,
  outcome: result.ok ? "ok" : result.reason,
  ...(!result.ok && result.httpStatus !== undefined
    ? { httpStatus: result.httpStatus }
    : {}),
});
export async function fetchRecoveryTranscript(
  videoId: string,
  rapidKey: string,
  fallbackKey?: string,
  ops: CaptionOps = defaultCaptionOps(),
  strategy: "recovery" | "scheduled" = "recovery",
): Promise<RecoveryCaption> {
  const primary = await fetchTranscriptDetailed(
    videoId,
    rapidKey,
    ops,
    [20_000, 35_000],
    // A scheduled worker should not spend another 35 seconds waiting on
    // the same timed-out provider when a native fallback is configured.
    strategy === "scheduled" && fallbackKey?.trim() ? 1 : 2,
  );
  const captionChecks = [describeCaption("rapidapi", primary)];
  // Don't mask credential/quota problems or retry an invalid/oversized source.
  const eligible: TranscriptFailure[] = [
    "caption_timeout",
    "caption_network_error",
    "caption_provider_error",
    "caption_not_found",
    "caption_format_unrecognised",
    "caption_too_short",
  ];
  if (primary.ok || !fallbackKey?.trim() || !eligible.includes(primary.reason))
    return { ...primary, captionChecks };
  const fallback = await fetchNativeFallback(videoId, fallbackKey.trim(), ops);
  captionChecks.push(describeCaption("supadata", fallback));
  return {
    ...fallback,
    captionChecks,
    attempts: primary.attempts + fallback.attempts,
  };
}

// Keep the manual recovery behaviour intact. The scheduled path is limited
// to one primary and one native fallback request when both are configured.
export function fetchScheduledTranscript(
  videoId: string,
  rapidKey: string,
  fallbackKey?: string,
  ops: CaptionOps = defaultCaptionOps(),
) {
  return fetchRecoveryTranscript(videoId, rapidKey, fallbackKey, ops, "scheduled");
}
