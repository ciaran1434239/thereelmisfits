"use client";
import { useEffect, useState } from "react";
type Job = {
  video_id: string;
  stage: "intake" | "verify";
  creator_id: string;
  review_id: string | null;
  title: string;
  status: string;
  reason: string;
  attempts: number;
  lease_until: string | null;
  next_attempt_at: string | null;
  target?: { title?: string; year?: string };
  creators?: { name: string } | null;
};
const label = (s: string) => s.replaceAll("_", " ");
export function IngestionInbox({
  channel,
  onOpen,
  onRefresh,
  refreshToken,
}: {
  channel: string;
  onOpen: (id: string) => void;
  onRefresh: () => void;
  refreshToken: number;
}) {
  const [jobs, setJobs] = useState<Job[]>([]),
    [total, setTotal] = useState(0),
    [filter, setFilter] = useState("action"),
    [stage, setStage] = useState(""),
    [page, setPage] = useState(0),
    [refresh, setRefresh] = useState(0),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    setPage(0);
  }, [channel, filter, stage]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const p = new URLSearchParams({ filter, offset: String(page * 25) });
    if (channel) p.set("creator", channel);
    if (stage) p.set("stage", stage);
    fetch("/api/admin/ingestion-jobs?" + p, { cache: "no-store" })
      .then(async (r) => {
        const b = await r.json();
        if (!r.ok || !b.success) throw Error(b.error ?? "Queue unavailable");
        return b;
      })
      .then((b) => {
        if (!cancelled) {
          setJobs(b.jobs);
          setTotal(b.total);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [channel, filter, stage, page, refresh, refreshToken]);
  async function retry(j: Job) {
    if (
      busy ||
      !confirm(
        "Retry this source once? This may use YouTube, caption and/or OpenAI API credits. No existing scored review will be overwritten.",
      )
    )
      return;
    setBusy(j.video_id + ":" + j.stage);
    setError("");
    setMessage("");
    try {
      const path =
        j.stage === "intake"
          ? "/api/deep-sync?" +
            new URLSearchParams({
              creator: j.creator_id,
              video: j.video_id,
              retry: "1",
            })
          : "/api/backfill?" +
            new URLSearchParams({
              id: j.review_id ?? "",
              retry: "1",
              limit: "1",
            });
      const r = await fetch(path, { cache: "no-store" }),
        b = await r.json();
      if (!r.ok || !b.success) throw Error(b.error ?? "Retry failed.");
      setMessage(
        b.stoppedReason
          ? "Retry stopped: " + label(b.stoppedReason)
          : "Source retry finished. Check the updated queue.",
      );
      setRefresh((n) => n + 1);
      onRefresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry failed.");
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="rd-audit">
      <div className="rd-section-head">
        <div>
          <h3>Incoming review inbox</h3>
          <p>
            Unmatched uploads, caption failures and duplicate sources are saved
            here, even after you close the page. Uncertain reviews never receive
            an automatic vote.
          </p>
        </div>
        <button
          className="rd-button quiet"
          disabled={!!busy || loading}
          onClick={() => setRefresh((n) => n + 1)}
        >
          Refresh inbox
        </button>
      </div>
      <div className="rd-actions">
        <label>
          Show{" "}
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="action">Needs attention / retry</option>
            <option value="finished">Completed / skipped</option>
            <option value="all">All activity</option>
          </select>
        </label>
        <label>
          Stage{" "}
          <select value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">All stages</option>
            <option value="intake">Title matching</option>
            <option value="verify">Verdict checking</option>
          </select>
        </label>
      </div>
      {error && (
        <p className="rd-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="rd-outcome" role="status">
          {message}
        </p>
      )}
      {loading ? (
        <p>Loading inbox…</p>
      ) : (
        <>
          <p className="rd-muted">
            {total}{" "}
            {filter === "action" ? "unresolved or retrying" : "recorded"}{" "}
            sources
          </p>
          {jobs.map((j) => {
            const expired =
              j.status === "working" &&
              j.lease_until &&
              Date.parse(j.lease_until) < Date.now();
            const retryable =
              ["retry", "attention"].includes(j.status) ||
              expired ||
              (j.stage === "intake" && j.status === "held");
            return (
              <article
                key={j.video_id + ":" + j.stage}
                style={{
                  padding: "14px 0",
                  borderBottom: "1px solid var(--rd-border)",
                }}
              >
                <div className="rd-section-head">
                  <div>
                    <strong>{j.title || j.video_id}</strong>
                    <p>
                      {j.creators?.name ?? "Critic"} ·{" "}
                      {j.stage === "intake"
                        ? "Title matching"
                        : "Verdict check"}{" "}
                      · {label(j.status)} · {j.attempts} attempt(s) this cycle
                    </p>
                  </div>
                </div>
                <p>
                  {label(j.reason)}{" "}
                  {j.target?.title &&
                    " · " +
                      j.target.title +
                      (j.target.year ? " (" + j.target.year + ")" : "")}
                </p>
                {j.next_attempt_at && (
                  <p className="rd-muted">
                    Automatic retry after{" "}
                    {new Date(j.next_attempt_at).toLocaleString()}
                  </p>
                )}
                <div className="rd-actions">
                  <a
                    className="rd-button quiet"
                    href={
                      "https://www.youtube.com/watch?v=" +
                      encodeURIComponent(j.video_id)
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Watch source ↗
                  </a>
                  {j.review_id && (
                    <button
                      className="rd-button quiet"
                      onClick={() => onOpen(j.review_id!)}
                    >
                      Inspect review
                    </button>
                  )}
                  {retryable && (j.stage === "intake" || j.review_id) && (
                    <button
                      className="rd-button"
                      disabled={!!busy}
                      onClick={() => retry(j)}
                    >
                      {busy === j.video_id + ":" + j.stage
                        ? "Retrying…"
                        : "Retry this source"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          {total > 25 && (
            <div className="rd-actions">
              <button
                disabled={page === 0}
                className="rd-button quiet"
                onClick={() => setPage((n) => n - 1)}
              >
                Previous
              </button>
              <span>
                Page {page + 1} of {Math.ceil(total / 25)}
              </span>
              <button
                disabled={(page + 1) * 25 >= total}
                className="rd-button quiet"
                onClick={() => setPage((n) => n + 1)}
              >
                Next
              </button>
            </div>
          )}
          {jobs.length === 0 && !error && (
            <p className="rd-muted">
              Nothing in this view yet. New imports and checks will appear
              automatically.
            </p>
          )}
        </>
      )}
    </section>
  );
}
