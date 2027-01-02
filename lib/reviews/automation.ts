import { createHash, timingSafeEqual } from "node:crypto";
import { sanitizedCaptionMetrics } from "./caption-metrics.ts";
export type AutomationStage = "intake" | "verify";
export const AUTOMATION_INTAKE_LIMIT = 6;
export const AUTOMATION_VERIFY_LIMIT = 3;
export const AUTOMATION_LOOKBACK_HOURS = 168;
export const AUTOMATION_PAGES = 2;

export function authorizedAutomation(
  enabled: string | undefined,
  token: string | undefined,
  authorization: string | null,
) {
  if (
    enabled !== "true" ||
    !token ||
    token.length < 32 ||
    !authorization?.startsWith("Bearer ")
  )
    return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(token), digest(authorization.slice(7)));
}

export function automationStage(body: unknown): AutomationStage | null {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1
  )
    return null;
  const stage = (body as { stage?: unknown }).stage;
  return stage === "intake" || stage === "verify" ? stage : null;
}
export function automationParams(stage: AutomationStage) {
  return new URLSearchParams(
    stage === "intake"
      ? {
          automation: "1",
          since: String(AUTOMATION_LOOKBACK_HOURS),
          pages: String(AUTOMATION_PAGES),
        }
      : { automation: "1", limit: String(AUTOMATION_VERIFY_LIMIT) },
  );
}

// No source titles, excerpts, credentials or provider error bodies in run logs.
export function automationSummary(
  stage: AutomationStage,
  data: unknown,
  ok: boolean,
) {
  const d =
    data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const count = (key: string) =>
    typeof d[key] === "number" &&
    Number.isSafeInteger(d[key]) &&
    Number(d[key]) >= 0
      ? Number(d[key])
      : 0;
  const reason =
    typeof d.stoppedReason === "string" &&
    /^[a-z0-9_]{1,100}$/.test(d.stoppedReason)
      ? d.stoppedReason
      : null;
  const discovery =
    d.discovery && typeof d.discovery === "object"
      ? (d.discovery as Record<string, unknown>)
      : {};
  const unvisited =
    typeof discovery.unvisitedSources === "number" &&
    Number.isSafeInteger(discovery.unvisitedSources) &&
    Number(discovery.unvisitedSources) >= 0
      ? Number(discovery.unvisitedSources)
      : 0;
  const incomplete =
    typeof discovery.channelsIncomplete === "number" &&
    Number.isSafeInteger(discovery.channelsIncomplete) &&
    Number(discovery.channelsIncomplete) >= 0
      ? Number(discovery.channelsIncomplete)
      : 0;
  const success = ok && d.success === true;
  const discoveryBlocked =
    stage === "intake" &&
    count("channelFailures") > 0 &&
    discovery.channelsRead === 0;
  const stopped = !!reason || d.timedOut === true || discoveryBlocked;
  return {
    status: !success
      ? ("failed" as const)
      : stopped
        ? ("stopped" as const)
        : ("completed" as const),
    summary:
      stage === "intake"
        ? {
            reason: !success
              ? "stage_failed"
              : (reason ??
                (d.timedOut === true
                  ? "time_budget"
                  : discoveryBlocked
                    ? "discovery_unavailable"
                    : null)),
            attempted: count("attempted"),
            queued: count("added"),
            held: count("needsReview"),
            skipped: count("skipped"),
            deferred: count("deferred"),
            channelFailures: count("channelFailures"),
            unvisited,
            ...(typeof d.queuedDiscoverySources === "number"
              ? {
                  storedDiscoverySources: count("storedDiscoverySources"),
                  queueSampleUnvisited: count("queueSampleUnvisited"),
                  channelsScheduled: count("channelsScheduled"),
                  rosterChannels: count("rosterChannels"),
                  ...(d.selectedPriorities && typeof d.selectedPriorities === "object"
                    ? { selectedPriorities: Object.fromEntries(
                      ["due","film","review","other","background"].map(tier => {
                        const v = (d.selectedPriorities as Record<string, unknown>)[tier];
                        return [tier, typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0];
                      }),
                    ) }
                    : {}),
                }
              : {}),
            channelsIncomplete: incomplete,
            budgetReached: d.budgetReached === true,
          }
        : {
            reason: !success ? "stage_failed" : reason,
            processed: count("processed"),
            verified: count("enriched"),
            held: count("held"),
            missing: count("noContent"),
            failed: count("failed"),
            deferred: count("deferred"),
            ...(sanitizedCaptionMetrics(d.captionMetrics) ? { captionMetrics: sanitizedCaptionMetrics(d.captionMetrics) } : {}),
          },
  };
}
