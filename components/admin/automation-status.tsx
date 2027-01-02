"use client";
import { useEffect, useState } from "react";
import { sanitizedCaptionMetrics } from "@/lib/reviews/caption-metrics";
type Run = {
  stage: "intake" | "verify";
  status: string;
  started_at: string;
  finished_at: string | null;
  summary: Record<string, unknown>;
};
type Status = {
  success: boolean;
  enabled: boolean;
  configured: boolean;
  captionFallbackConfigured?: boolean;
  runs?: Run[];
  error?: string;
};
const label = (s: string) => s.replaceAll("_", " ");
const count = (v: unknown) => (typeof v === "number" ? v : 0);
export function AutomationStatus() {
  const [state, setState] = useState<Status | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    fetch("/api/admin/automation-status", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok || !d.success)
          throw Error(d.error ?? "Run history unavailable.");
        if (!cancelled) setState(d);
      })
      .catch(() => {
        if (!cancelled) setError("Run history unavailable.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refresh]);
  return (
    <section className="rd-audit">
      <div className="rd-section-head">
        <div>
          <h3>Automatic review imports</h3>
          <p>
            Fresh films only. The runner is limited to six intake and three
            verification attempts per six-hour window. Historical scores are not
            reprocessed.
          </p>
        </div>
        <button
          className="rd-button quiet"
          disabled={loading}
          onClick={() => setRefresh((n) => n + 1)}
        >
          Refresh activity
        </button>
      </div>
      {loading ? (
        <p>Checking runner status…</p>
      ) : error ? (
        <p className="rd-error" role="alert">
          {error}
        </p>
      ) : (
        state && (
          <>
            <p className="rd-callout">
              <strong>
                {!state.enabled
                  ? "Disabled"
                  : !state.configured
                    ? "Configuration incomplete"
                    : "Endpoint enabled"}
              </strong>
              {" · "}
              {!state.enabled
                ? "No automatic provider calls can start."
                : !state.configured
                  ? "Required server credentials are not ready."
                  : "Last recorded run below; scheduling is configured separately."}
            </p>
            {typeof state.captionFallbackConfigured === "boolean" && (
              <p className="rd-muted">
                {state.captionFallbackConfigured
                  ? "Caption fallback key configured. Native captions only; no generated transcripts."
                  : "Caption fallback not configured. Missing or unreachable captions use the primary provider only."}
              </p>
            )}
            {!state.runs?.length ? (
              <p className="rd-muted">No automatic runs recorded.</p>
            ) : (
              <div className="rd-reports">
                {state.runs.map((r) => {
                  const s = r.summary ?? {};
                  const captions = sanitizedCaptionMetrics(s.captionMetrics);
                  const stale =
                    r.status === "running" &&
                    Date.now() - Date.parse(r.started_at) > 600000;
                  return (
                    <article
                      key={r.stage + ":" + r.started_at}
                      className="rd-callout"
                    >
                      <strong>
                        {r.stage === "intake"
                          ? "Find new reviews"
                          : "Check new verdicts"}{" "}
                        · {stale ? "Interrupted" : label(r.status)}
                      </strong>
                      <p>{new Date(r.started_at).toLocaleString()}</p>
                      {r.stage === "intake" ? (
                        <p>
                          {count(s.attempted)} attempted · {count(s.queued)}{" "}
                          queued · {count(s.held)} uncertain / retry ·{" "}
                          {typeof s.queueSampleUnvisited === "number"
                            ? count(s.queueSampleUnvisited) +
                              " waiting in queue sample · " +
                              count(s.storedDiscoverySources) +
                              " newly saved · " +
                              count(s.channelsScheduled) +
                              "/" +
                              count(s.rosterChannels) +
                              " channels scheduled"
                            : count(s.unvisited) + " unvisited in scan"}
                          {count(s.channelsIncomplete) > 0
                            ? " · " +
                              count(s.channelsIncomplete) +
                              " incomplete channels"
                            : ""}
                        </p>
                      ) : (
                        <p>
                          {count(s.processed)} inspected · {count(s.verified)}{" "}
                          verified · {count(s.held)} held · {count(s.missing)}{" "}
                          missing captions · {count(s.failed)} failed
                        </p>
                      )}
                      {r.stage === "intake" && !!s.selectedPriorities &&
                        typeof s.selectedPriorities === "object" && (
                          <p className="rd-muted">
                            Intake mix: {count((s.selectedPriorities as Record<string, unknown>).film)} explicit film ·{" "}
                            {count((s.selectedPriorities as Record<string, unknown>).review)} general review ·{" "}
                            {count((s.selectedPriorities as Record<string, unknown>).other)} unmarked ·{" "}
                            {count((s.selectedPriorities as Record<string, unknown>).due)} retries ·{" "}
                            {count((s.selectedPriorities as Record<string, unknown>).background)} lower priority
                          </p>
                        )}
                      {r.stage === "verify" && captions && (
                        <p className="rd-muted">
                          Captions: {captions.primarySuccesses} primary successes ·{" "}
                          {captions.primaryTimeouts} primary timeouts · {captions.cacheHits} cached ·{" "}
                          {captions.fallbackConfigured
                            ? captions.fallbackSuccesses + "/" + captions.fallbackRequests + " fallback successes"
                            : "fallback not configured"} ·{" "}
                          {captions.failedSources} unavailable
                        </p>
                      )}
                      {!!s.budgetReached && (
                        <p>
                          Intake budget reached; outstanding uploads can be
                          found on a later pass.
                        </p>
                      )}
                      {typeof s.reason === "string" && (
                        <p className="rd-warning">Stopped: {label(s.reason)}</p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )
      )}
    </section>
  );
}
