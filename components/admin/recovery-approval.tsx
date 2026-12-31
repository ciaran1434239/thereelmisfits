"use client";
import { useState } from "react";
import {
  approvalSignature,
  validDraft,
  type ApprovalCandidate,
  type ApprovalDraft,
  type ApprovalReadiness,
} from "@/lib/reviews/recovery-approval";
import type { RecoveryCase } from "@/lib/reviews/recovery-queue";

export function RecoveryApproval({
  row,
  candidate,
  draft,
  onSave,
}: {
  row: RecoveryCase;
  candidate: ApprovalCandidate;
  draft?: ApprovalDraft;
  onSave: (value: ApprovalDraft) => void;
}) {
  const prior = validDraft(candidate, draft) ? draft : undefined;
  const [titleConfirmed, setTitle] = useState(prior?.titleConfirmed ?? false);
  const [verdictConfirmed, setVerdict] = useState(
    prior?.verdictConfirmed ?? false,
  );
  const [includeQuote, setQuote] = useState(prior?.includeQuote ?? false);
  const [note, setNote] = useState(prior?.note ?? "");
  const [result, setResult] = useState<ApprovalReadiness | null>(
    prior?.readiness ?? null,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const buildDraft = (decision: ApprovalDraft["decision"]): ApprovalDraft => ({
    signature: approvalSignature(candidate),
    decision,
    titleConfirmed,
    verdictConfirmed,
    includeQuote: decision === "approve" && includeQuote,
    note: note.trim(),
    checkedAt: new Date().toISOString(),
  });
  const clean = () => {
    setResult(null);
    setError("");
  };
  const save = (decision: ApprovalDraft["decision"]) => {
    const next = buildDraft(decision);
    if (!validDraft(candidate, next)) return;
    clean();
    onSave(next);
  };
  const saved =
    prior?.decision === "approve" &&
    prior.note === note.trim() &&
    prior.titleConfirmed === titleConfirmed &&
    prior.verdictConfirmed === verdictConfirmed &&
    prior.includeQuote === includeQuote;
  async function check() {
    if (!saved || busy) return;
    clean();
    setBusy(true);
    try {
      const response = await fetch("/api/admin/recovery-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidate, draft: prior }),
        cache: "no-store",
      });
      const value = await response.json();
      if (!response.ok || !value.success)
        throw Error(value.error ?? "Readiness check failed.");
      const readiness = {
        ready: value.ready === true,
        blockers: value.blockers,
        checkedAt: value.checkedAt,
      };
      setResult(readiness);
      if (prior) onSave({ ...prior, readiness });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Readiness check failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="rd-audit" style={{ margin: "12px 0", padding: "16px" }}>
      <summary style={{ cursor: "pointer", fontWeight: 600 }}>
        {row.critic} · {candidate.targetTitle} (
        {candidate.releaseDate.slice(0, 4)}) ·{" "}
        {candidate.recommend ? "Recommends" : "Skip it"} ·{" "}
        {prior?.decision === "approve"
          ? "Approval draft saved"
          : prior?.decision === "withhold"
            ? "Keep withheld"
            : "Needs source check"}
      </summary>
      <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
        <p>
          <strong>Previously matched:</strong> {row.target} (TMDB{" "}
          {candidate.oldId})<br />
          <strong>Proposed:</strong> {candidate.targetTitle} (
          {candidate.releaseDate.slice(0, 4)}) (TMDB {candidate.targetId})
        </p>
        <a
          className="rd-button quiet"
          style={{ justifySelf: "start" }}
          href={"https://www.youtube.com/watch?v=" + candidate.videoId}
          target="_blank"
          rel="noreferrer"
        >
          Watch original review ↗
        </a>
        <p>
          <strong>Video:</strong> {row.videoTitle}
        </p>
        <p>
          <strong>Verdict evidence:</strong> “{candidate.evidence}”
        </p>
        <p>
          <strong>Proposed public quote:</strong>{" "}
          {candidate.snippet
            ? "“" + candidate.snippet + "”"
            : "None — do not invent one."}
        </p>
        <fieldset disabled={busy} style={{ display: "grid", gap: 10 }}>
          <label>
            <input
              type="checkbox"
              checked={titleConfirmed}
              onChange={(e) => {
                setTitle(e.target.checked);
                clean();
              }}
            />{" "}
            I watched the original and confirmed this exact film and year, not a
            series or sequel.
          </label>
          <label>
            <input
              type="checkbox"
              checked={verdictConfirmed}
              onChange={(e) => {
                setVerdict(e.target.checked);
                clean();
              }}
            />{" "}
            I confirmed the critic’s own overall{" "}
            {candidate.recommend ? "positive" : "negative"} verdict, not a
            guest’s comment or a mixed rating.
          </label>
          {candidate.snippet && (
            <label>
              <input
                type="checkbox"
                checked={includeQuote}
                onChange={(e) => {
                  setQuote(e.target.checked);
                  clean();
                }}
              />{" "}
              I also confirmed the proposed quote, word for word, in context.
              Otherwise omit it.
            </label>
          )}
          <label>
            Evidence note (include a timestamp if possible)
            <textarea
              className="w-full"
              style={{
                display: "block",
                marginTop: 6,
                background: "#111714",
                color: "inherit",
                border: "1px solid #536359",
                borderRadius: 5,
                padding: 10,
              }}
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                clean();
              }}
              placeholder="What did the critic actually say and where?"
            />
          </label>
        </fieldset>
        <div className="rd-actions">
          <button
            className="rd-button"
            disabled={
              busy ||
              !titleConfirmed ||
              !verdictConfirmed ||
              note.trim().length < 15
            }
            onClick={() => save("approve")}
          >
            Save approval draft
          </button>
          <button
            className="rd-button quiet"
            disabled={busy || note.trim().length < 15}
            onClick={() => save("withhold")}
          >
            Keep withheld
          </button>
          <button
            className="rd-button quiet"
            disabled={!saved || busy}
            onClick={check}
          >
            {busy ? "Checking…" : "Check live readiness"}
          </button>
        </div>
        {error && (
          <p role="alert" className="rd-error">
            {error}
          </p>
        )}
        {result && (
          <div
            role="status"
            className={result.ready ? "rd-callout" : "rd-error"}
          >
            <strong>
              {result.ready
                ? "Last readiness check passed — still withheld."
                : "Last check: not ready to restore."}
            </strong>
            {result.blockers.length > 0 && (
              <ul style={{ listStyle: "disc", paddingLeft: 20 }}>
                {result.blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <p className="rd-muted">
          Drafts and checks do not publish or move reviews. This is a source
          approval, not independent benchmark evidence.
        </p>
      </div>
    </details>
  );
}
