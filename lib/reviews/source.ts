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

type TranscriptFailure =
  | "caption_invalid_request"
  | "caption_access_denied"
  | "caption_rate_limited"
  | "caption_not_found"
  | "caption_provider_error"
  | "caption_http_error"
  | "caption_network_error"
  | "caption_timeout"
  | "caption_payload_too_large"
  | "caption_format_unrecognised"
  | "caption_too_short"
  | "caption_too_long";
export type TranscriptFetch =
  | {
      ok: true;
      transcript: string;
      attempts: number;
      format: "webvtt" | "json_webvtt";
    }
  | {
      ok: false;
      reason: TranscriptFailure;
      attempts: number;
      httpStatus?: number;
    };

const MAX_CAPTION_RESPONSE = 2_000_000;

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
  ops: { fetch: typeof fetch; pause: (ms: number) => Promise<void> } = {
    fetch: globalThis.fetch,
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  },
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
  for (let attempts = 1; attempts <= 2; attempts++) {
    try {
      const response = await ops.fetch(
        `https://${host}/download-webvtt/${videoId}?language=en&response_mode=default`,
        {
          headers: { "x-rapidapi-host": host, "x-rapidapi-key": key },
          cache: "no-store",
          signal: AbortSignal.timeout(20_000),
        },
      );
      if (response.ok) {
        const length = Number(response.headers.get("content-length"));
        if (length > MAX_CAPTION_RESPONSE)
          return { ok: false, reason: "caption_payload_too_large", attempts };
        return { ...decodeCaptionBody(await response.text()), attempts };
      }
      const code = response.status;
      failure = {
        ok: false,
        attempts,
        httpStatus: code,
        reason:
          code === 401 || code === 403
            ? "caption_access_denied"
            : code === 429
              ? "caption_rate_limited"
              : code === 404 || code === 410
                ? "caption_not_found"
                : code >= 500
                  ? "caption_provider_error"
                  : "caption_http_error",
      };
      // Quota and auth problems should not spend additional calls. Only
      // transient network/provider errors are retried once.
      if (code < 500) return failure;
    } catch (e) {
      failure = {
        ok: false,
        attempts,
        reason:
          e instanceof Error &&
          (e.name === "TimeoutError" || e.name === "AbortError")
            ? "caption_timeout"
            : "caption_network_error",
      };
    }
    if (attempts === 1) await ops.pause(500);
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
