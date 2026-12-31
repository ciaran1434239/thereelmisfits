"use client";
import { useEffect, useState } from "react";
type Result = {
  kind: string;
  reason?: string;
  target?: {
    title: string;
    id: number;
    medium: string;
    season: number | null;
    episode?: number | null;
  } | null;
  result?: {
    recommend: boolean | null;
    isNeutral?: boolean;
    snippet?: string | null;
    verdictEvidence?: string | null;
  };
  inspection?: { scopeChanged?: boolean; targetChanged?: boolean; quoteOutcome?: string };
};
type Report = {
  id: string;
  videoId: string;
  title: string;
  critic: string;
  reason: string;
  current?: Result;
  candidate?: Result;
  model: string;
  checkedAt: string;
};
type Saved = {
  reports: Report[];
  cursors: Record<string, string | null>;
  done: Record<string, boolean>;
};
const KEY = "reel-misfits-incoming-preview-v1";
const empty = (): Saved => ({ reports: [], cursors: {}, done: {} });
const label = (s: string) => s.replaceAll("_", " ");
const quoteReasons: Record<string, string> = {
  not_proposed: "No complete representative quote was proposed.",
  not_literal: "Proposed quote did not match the captions.",
  verifier_rejected: "The independent check rejected the proposed quote.",
  quality_guard_rejected: "Proposed quote failed the publication safeguards.",
};
function Take({ name, r }: { name: string; r?: Result }) {
  return (
    <div>
      <small>{name}</small>
      <strong>
        {!r
          ? "Not evaluated"
          : r.kind === "verified"
            ? r.result?.isNeutral
              ? "Mixed (unscored)"
              : r.result?.recommend === true
                ? "Recommend"
                : r.result?.recommend === false
                  ? "Skip it"
                  : "Unclear"
            : label(r.reason ?? r.kind)}
      </strong>
      {r?.target && (
        <p>
          {r.target.title} · {r.target.medium}
          {r.target.season != null ? " season " + r.target.season : ""}
          {r.target.episode != null ? " episode " + r.target.episode : ""}
          {r.inspection?.targetChanged ? " · different title proposed" : ""}
          {r.inspection?.scopeChanged ? " · scope correction proposed" : ""}
        </p>
      )}
      {r?.result?.verdictEvidence && (
        <p>Evidence: “{r.result.verdictEvidence}”</p>
      )}
      {r?.result?.snippet && <p>Quote: “{r.result.snippet}”</p>}
      {r?.kind === "verified" && !r.result?.snippet &&
        r.inspection?.quoteOutcome && quoteReasons[r.inspection.quoteOutcome] && (
          <p>Quote withheld: {quoteReasons[r.inspection.quoteOutcome]}</p>
        )}
    </div>
  );
}
export function IngestionPreview({ channel }: { channel: string }) {
  const [saved, setSaved] = useState<Saved>(empty),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const key = channel || "all";
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (Array.isArray(p.reports) && p.cursors && p.done) setSaved(p);
      }
    } catch {}
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded)
      try {
        localStorage.setItem(KEY, JSON.stringify(saved));
      } catch {
        setError(
          "Browser storage unavailable. Export the report before closing.",
        );
      }
  }, [loaded, saved]);
  async function run() {
    if (
      busy ||
      !confirm(
        "Compare one pending review using the current guarded engine and the V7.4 candidate? This uses AI and possibly caption-provider credits. No database changes.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/admin/ingestion-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmPreview: true,
          cursor: saved.cursors[key] ?? null,
          creator: channel || null,
        }),
      });
      const b = await r.json();
      if (!r.ok || !b.success) throw Error(b.error ?? "Preview failed.");
      setSaved((s) => ({
        ...s,
        reports: b.report
          ? [b.report, ...s.reports.filter((r) => r.id !== b.report.id)]
          : s.reports,
        cursors: { ...s.cursors, [key]: b.nextCursor },
        done: { ...s.done, [key]: b.done === true },
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Preview failed.");
    } finally {
      setBusy(false);
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              readOnly: true,
              independentlyJudged: false,
              reports: saved.reports,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "incoming-engine-comparison.json";
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <section className="rd-audit">
      <div className="rd-section-head">
        <div>
          <h3>New review engine comparison</h3>
          <p>
            Compare the current guarded engine with V7.4 on one newly queued
            source at a time, using the same captions. Neither result is
            published.
          </p>
        </div>
      </div>
      <div className="rd-actions">
        <button
          className="rd-button"
          disabled={busy || !loaded || saved.done[key]}
          onClick={run}
        >
          {busy
            ? "Comparing…"
            : saved.done[key]
              ? "End of pending queue"
              : "Compare next pending review"}
        </button>
        {saved.done[key] && (
          <button
            className="rd-button quiet"
            disabled={busy}
            onClick={() =>
              setSaved((s) => ({
                ...s,
                cursors: { ...s.cursors, [key]: null },
                done: { ...s.done, [key]: false },
              }))
            }
          >
            Restart pass
          </button>
        )}
        <button
          className="rd-button quiet"
          disabled={!saved.reports.length || busy}
          onClick={download}
        >
          Save private comparison
        </button>
      </div>
      {error && (
        <p className="rd-error" role="alert">
          {error}
        </p>
      )}
      <p className="rd-muted">
        {saved.reports.length} sources compared or diagnosed locally. This is
        not an independent accuracy benchmark.
      </p>
      {saved.reports.slice(0, 12).map((r) => (
        <details
          key={r.id}
          style={{
            padding: "12px 0",
            borderBottom: "1px solid var(--rd-border)",
          }}
        >
          <summary style={{ cursor: "pointer" }}>
            {r.critic} · {r.title} · {label(r.reason)}
          </summary>
          <a
            className="rd-button quiet"
            href={
              "https://www.youtube.com/watch?v=" + encodeURIComponent(r.videoId)
            }
            target="_blank"
            rel="noreferrer"
          >
            Watch source ↗
          </a>
          <div className="rd-compare">
            <Take name="Current guarded engine" r={r.current} />
            <Take name={"V7.4 candidate · " + r.model} r={r.candidate} />
          </div>
        </details>
      ))}
    </section>
  );
}
