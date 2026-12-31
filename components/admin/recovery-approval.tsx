"use client";
import { useState } from "react";
import {
  approvalSignature,
  CAPTION_CACHE_BLOCKER,
  validDraft,
  type ApprovalCandidate,
  type ApprovalDraft,
  type ApprovalReadiness,
  type RecoveryReceipt,
} from "@/lib/reviews/recovery-approval";
import type { RecoveryCase } from "@/lib/reviews/recovery-queue";

export function RecoveryApproval({
  row,
  candidate,
  draft,
  onSave,
  onPublished,
}: {
  row: RecoveryCase;
  candidate: ApprovalCandidate;
  draft?: ApprovalDraft;
  onSave: (value: ApprovalDraft) => void;
  onPublished: (value: RecoveryReceipt) => void;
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
  async function check(refresh = false) {
    if (!saved || busy) return;
    if (
      refresh &&
      !window.confirm(
        "Refresh this one source’s captions? This can use caption-provider credits, but does not publish or call OpenAI.",
      )
    )
      return;
    clean();
    setBusy(true);
    try {
      const response = await fetch("/api/admin/recovery-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidate,
          draft: prior,
          ...(refresh
            ? { action: "refresh-captions", confirmRefresh: true }
            : { action: "check" }),
        }),
        cache: "no-store",
      });
      const value = await response.json();
      if (!response.ok || !value.success)
        throw Error(value.error ?? "Readiness check failed.");
      const readiness = {
        ready: value.ready === true,
        blockers: value.blockers,
        checkedAt: value.checkedAt,
        createMissing: value.createMissing === true,
      };
      setResult(readiness);
      if (prior) onSave({ ...prior, readiness });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Readiness check failed.");
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (!saved || busy || !result?.ready) return;
    if (
      !window.confirm(
        "Restore this one review to " +
          candidate.targetTitle +
          " (" +
          candidate.releaseDate.slice(0, 4) +
          ") as " +
          (candidate.recommend ? "RECOMMENDS" : "SKIP IT") +
          "? " +
          (result.createMissing
            ? "A verified missing film will be added to the catalogue. "
            : "") +
          (includeQuote
            ? "The confirmed quote will be public. "
            : "No quote will be published. ") +
          "This changes the public review and recalculates eligible scores. All checks run again before saving.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/recovery-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "publish",
          confirmPublish: true,
          candidate,
          draft: prior,
        }),
        cache: "no-store",
      });
      const value = await response.json();
      if (!response.ok || value.success !== true || value.published !== true)
        throw Error(
          value.error ??
            "Restore was not confirmed. Refresh the queue before retrying.",
        );
      onPublished({
        id: value.id,
        oldMovieId: value.oldMovieId,
        movieId: value.movieId,
        createdMovie: value.createdMovie,
        cacheRefreshed: value.cacheRefreshed,
        checkedAt: value.checkedAt,
      });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Restore outcome unknown. Refresh the queue before retrying.",
      );
      setResult(null);
      if (prior) onSave({ ...prior, readiness: undefined });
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
          <strong>
            {candidate.oldId === candidate.targetId
              ? "Same film — verified verdict:"
              : "Proposed correction:"}
          </strong>{" "}
          {candidate.targetTitle} ({candidate.releaseDate.slice(0, 4)}) (TMDB{" "}
          {candidate.targetId})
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
            onClick={() => check()}
          >
            {busy ? "Working…" : "Check live readiness"}
          </button>
          {saved && result?.blockers.includes(CAPTION_CACHE_BLOCKER) && (
            <button
              className="rd-button quiet"
              disabled={busy}
              onClick={() => check(true)}
            >
              Refresh source captions
            </button>
          )}
          {saved && result?.ready && (
            <button className="rd-button" disabled={busy} onClick={publish}>
              Publish this corrected review
            </button>
          )}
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
                ? "Last readiness check passed — still withheld until you publish."
                : "Last check: not ready to restore."}
            </strong>
            {result.ready && result.createMissing && (
              <p>
                The correct film will be added from verified TMDB metadata in
                the same transaction.
              </p>
            )}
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
          Drafts and checks do not publish or move reviews. Only the separate
          publication button changes one review. This is a source approval, not
          independent benchmark evidence.
        </p>
      </div>
    </details>
  );
}
