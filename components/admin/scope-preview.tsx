"use client";
import { useState } from "react";

import type { CaptionCacheInfo } from "@/lib/reviews/caption-cache";
import type { ScopedPreview } from "@/lib/reviews/scoped-candidate";

type Report = Partial<ScopedPreview> & {
  id: string;
  title: string;
  videoId: string;
  kind: ScopedPreview["kind"];
  reason: string;
  model: string;
  oldSeason: number | null;
  oldEpisode: number | null;
  oldVerdict: string;
  captionCache?: CaptionCacheInfo;
};
type Response = {
  done: boolean;
  nextCursor: string | null;
  report: Report | null;
};
const reasonText: Record<string, string> = {
  verified: "Evidence and independent checks passed",
  no_clear_verdict: "No supported overall verdict",
  exact_episode_not_established:
    "Exact season and episode numbers not established",
  multiple_episodes_or_seasons: "More than one episode or season reviewed",
  conflicting_episode_scope: "Conflicting episode numbers",
  scope_evidence_missing: "No literal scope evidence",
  whole_series_scope_unconfirmed: "Full-series coverage not established",
  independent_scope_not_confirmed:
    "Independent check did not confirm the same scope",
  neutral_evidence_not_explicit: "No explicit mixed conclusion",
  neutral_rating_conflict: "Rating conflicts with a mixed verdict",
  stored_target_mismatch: "Different production from the stored match",
  wrong_creator: "Source channel does not match the stored critic",
};
const labels: Record<string, string> = {
  recommend: "Recommends",
  skip: "Skip it",
  neutral: "Mixed / neutral",
  unclear: "Unclear / withheld",
};
function scope(
  season: number | null | undefined,
  episode: number | null | undefined,
) {
  return episode != null
    ? "Season " + season + " · episode " + episode
    : season != null
      ? "Season " + season
      : "Whole title / series";
}
export function ScopePreviewButton({
  id,
  onOpen,
}: {
  id?: string;
  onOpen?: (id: string) => void;
}) {
  const [reports, setReports] = useState<Report[]>([]);
  const [busy, setBusy] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  async function run() {
    if (busy || (done && !id)) return;
    const count = id ? 1 : 3;
    if (
      !confirm(
        "Preview " +
          count +
          " review" +
          (count === 1 ? "" : "s") +
          " using the experimental scope engine? Uses AI and caption API credits; no database changes.",
      )
    )
      return;
    setBusy(true);
    setError("");
    setReports([]);
    setProgress(0);
    let next = cursor;
    try {
      for (let n = 0; n < count; n++) {
        const response = await fetch("/api/admin/scope-preview", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            confirmPreview: true,
            ...(id ? { id } : { cursor: next }),
          }),
        });
        const result = (await response.json()) as Response & {
          error?: string;
          success: boolean;
        };
        if (!response.ok || result.success === false)
          throw Error(result.error ?? "Preview failed.");
        if (result.done) {
          setDone(true);
          break;
        }
        if (!result.report) break;
        setReports((r) => [...r, result.report!]);
        setProgress(n + 1);
        next = result.nextCursor;
        setCursor(next);
        if (id || !next) break;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Preview failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rd-stack">
      <div className="rd-actions">
        <button
          className="rd-button quiet"
          disabled={busy || (!id && done)}
          onClick={run}
        >
          {busy
            ? "Checking " + (progress + 1) + "…"
            : id
              ? "Preview exact scope & mixed verdict"
              : cursor
                ? "Preview next 3 TV reviews"
                : "Preview 3 TV reviews"}
        </button>
        {!id && (cursor || done) && (
          <button
            className="rd-button quiet"
            disabled={busy}
            onClick={() => {
              setCursor(null);
              setDone(false);
              setReports([]);
            }}
          >
            Restart pass
          </button>
        )}
      </div>
      {busy && (
        <p className="rd-progress" role="status">
          Reading sources and independently verifying verdicts. Leave this page
          open.
        </p>
      )}
      {error && (
        <p className="rd-error" role="alert">
          {error}
        </p>
      )}
      {done && <p>No more eligible reviews in this pass.</p>}
      {!!reports.length && (
        <div className="rd-outcome" aria-live="polite">
          <strong>
            {reports.filter((r) => r.kind === "verified").length} of{" "}
            {reports.length} proposals passed ·{" "}
            {reports.filter((r) => r.result?.isNeutral).length} mixed verdicts ·{" "}
            {
              reports.filter(
                (r) => r.kind === "verified" && r.inspection?.scopeChanged,
              ).length
            }{" "}
            proposed scope corrections
          </strong>
          {reports.map((r) => (
            <article key={r.id} className="rd-report">
              <div className="rd-report-top">
                <span
                  className={
                    "rd-badge " + (r.kind === "verified" ? "good" : "warn")
                  }
                >
                  {r.kind === "verified" ? "Candidate passed" : "Not verified"}
                </span>
                <a
                  className="rd-link"
                  href={
                    "https://www.youtube.com/watch?v=" +
                    encodeURIComponent(r.videoId)
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Watch source
                </a>
              </div>
              <h4>{r.title}</h4>
              <p>{reasonText[r.reason] ?? r.reason.replaceAll("_", " ")}</p>
              {r.captionCache && (
                <p className="rd-muted">
                  {r.captionCache.status === "hit"
                    ? "Reused local captions · " +
                      r.captionCache.provider +
                      " · no caption API call"
                    : r.captionCache.status === "saved"
                      ? "Saved source captions locally · " +
                        r.captionCache.provider
                      : "No new captions saved locally"}
                </p>
              )}
              <div className="rd-compare">
                <div>
                  <small>Currently stored</small>
                  <strong>{labels[r.oldVerdict] ?? r.oldVerdict}</strong>
                  <p>{scope(r.oldSeason, r.oldEpisode)}</p>
                </div>
                <div>
                  <small>
                    Candidate proposes{" "}
                    {r.kind === "verified"
                      ? "(not published)"
                      : "(unconfirmed)"}
                  </small>
                  <strong>
                    {r.inspection?.verdict
                      ? labels[r.inspection.verdict]
                      : "No verdict"}
                  </strong>
                  <p>
                    {r.target?.title ??
                      r.inspection?.identity?.title ??
                      "No confirmed title"}{" "}
                    · {r.inspection?.identity?.medium ?? "unknown medium"} ·{" "}
                    {r.inspection?.identity?.scope === "multiple" ||
                    r.inspection?.identity?.scope === "unknown"
                      ? "Scope uncertain"
                      : scope(
                          r.inspection?.identity?.season,
                          r.inspection?.identity?.episode,
                        )}
                  </p>
                </div>
              </div>
              {r.inspection?.scopeEvidence && (
                <p className="rd-evidence">
                  Literal scope evidence: “{r.inspection.scopeEvidence}”
                </p>
              )}
              {r.inspection?.verdictEvidence && (
                <p className="rd-evidence">
                  Literal verdict evidence: “{r.inspection.verdictEvidence}”
                </p>
              )}
              {r.kind === "verified" && (
                <p>
                  {r.result?.snippet
                    ? "Supported quote: “" + r.result.snippet + "”"
                    : "No supported quote; verdict can stand alone."}
                </p>
              )}
              {r.inspection?.verification && (
                <p className="rd-muted">
                  Independent check: {r.inspection.verification.identity}; scope{" "}
                  {r.inspection.verification.scopeEvidenceSupported
                    ? "supported"
                    : "not supported"}
                  ; verdict{" "}
                  {r.inspection.verification.verdictSupported
                    ? "supported"
                    : "not supported"}
                  ; firsthand{" "}
                  {r.inspection.verification.firsthandVerdictSupported
                    ? "supported"
                    : "not established"}
                  ; channel{" "}
                  {r.inspection.verification.channelVerdictSupported
                    ? "supported"
                    : "not established"}
                  .
                </p>
              )}
              <p className="rd-muted">
                {r.model} · preview only, no changes saved.
              </p>
              {onOpen && (
                <button
                  className="rd-button quiet"
                  onClick={() => onOpen(r.id)}
                >
                  Open in Review Library
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
