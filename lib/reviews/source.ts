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
export function parseWebVTT(raw: string): string | null {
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
  const text = tokens.join(" ").trim();
  return text.length >= 50 && text.length <= MAX_TRANSCRIPT_CHARS ? text : null;
}
export async function fetchTranscript(
  videoId: string,
  key: string,
): Promise<string | null> {
  if (!key || !/^\w[\w-]{10}$|^-[\w-]{10}$/.test(videoId)) return null;
  const host =
    "youtube-captions-transcript-subtitles-video-combiner.p.rapidapi.com";
  try {
    const response = await fetch(
      `https://${host}/download-webvtt/${videoId}?language=en&response_mode=default`,
      {
        headers: { "x-rapidapi-host": host, "x-rapidapi-key": key },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      },
    );
    return response.ok ? parseWebVTT(await response.text()) : null;
  } catch {
    return null;
  }
}
