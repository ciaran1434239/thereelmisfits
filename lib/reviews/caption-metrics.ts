import type { RecoveryCaption } from "./source.ts";

export const captionMetricKeys = [
  "sources", "primaryRequests", "primarySuccesses", "primaryTimeouts",
  "fallbackRequests", "fallbackSuccesses", "failedSources", "cacheHits",
] as const;
export type CaptionMetrics = Record<(typeof captionMetricKeys)[number], number> & {
  fallbackConfigured: boolean;
};

export function emptyCaptionMetrics(fallbackConfigured: boolean): CaptionMetrics {
  return {
    sources: 0, primaryRequests: 0, primarySuccesses: 0, primaryTimeouts: 0,
    fallbackRequests: 0, fallbackSuccesses: 0, failedSources: 0, cacheHits: 0,
    fallbackConfigured,
  };
}
export function recordCaptionMetrics(metrics: CaptionMetrics, result: RecoveryCaption & { captionCache?: { status: string } }) {
  metrics.sources++;
  if (result.ok && result.captionCache?.status === "hit") metrics.cacheHits++;
  if (!result.ok) metrics.failedSources++;
  for (const check of result.captionChecks) {
    if (check.provider === "rapidapi") {
      metrics.primaryRequests += check.attempts;
      if (check.outcome === "ok") metrics.primarySuccesses++;
      if (check.outcome === "caption_timeout") metrics.primaryTimeouts++;
    } else if (check.provider === "supadata") {
      metrics.fallbackRequests += check.attempts;
      if (check.outcome === "ok") metrics.fallbackSuccesses++;
    }
  }
}
export function sanitizedCaptionMetrics(value: unknown): CaptionMetrics | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  if (typeof raw.fallbackConfigured !== "boolean") return undefined;
  const result = emptyCaptionMetrics(raw.fallbackConfigured);
  for (const name of captionMetricKeys) {
    // Existing run logs predate the cache metric.
    const n = name === "cacheHits" && raw[name] === undefined ? 0 : raw[name];
    // Three sources, at most three provider requests per source by design.
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0 || n > 9)
      return undefined;
    result[name] = n;
  }
  return result;
}
