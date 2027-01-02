"use client";
import { useRef, useState } from "react";
import {
  type ChannelRow,
  MAX_CHANNEL_BATCH,
  prepareChannelBatch,
  remainingChannels,
  runChannelBatch,
} from "@/lib/reviews/channel-batch";

import {
  appendChannelSuggestions,
  availableChannelSuggestions,
  channelSuggestionUrl,
} from "@/lib/reviews/channel-suggestions";

const labels: Record<ChannelRow["status"], string> = {
  pending: "Waiting",
  added: "Added",
  existing: "Already on roster",
  duplicate: "Duplicate in list",
  invalid: "Invalid address",
  rejected: "Not added",
  retry: "Paused — retry",
};

export function BulkChannelAdd({
  onReload,
  registeredChannelIds,
}: {
  onReload: () => void;
  registeredChannelIds: readonly string[];
}) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<ChannelRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState("");
  const [paused, setPaused] = useState(false);
  const stop = useRef(false);
  const running = useRef(false);
  let preview: ChannelRow[] = [];
  let previewError = "";
  try {
    preview = prepareChannelBatch(text);
  } catch (e) {
    previewError = e instanceof Error ? e.message : "Invalid list";
  }
  const count = remainingChannels(rows.length ? rows : preview);
  const added = rows.filter((r) => r.status === "added").length;
  const existing = rows.filter((r) => r.status === "existing").length;
  const skipped = rows.filter((r) =>
    ["invalid", "duplicate", "rejected"].includes(r.status),
  ).length;
  const processed = rows.length - remainingChannels(rows);
  function edit(value: string) {
    setText(value);
    setRows([]);
    setError("");
    setPaused(false);
  }
  const groups = availableChannelSuggestions(registeredChannelIds);
  const suggestions = groups.flatMap((group) => group.channels);
  function append(ids: readonly string[]) {
    try {
      const updated = appendChannelSuggestions(text, ids);
      if (updated !== text) edit(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not append suggestions");
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (running.current || previewError) return;
    const initial = rows.length ? rows : preview;
    if (!remainingChannels(initial)) return;
    running.current = true;
    stop.current = false;
    setStopping(false);
    setBusy(true);
    setPaused(false);
    setError("");
    setRows(initial);
    try {
      const result = await runChannelBatch(
        initial,
        async (input) => {
          const res = await fetch("/api/admin/creators", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ handle: input }),
            cache: "no-store",
            signal: AbortSignal.timeout(45000),
          });
          return {
            status: res.status,
            body: await res.json().catch(() => null),
          };
        },
        () => stop.current,
        setRows,
      );
      setRows(result.rows);
      setPaused(result.paused);
    } catch {
      setError(
        "Import interrupted. Check the results or retry the list; duplicates are protected.",
      );
    } finally {
      running.current = false;
      setBusy(false);
      setStopping(false);
      onReload();
    }
  }

  return (
    <section className="rd-audit rd-channel-batch">
      <h3>Add channels</h3>
      <p>
        Paste one or up to {MAX_CHANNEL_BATCH} YouTube channel addresses,
        handles or IDs, one per line. Existing channels are preserved. Reviews
        are discovered separately by scheduled imports.
      </p>
      <form className="rd-stack" onSubmit={submit}>
        <label htmlFor="channel-list">YouTube channels</label>
        <textarea
          id="channel-list"
          rows={6}
          value={text}
          onChange={(e) => edit(e.target.value)}
          placeholder={"https://www.youtube.com/@creator\n@anothercreator"}
          disabled={busy}
          maxLength={50100}
        />
        {previewError && (
          <p className="rd-error" role="alert">
            {previewError}
          </p>
        )}
        <div className="rd-actions">
          <button
            type="submit"
            className="rd-button primary"
            disabled={busy || !count || !!previewError}
          >
            {busy
              ? "Adding channels…"
              : paused
                ? "Resume import"
                : count === 1
                  ? "Add channel"
                  : count > 1
                    ? "Add " + count + " channels"
                    : "Add channels"}
          </button>
          {busy ? (
            <button
              type="button"
              className="rd-button quiet"
              disabled={stopping}
              onClick={() => {
                stop.current = true;
                setStopping(true);
              }}
            >
              {stopping
                ? "Stopping after current channel…"
                : "Stop after current channel"}
            </button>
          ) : (
            <button
              type="button"
              className="rd-button quiet"
              disabled={!text}
              onClick={() => edit("")}
            >
              Clear list
            </button>
          )}
        </div>
        {preview.length > 0 && !rows.length && (
          <p className="rd-muted">
            {count} ready ·{" "}
            {preview.filter((r) => r.status === "duplicate").length} duplicate ·{" "}
            {preview.filter((r) => r.status === "invalid").length} invalid
          </p>
        )}
      </form>
      <details className="rd-channel-suggestions">
        <summary>Suggested channels ({suggestions.length} new)</summary>
        <p className="rd-muted">
          Curated suggestions, excluding channels already on your roster.
          YouTube verifies each channel before it is added. Only reviews that
          pass the review engine count toward scores.
        </p>
        {suggestions.length > 0 ? (
          <>
            <button
              type="button"
              className="rd-button quiet"
              disabled={busy || paused}
              onClick={() => append(suggestions.map(([, id]) => id))}
            >
              Append all {suggestions.length} suggested channels
            </button>
            {groups.filter((group) => group.channels.length > 0).map((group) => (
              <details key={group.title} className="rd-channel-suggestions">
                <summary>{group.title} ({group.channels.length})</summary>
                <p className="rd-muted">{group.description}</p>
                <div className="rd-suggestion-links">
                  {group.channels.map(([name, id, focus]) => (
                    <a
                      key={id}
                      href={channelSuggestionUrl(id)}
                      target="_blank"
                      rel="noreferrer"
                      className="rd-link"
                      title={focus}
                    >
                      {name}
                    </a>
                  ))}
                </div>
                <button
                  type="button"
                  className="rd-button quiet"
                  disabled={busy || paused}
                  onClick={() => append(group.channels.map(([, id]) => id))}
                >
                  Append {group.channels.length} channels
                </button>
              </details>
            ))}
          </>
        ) : (
          <p>All suggested channels are already on your roster.</p>
        )}
      </details>
      {error && (
        <p className="rd-error" role="alert">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <div className="rd-batch-results">
          <div role="status" aria-live="polite">
            <strong>
              {busy
                ? "Importing"
                : paused
                  ? "Import paused"
                  : "Import finished"}{" "}
              · {processed}/{rows.length}
            </strong>
            <p>
              {added} added · {existing} already on roster · {skipped} not added
              · {remainingChannels(rows)} remaining
            </p>
            <progress
              aria-label="Channel import progress"
              max={rows.length}
              value={processed}
            />
            {paused && (
              <p>
                Resume when ready. Already added channels will not be added
                again.
              </p>
            )}
          </div>
          <ul className="rd-batch-list" aria-label="Channel import results">
            {rows.map((row, i) => (
              <li key={i}>
                <div>
                  <strong>
                    {row.message && ["added", "existing"].includes(row.status)
                      ? row.message
                      : row.input}
                  </strong>
                  {row.message && (
                    <p>
                      {["added", "existing"].includes(row.status)
                        ? row.input
                        : row.message}
                    </p>
                  )}
                </div>
                <span
                  className={
                    row.status === "added"
                      ? "rd-positive"
                      : row.status === "retry" ||
                          row.status === "invalid" ||
                          row.status === "rejected"
                        ? "rd-warning"
                        : "rd-muted"
                  }
                >
                  {labels[row.status]}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
