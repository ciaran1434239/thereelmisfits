"use client";
import { useState } from "react";
import { ScopePreviewButton } from "./scope-preview";
import {
  HISTORICAL_CHANNEL_LIMIT,
  type HistoricalMovie,
  type HistoricalCandidate,
} from "@/lib/reviews/historical-search";

type Channel = {
  id: string;
  name: string;
  existing: boolean;
  counted: boolean;
  reviewId: string | null;
};
type Coverage = { movie: HistoricalMovie; channels: Channel[]; stored: number };
type Found = HistoricalCandidate & {
  existing: { id: string; movie_id: number | null } | null;
};
type SearchReport = {
  candidates: Found[];
  searched: string[];
  failed: { creatorId: string; reason: string }[];
  unsearched: string[];
  window: { after: string; before: string } | null;
};
type TvGroup = {
  showId: number;
  title: string;
  season: number | null;
  episode: number | null;
  label: string;
  storedCritics: number;
  possibleFullCritics: number;
  rows: {
    id: string;
    critic: string;
    title: string;
    videoId: string;
    narrower: boolean;
  }[];
};
async function request<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(
    url,
    body === undefined
      ? { cache: "no-store" }
      : {
          cache: "no-store",
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const result = await response.json();
  if (!response.ok || result.success === false)
    throw Error(result.error || "Request failed");
  return result;
}
export function HistoricalReviews({
  onOpen,
  onRefresh,
}: {
  onOpen: (id: string) => void;
  onRefresh: () => void;
}) {
  const [query, setQuery] = useState(""),
    [movies, setMovies] = useState<HistoricalMovie[]>([]),
    [coverage, setCoverage] = useState<Coverage | null>(null);
  const [selected, setSelected] = useState<string[]>([]),
    [searched, setSearched] = useState<string[]>([]);
  const [found, setFound] = useState<Found[]>([]),
    [report, setReport] = useState<SearchReport | null>(null),
    [queued, setQueued] = useState<string[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [status, setStatus] = useState("");
  const [tv, setTv] = useState<{
      legacyRows: number;
      groups: TvGroup[];
    } | null>(null),
    [groupIndex, setGroupIndex] = useState(0),
    [sourceId, setSourceId] = useState("");
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  const load = (id: number) =>
    request<Coverage>("/api/admin/historical-reviews?movie=" + id);
  const group = tv?.groups[groupIndex];
  const missing =
    coverage?.channels.filter((c) => !c.existing && !queued.includes(c.id)) ??
    [];
  function choose(id: string) {
    void run(async () => {
      const next = await load(Number(id));
      setCoverage(next);
      setSelected([]);
      setSearched([]);
      setFound([]);
      setReport(null);
      setQueued([]);
    });
  }
  return (
    <section className="rd-audit">
      <div className="rd-section-head">
        <div>
          <h3>Historical review recovery</h3>
          <p>
            Fill gaps for a particular movie and prioritise older TV sources by
            their stored scope. No historical scores are overwritten.
          </p>
        </div>
      </div>
      <details>
        <summary>Find missing movie reviews</summary>
        <form
          className="rd-actions"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const r = await request<{ results: HistoricalMovie[] }>(
                "/api/admin/search-content?type=movie&q=" +
                  encodeURIComponent(query.trim()),
              );
              setMovies(r.results);
              setCoverage(null);
              setSelected([]);
              setFound([]);
              setReport(null);
              setQueued([]);
              if (!r.results.length) setStatus("No catalogue title found.");
            });
          }}
        >
          <input
            aria-label="Find a historical movie"
            placeholder="e.g. Dune: Part Two"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={100}
          />
          <button className="rd-button quiet" disabled={busy || !query.trim()}>
            Find movie
          </button>
        </form>
        {!!movies.length && (
          <div className="rd-actions">
            <label>
              Exact title{" "}
              <select
                aria-label="Exact title"
                value={coverage?.movie.id ?? ""}
                disabled={busy}
                onChange={(e) => {
                  if (e.target.value) choose(e.target.value);
                }}
              >
                <option value="">Choose title</option>
                {movies.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}{" "}
                    {m.release_date
                      ? "(" + m.release_date.slice(0, 4) + ")"
                      : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {coverage && (
          <>
            <p>
              <strong>{coverage.movie.title}</strong> ·{" "}
              {coverage.channels.filter((c) => c.counted).length} tracked
              critics with a stored binary review · {coverage.stored} stored
              rows · {missing.length} tracked channels with no stored review.
            </p>
            <p className="rd-muted">
              Search up to six missing channels at a time around the film’s
              original release. Search uses YouTube quota, not AI; only a
              selected candidate starts metadata classification. Search results
              are not reviews until checked.
            </p>
            <div className="rd-actions">
              <button
                className="rd-button quiet"
                disabled={
                  busy || !missing.some((c) => !searched.includes(c.id))
                }
                onClick={() =>
                  setSelected(
                    missing
                      .filter((c) => !searched.includes(c.id))
                      .slice(0, HISTORICAL_CHANNEL_LIMIT)
                      .map((c) => c.id),
                  )
                }
              >
                Select next 6 unsearched
              </button>
              <button
                className="rd-button quiet"
                disabled={busy || !selected.length}
                onClick={() => setSelected([])}
              >
                Clear selection
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 my-3 max-h-60 overflow-y-auto">
              {missing.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selected.includes(c.id)}
                    disabled={
                      busy ||
                      (!selected.includes(c.id) &&
                        selected.length >= HISTORICAL_CHANNEL_LIMIT)
                    }
                    onChange={(e) =>
                      setSelected((s) =>
                        e.target.checked
                          ? [...s, c.id]
                          : s.filter((id) => id !== c.id),
                      )
                    }
                  />
                  {c.name}
                  {searched.includes(c.id) ? " · searched" : ""}
                </label>
              ))}
            </div>
            <button
              className="rd-button primary"
              disabled={busy || !selected.length}
              onClick={() =>
                void run(async () => {
                  const r = await request<SearchReport>(
                    "/api/admin/historical-reviews",
                    { movieId: coverage.movie.id, creatorIds: selected },
                  );
                  setReport(r);
                  setSearched((s) => [...new Set([...s, ...r.searched])]);
                  setFound((f) => [
                    ...new Map(
                      [...f, ...r.candidates].map((c) => [c.videoId, c]),
                    ).values(),
                  ]);
                  setSelected([]);
                })
              }
            >
              Search {selected.length || ""} channels
            </button>
            {report && (
              <p className="rd-muted">
                {report.searched.length} channels searched ·{" "}
                {report.candidates.length} results · {report.failed.length}{" "}
                failed · {report.unsearched.length} unsearched.{" "}
                {report.window
                  ? `Release window: ${report.window.after.slice(0, 10)} to ${report.window.before.slice(0, 10)}.`
                  : "No known release date; all dates searched."}
              </p>
            )}
            {report?.failed.some(
              (f) => f.reason === "youtube_access_or_quota",
            ) && (
              <p className="rd-warning">
                YouTube quota or access limit reached; remaining searches
                stopped.
              </p>
            )}
            {found.length > 0 && (
              <div className="rd-reports">
                {found.map((c) => (
                  <article key={c.videoId} className="rd-report">
                    <h4>{c.title}</h4>
                    <p>
                      {c.critic} · {c.publishedAt.slice(0, 10)}
                    </p>
                    <div className="rd-actions">
                      <a
                        className="rd-link"
                        href={"https://www.youtube.com/watch?v=" + c.videoId}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Watch source
                      </a>
                      {c.existing ? (
                        <button
                          className="rd-button quiet"
                          onClick={() => onOpen(c.existing!.id)}
                        >
                          Already stored — inspect
                        </button>
                      ) : queued.includes(c.creatorId) ? (
                        <span>Source queued for this critic</span>
                      ) : (
                        <button
                          className="rd-button"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              const r = await request<{
                                added: number;
                                existing: number;
                                deferred: number;
                                issues?: { reason: string }[];
                                stoppedReason?: string;
                              }>("/api/deep-sync", {
                                movieId: coverage.movie.id,
                                creatorId: c.creatorId,
                                videoId: c.videoId,
                              });
                              if (r.added) {
                                setQueued((q) => [...q, c.creatorId]);
                                setStatus(
                                  "Queued for full transcript verification. No score published.",
                                );
                                onRefresh();
                              } else
                                setStatus(
                                  r.stoppedReason ??
                                    r.issues?.[0]?.reason ??
                                    (r.existing
                                      ? "Already stored"
                                      : r.deferred
                                        ? "Already checked or cooling down"
                                        : "Not queued; inspect ingestion inbox"),
                                );
                            })
                          }
                        >
                          Check match & queue
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </details>
      <details>
        <summary>Prioritise older TV reviews</summary>
        <p className="rd-muted">
          Stored scope is not proof. Look for groups with enough independent
          critics; episode, premiere and finale wording flags sources for
          narrower-scope checks.
        </p>
        <button
          className="rd-button quiet"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              setTv(await request("/api/admin/tv-recovery-plan"));
              setGroupIndex(0);
              setSourceId("");
            })
          }
        >
          Load TV recovery inventory (no API calls)
        </button>
        {tv && (
          <>
            <p>
              {tv.legacyRows} legacy TV rows · showing up to 20 priority groups.
            </p>
            {!!tv.groups.length && (
              <label>
                Stored scope{" "}
                <select
                  value={groupIndex}
                  onChange={(e) => {
                    setGroupIndex(Number(e.target.value));
                    setSourceId("");
                  }}
                >
                  {tv.groups.map((g, i) => (
                    <option value={i} key={g.showId + ":" + g.label}>
                      {g.title} — {g.label} ({g.storedCritics} critics)
                    </option>
                  ))}
                </select>
              </label>
            )}
            {group && (
              <>
                <p>
                  {group.storedCritics} stored critics ·{" "}
                  {group.possibleFullCritics} without an obvious narrower-scope
                  title cue. These are inspection priorities, not verified
                  verdicts.
                </p>
                <div className="rd-reports">
                  {group.rows.map((r) => (
                    <article key={r.id} className="rd-report">
                      <h4>{r.title}</h4>
                      <p>
                        {r.critic}
                        {r.narrower ? " · narrower-scope cue" : ""}
                      </p>
                      <div className="rd-actions">
                        <a
                          className="rd-link"
                          target="_blank"
                          rel="noreferrer"
                          href={"https://www.youtube.com/watch?v=" + r.videoId}
                        >
                          Watch source
                        </a>
                        <button
                          className="rd-button quiet"
                          onClick={() => onOpen(r.id)}
                        >
                          Inspect stored review
                        </button>
                        {process.env.NODE_ENV === "development" && (
                          <button
                            className="rd-button quiet"
                            onClick={() => setSourceId(r.id)}
                          >
                            Select for scope preview
                          </button>
                        )}
                      </div>
                      {sourceId === r.id && (
                        <ScopePreviewButton
                          key={r.id}
                          id={r.id}
                          onOpen={onOpen}
                        />
                      )}
                    </article>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </details>
      {busy && <p role="status">Working…</p>}
      {status && (
        <p role="status" className="rd-outcome">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="rd-error">
          {error}
        </p>
      )}
    </section>
  );
}
