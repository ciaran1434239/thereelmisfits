// Retry budgets apply to each source and stage, never to the entire catalogue.
export const MAX_AUTOMATIC_ATTEMPTS = 3;
export const MAX_IMPORT_ATTEMPTS_PER_RUN = 24;
export type IntakeStage = "intake" | "verify";
export type JobStatus =
  | "working"
  | "retry"
  | "attention"
  | "held"
  | "not_review"
  | "duplicate"
  | "queued"
  | "verified";
export type JobOutcome = {
  status: Exclude<JobStatus, "working">;
  reason: string;
  nextAttemptAt: string | null;
};
export const providerBlocked = (reason: string) =>
  [
    "caption_access_denied",
    "caption_rate_limited",
    "classification_unavailable",
    "extraction_unavailable",
    "verification_unavailable",
    "catalogue_access_denied",
    "catalogue_rate_limited",
    "catalogue_provider_error",
    "catalogue_request_rejected",
    "catalogue_timeout",
    "catalogue_network_error",
  ].includes(reason) ||
  /^(classification|extraction|verification)_(access_denied|rate_limited|provider_error|request_rejected|timeout|network_error)$/.test(reason);
export function retryOutcome(
  reason: string,
  attempts: number,
  now = Date.now(),
): JobOutcome {
  // Permanent formats/oversized captions need a person, not repeated API spend.
  if (
    [
      "caption_too_long",
      "caption_payload_too_large",
      "caption_language_unavailable",
      "caption_source_restricted",
      "caption_invalid_request",
    ].includes(reason) ||
    attempts >= MAX_AUTOMATIC_ATTEMPTS
  )
    return { status: "attention", reason, nextAttemptAt: null };
  // A confirmed missing native track is unlikely to appear within hours.
  // Keep it recoverable (especially for newly uploaded videos), but spend
  // the next worker slots on other reviews before trying the same source.
  const delay = reason === "caption_no_native_track"
    ? (attempts <= 1 ? 24 : 72)
    : (attempts <= 1 ? 6 : 24);
  return {
    status: "retry",
    reason,
    nextAttemptAt: new Date(now + delay * 3600000).toISOString(),
  };
}
export const terminalOutcome = (
  status: Exclude<JobStatus, "working" | "retry">,
  reason: string,
): JobOutcome => ({ status, reason, nextAttemptAt: null });
export const validVideoId = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{11}$/.test(value);
export const validUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
