"use client";
import { useEffect, useRef, useState } from "react";
import {
  BATCH_SIZE,
  DEFAULT_RECOVERY_CHANNEL,
  CURRENT_RECOVERY_ENGINE,
  currentRecoveryResults,
  nextRecoveryRetestBatch,
  crossCriticSample,
  nextRematchBatch,
  rematchSummary,
  REMATCH_ENGINE,
  REFINEMENT_ENGINE,
  nextRefinementBatch,
  RECOVERY_REPORT_VERSION,
  nextRecoveryBatch,
  orderedRecoveryCases,
  proposedVerdict,
  recoverySummary,
  recoveryKey,
  type RecoveryCase,
  type RecoveryResult,
  type HumanJudgment,
} from "@/lib/reviews/recovery-queue";
import {
  recoveryLane,
  recoveryLanes,
  type RecoveryLane,
} from "@/lib/reviews/recovery-triage";
import type { CaptionCacheInfo } from "@/lib/reviews/caption-cache";
import type { CaptionAttempt } from "@/lib/reviews/source";
import { RecoveryApproval } from "./recovery-approval";
import {
  approvalCandidate,
  approvalSignature,
  validDraft,
  type ApprovalDraft,
  type RecoveryReceipt,
} from "@/lib/reviews/recovery-approval";
import type { ScopedPreview } from "@/lib/reviews/scoped-candidate";
const humanReason = (reason: string) => reason.replaceAll("_", " ");

type Result = Partial<ScopedPreview> &
  RecoveryResult & {
    id: string;
    videoId?: string;
    model?: string;
    engine?: string;
    oldVerdict?: string;
    title?: string;
    captionChecks?: CaptionAttempt[];
    captionCache?: CaptionCacheInfo;
  };
type Stored = {
  version: string;
  results: Record<string, Result>;
  previousResults: Record<string, Result[]>;
  rematchResults: Record<string, Result>;
  refinementResults: Record<string, Result>;
  approvalDrafts: Record<string, ApprovalDraft>;
  publicationReceipts: Record<string, RecoveryReceipt>;
  judgments: Record<string, HumanJudgment>;
  revealed: Record<string, true>;
  cases: Record<string, RecoveryCase>;
};
type Row = {
  id: string;
  youtube_video_id: string;
  title: string;
  recommend: boolean | null;
  is_neutral: boolean;
  is_manual_override: boolean;
  season_number: number | null;
  episode_number: number | null;
  quality_audit?: { reason?: string } | null;
  movies?: { id: number; title: string } | null;
  shows?: { id: number; title: string } | null;
  games?: { id: number; title: string } | null;
  creators?: { id: string; name: string } | null;
};
const KEY = "reel-misfits-private-recovery-v1";
const empty = (): Stored => ({
  version: RECOVERY_REPORT_VERSION,
  results: {},
  previousResults: {},
  rematchResults: {},
  refinementResults: {},
  approvalDrafts: {},
  publicationReceipts: {},
  judgments: {},
  revealed: {},
  cases: {},
});
const names: Record<string, string> = {
  recommend: "Recommends",
  skip: "Skip it",
  neutral: "Mixed / neutral",
  unclear: "Unclear / insufficient evidence",
  wrong_target: "Wrong title or scope",
  not_review: "Not a review",
};
function mapRow(r: Row): RecoveryCase {
  return {
    id: r.id,
    videoId: r.youtube_video_id,
    videoTitle: r.title,
    critic: r.creators?.name ?? "Unknown critic",
    creatorId: r.creators?.id ?? "",
    target: (r.movies ?? r.shows ?? r.games)?.title ?? "Unmatched",
    targetId: (r.movies ?? r.shows ?? r.games)?.id ?? null,
    medium: r.movies ? "movie" : r.shows ? "tv" : r.games ? "game" : "unknown",
    season: r.season_number,
    episode: r.episode_number,
    storedVerdict: r.is_neutral
      ? "neutral"
      : r.recommend === true
        ? "recommend"
        : r.recommend === false
          ? "skip"
          : "unclear",
    reason: r.quality_audit?.reason ?? "No recorded reason",
  };
}
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const body = await response.json();
  if (!response.ok || body.success === false)
    throw Error(body.error ?? "Recovery request failed.");
  return body as T;
}
export function ReviewRecovery({ onOpen }: { onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<RecoveryCase[]>([]);
  const [data, setData] = useState<Stored>(empty);
  const [channel, setChannel] = useState(DEFAULT_RECOVERY_CHANNEL);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const stopRequested = useRef(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [progress, setProgress] = useState("");
  const [filter, setFilter] = useState("all");
  const [lane, setLane] = useState<RecoveryLane | "">("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    try {
      const cached = localStorage.getItem(KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as Stored;
        if (
          parsed.version === RECOVERY_REPORT_VERSION &&
          parsed.results &&
          parsed.judgments &&
          parsed.revealed &&
          parsed.cases
        )
          setData({
            ...parsed,
            previousResults: parsed.previousResults ?? {},
            rematchResults: parsed.rematchResults ?? {},
            refinementResults: parsed.refinementResults ?? {},
            approvalDrafts: parsed.approvalDrafts ?? {},
            publicationReceipts: parsed.publicationReceipts ?? {},
          });
      }
    } catch {
      setStorageError(true);
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      setStorageError(true);
    }
  }, [data, loaded]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    (async () => {
      const gathered: Row[] = [];
      for (let offset = 0; offset < 1000; offset += 100) {
        const res = await request<{ reviews: Row[]; total: number }>(
          "/api/admin/reviews?quality=needs_review&limit=100&offset=" + offset,
        );
        gathered.push(...res.reviews);
        if (gathered.length >= res.total || res.reviews.length < 100) break;
        if (offset === 900)
          throw Error(
            "Withheld queue exceeds the local preview limit. Use Review Library filters.",
          );
      }
      if (!cancelled) {
        const mapped = gathered
          .filter(
            (r) =>
              !r.is_manual_override && /^[\w-]{11}$/.test(r.youtube_video_id),
          )
          .map(mapRow);
        setRows(mapped);
        if (!mapped.some((r) => r.critic === DEFAULT_RECOVERY_CHANNEL))
          setChannel("");
      }
    })()
      .catch((e) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refresh]);
  const channels = [...new Set(rows.map((r) => r.critic))].sort();
  const latest = (row: RecoveryCase) => {
    const key = recoveryKey(row);
    return (
      data.refinementResults[key] ??
      data.rematchResults[key] ??
      data.results[key]
    );
  };
  const criticRows = rows.filter((r) => !channel || r.critic === channel);
  const selected = orderedRecoveryCases(
    criticRows.filter((r) => !lane || recoveryLane(r, latest(r)) === lane),
  );
  const current = currentRecoveryResults(data.results);
  const summary = recoverySummary(selected, current, data.judgments);
  const pending = nextRecoveryBatch(selected, data.results);
  const retest = nextRecoveryRetestBatch(selected, data.results);
  const olderCount = selected.filter(
    (r) => data.results[recoveryKey(r)] && !current[recoveryKey(r)],
  ).length;
  const retry = nextRecoveryBatch(selected, current, true);
  const widerSample = crossCriticSample(rows, data.results);
  const rematchBatch = nextRematchBatch(
    rows,
    data.results,
    data.rematchResults,
  );
  const rematches = rematchSummary(rows, data.rematchResults);
  const rematchKeys = new Set([
    ...rematchBatch.map(recoveryKey),
    ...Object.keys(data.rematchResults),
  ]);
  const refinementBatch = nextRefinementBatch(
    rows,
    data.rematchResults,
    data.refinementResults,
  );
  const refinements = rematchSummary(
    rows,
    data.refinementResults,
    REFINEMENT_ENGINE,
  );
  const refinementKeys = new Set([
    ...refinementBatch.map(recoveryKey),
    ...Object.keys(data.refinementResults),
  ]);
  const approvals = rows.flatMap((row) => {
    const key = recoveryKey(row);
    if (data.publicationReceipts[key]) return [];
    const candidate = approvalCandidate(
      row,
      data.refinementResults[key] ??
        data.rematchResults[key] ??
        data.results[key],
    );
    return candidate ? [{ row, candidate, key }] : [];
  });
  async function run(
    batch: RecoveryCase[],
    rematch = false,
    refinement = false,
  ) {
    if (busy || !batch.length) return;
    if (
      !confirm(
        (refinement
          ? "Refine catalogue and rating evidence for "
          : rematch
            ? "Preview possible title corrections for "
            : "Check ") +
          batch.length +
          " original source" +
          (batch.length === 1 ? "" : "s") +
          "? Uses caption and AI API credits. No database changes.",
      )
    )
      return;
    if (rematch) {
      setChannel("");
      setLane("");
      setFilter(refinement ? "refinement" : "rematch");
    }
    stopRequested.current = false;
    setStopping(false);
    setBusy(true);
    setError("");
    try {
      for (const [index, row] of batch.entries()) {
        if (stopRequested.current) break;
        setProgress(
          "Checking " +
            (index + 1) +
            " of " +
            batch.length +
            " · " +
            row.target,
        );
        let result: Result;
        try {
          const response = await request<{
            report: Result | null;
            done: boolean;
          }>("/api/admin/scope-preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              confirmPreview: true,
              withheldOnly: true,
              id: row.id,
              expectedKey: recoveryKey(row),
              ...(rematch ? { rematchPreview: true } : {}),
              ...(refinement ? { refinementPreview: true } : {}),
            }),
          });
          result = response.report ?? {
            id: row.id,
            kind: "error",
            reason: "row_no_longer_withheld_or_eligible",
            engine: refinement
              ? REFINEMENT_ENGINE
              : rematch
                ? REMATCH_ENGINE
                : CURRENT_RECOVERY_ENGINE,
          };
        } catch (e) {
          // Stop on request/configuration errors rather than charging the rest of the batch.
          setError(e instanceof Error ? e.message : "Recovery failed");
          break;
        }
        if (
          result.engine !==
          (refinement
            ? REFINEMENT_ENGINE
            : rematch
              ? REMATCH_ENGINE
              : CURRENT_RECOVERY_ENGINE)
        ) {
          setError(
            "Unexpected preview version. Restart your local server and try again.",
          );
          break;
        }
        setData((prev) => {
          const key = recoveryKey(row);
          if (refinement)
            return {
              ...prev,
              refinementResults: { ...prev.refinementResults, [key]: result },
              cases: { ...prev.cases, [key]: row },
            };
          if (rematch)
            return {
              ...prev,
              rematchResults: { ...prev.rematchResults, [key]: result },
              cases: { ...prev.cases, [key]: row },
            };
          const old = prev.results[key];
          // Keep the first result for each older engine, not repeated retries.
          const history = prev.previousResults[key] ?? [];
          const archive =
            old &&
            old.engine !== result.engine &&
            !history.some((r) => r.engine === old.engine);
          return {
            ...prev,
            previousResults: archive
              ? { ...prev.previousResults, [key]: [...history, old] }
              : prev.previousResults,
            results: { ...prev.results, [key]: result },
            cases: { ...prev.cases, [key]: row },
          };
        });
        setExpanded(row.id);
        if (
          result.kind === "missing" &&
          ["caption_access_denied", "caption_rate_limited"].includes(
            result.reason,
          )
        ) {
          setError(
            "Caption access or quota issue. The remaining batch was not checked.",
          );
          break;
        }
        if (result.kind === "error") {
          setError(
            "The engine could not complete this source. The remaining batch was not checked.",
          );
          break;
        }
      }
    } finally {
      setBusy(false);
      setStopping(false);
      setProgress("");
    }
  }
  function saveJudgment(
    row: RecoveryCase,
    verdict: HumanJudgment["verdict"],
    note: string,
  ) {
    if (note.trim().length < 15) {
      setError("Record at least 15 characters of original-source evidence.");
      return;
    }
    setError("");
    const id = recoveryKey(row);
    setData((prev) => ({
      ...prev,
      cases: { ...prev.cases, [id]: row },
      judgments: {
        ...prev.judgments,
        [id]: {
          verdict,
          note: note.trim().slice(0, 500),
          recordedBeforePreview:
            !prev.revealed[id] &&
            !prev.results[id] &&
            !prev.rematchResults[id] &&
            !prev.refinementResults[id] &&
            (prev.judgments[id]?.recordedBeforePreview ?? true),
          checkedAt: new Date().toISOString(),
        },
      },
    }));
  }
  function exportReport() {
    // Export short evidence and judgments only. Never include full transcripts or keys.
    const all = Object.values(data.cases);
    const previousEngines: Record<string, Record<string, Result>> = {};
    for (const r of all) {
      const key = recoveryKey(r);
      for (const report of [
        ...(data.previousResults[key] ?? []),
        data.results[key],
      ]) {
        if (report && report.engine !== CURRENT_RECOVERY_ENGINE) {
          const version = report.engine ?? "unknown";
          (previousEngines[version] ??= {})[key] = report;
        }
      }
    }
    const file = {
      engine: CURRENT_RECOVERY_ENGINE,
      currentEngineSummary: recoverySummary(all, current, data.judgments),
      previousEngineSummaries: Object.fromEntries(
        Object.entries(previousEngines).map(([engine, reports]) => [
          engine,
          recoverySummary(
            all.filter((r) => !!reports[recoveryKey(r)]),
            reports,
            data.judgments,
          ),
        ]),
      ),
      version: RECOVERY_REPORT_VERSION,
      readOnly: Object.keys(data.publicationReceipts).length === 0,
      publicationReceipts: data.publicationReceipts,
      rematchEngine: REMATCH_ENGINE,
      refinementEngine: REFINEMENT_ENGINE,
      refinementSummary: rematchSummary(
        all,
        data.refinementResults,
        REFINEMENT_ENGINE,
      ),
      rematchSummary: rematchSummary(all, data.rematchResults),
      createdAt: new Date().toISOString(),
      summary: recoverySummary(all, data.results, data.judgments),
      currentQueueSummary: recoverySummary(rows, data.results, data.judgments),
      cases: all.map((r) => ({
        ...r,
        report: data.results[recoveryKey(r)] ?? null,
        previousReports: data.previousResults[recoveryKey(r)] ?? [],
        rematchReport: data.rematchResults[recoveryKey(r)] ?? null,
        refinementReport: data.refinementResults[recoveryKey(r)] ?? null,
        humanJudgment: data.judgments[recoveryKey(r)] ?? null,
        candidateRevealed: !!data.revealed[recoveryKey(r)],
        approvalDraft: (() => {
          const key = recoveryKey(r);
          const candidate = approvalCandidate(
            r,
            data.refinementResults[key] ??
              data.rematchResults[key] ??
              data.results[key],
          );
          const draft = data.approvalDrafts[key];
          return candidate && validDraft(candidate, draft) ? draft : null;
        })(),
      })),
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "withheld-recovery-report.json";
    a.click();
    URL.revokeObjectURL(url);
  }
  const visible = selected.filter(
    (r) =>
      filter === "all" ||
      (filter === "refinement"
        ? refinementKeys.has(recoveryKey(r))
        : filter === "rematch"
          ? rematchKeys.has(recoveryKey(r))
          : filter === "unchecked"
            ? !data.results[recoveryKey(r)]
            : filter === "recovered"
              ? data.results[recoveryKey(r)]?.kind === "verified"
              : filter === "held"
                ? data.results[recoveryKey(r)]?.kind === "held"
                : ["missing", "error"].includes(
                    data.results[recoveryKey(r)]?.kind ?? "",
                  )),
  );
  return (
    <section className="rd-audit">
      <div className="rd-section-head">
        <div>
          <h3>Withheld review recovery</h3>
          <p>
            Recheck both positive and negative historical verdicts against their
            original sources. Start with Double Toasted, then move through other
            critics.
          </p>
        </div>
        <button
          className="rd-button quiet"
          disabled={busy || loading}
          onClick={() => setRefresh((n) => n + 1)}
        >
          Refresh queue
        </button>
      </div>
      <p className="rd-callout">
        Model previews are read-only and are not independently proven verdicts.
        Only a separate, explicitly confirmed human publication changes one
        review. Successful captions are reused locally for seven days; model
        checks still run. Older reports do not contain reusable full captions.
      </p>
      {storageError && (
        <p className="rd-error">
          Browser storage is unavailable. Download results before closing this
          page.
        </p>
      )}
      {error && (
        <p className="rd-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p>Loading withheld reviews…</p>
      ) : (
        <>
          {loaded && Object.keys(data.publicationReceipts).length > 0 && (
            <section
              className="rd-callout"
              role="status"
              style={{ display: "block" }}
            >
              <strong>Restored in this browser</strong>
              {Object.values(data.publicationReceipts).map((receipt) => (
                <p key={receipt.id}>
                  {data.cases[
                    Object.keys(data.publicationReceipts).find(
                      (k) => data.publicationReceipts[k]?.id === receipt.id,
                    ) ?? ""
                  ]?.critic ?? "Review"}{" "}
                  · <a href={"/movie/" + receipt.movieId}>View film ↗</a>
                  {receipt.createdMovie ? " · film added to catalogue" : ""}
                  {!receipt.cacheRefreshed
                    ? " · cache refresh may be delayed"
                    : ""}
                </p>
              ))}
            </section>
          )}
          {loaded && approvals.length > 0 && (
            <section style={{ margin: "24px 0" }}>
              <div className="rd-section-head">
                <div>
                  <h3>Approve verified film recoveries</h3>
                  <p>
                    {approvals.length} candidate recoveries across all critics ·{" "}
                    {
                      approvals.filter(
                        ({ candidate, key }) =>
                          validDraft(candidate, data.approvalDrafts[key]) &&
                          data.approvalDrafts[key]?.decision === "approve",
                      ).length
                    }{" "}
                    approval drafts saved. Watch the original before approving;
                    duplicates block publication. Missing films can be added
                    from verified TMDB metadata. Only explicit publication
                    writes to the database.
                  </p>
                </div>
              </div>
              {approvals.map(({ row, candidate, key }) => (
                <RecoveryApproval
                  key={approvalSignature(candidate)}
                  row={row}
                  candidate={candidate}
                  draft={data.approvalDrafts[key]}
                  onPublished={(receipt) => {
                    setData((prev) => ({
                      ...prev,
                      publicationReceipts: {
                        ...prev.publicationReceipts,
                        [key]: receipt,
                      },
                    }));
                    setRefresh((n) => n + 1);
                  }}
                  onSave={(draft) =>
                    setData((prev) => ({
                      ...prev,
                      approvalDrafts: { ...prev.approvalDrafts, [key]: draft },
                    }))
                  }
                />
              ))}
            </section>
          )}
          <div className="rd-actions">
            <label>
              Critic{" "}
              <select
                value={channel}
                disabled={busy}
                onChange={(e) => {
                  setChannel(e.target.value);
                  setExpanded(null);
                }}
              >
                <option value="">All critics</option>
                {channels.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Recovery route{" "}
              <select
                value={lane}
                disabled={busy}
                onChange={(e) => {
                  setLane(e.target.value as RecoveryLane | "");
                  setExpanded(null);
                }}
              >
                <option value="">All reasons ({criticRows.length})</option>
                {recoveryLanes.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label} (
                    {
                      criticRows.filter(
                        (r) => recoveryLane(r, latest(r)) === value,
                      ).length
                    }
                    )
                  </option>
                ))}
              </select>
            </label>
            <label>
              Show{" "}
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">All cases</option>
                <option value="refinement">
                  Catalogue and rating refinement
                </option>
                <option value="rematch">Rematch candidates / results</option>
                <option value="unchecked">Not checked</option>
                <option value="recovered">Candidate passed</option>
                <option value="held">Still withheld</option>
                <option value="unavailable">Unavailable / error</option>
              </select>
            </label>
          </div>
          <p className="rd-muted">
            {summary.total} cases ·{" "}
            {selected.filter((r) => r.storedVerdict === "recommend").length}{" "}
            formerly positive ·{" "}
            {selected.filter((r) => r.storedVerdict === "skip").length} formerly
            negative
          </p>
          <div className="rd-compare">
            <div>
              <small>V7.2 source checks completed</small>
              <strong>
                {summary.checked} / {summary.total}
              </strong>
              <p>
                {summary.held} held · {summary.unavailable} unavailable ·{" "}
                {summary.scopeCorrection} scope corrections
              </p>
            </div>
            <div>
              <small>Candidate proposals, not published</small>
              <strong>
                {summary.eligibleBinary} binary · {summary.eligibleNeutral}{" "}
                mixed
              </strong>
              <p>
                {summary.humanJudged} human judgments ·{" "}
                {summary.independentCompared} compared from pre-check judgments
                · {summary.independentAgreed} agreements ·{" "}
                {summary.independentDisagreed} disagreements
              </p>
            </div>
          </div>
          {(refinementBatch.length > 0 || refinements.checked > 0) && (
            <div className="rd-match-panel">
              <h4>Catalogue &amp; rating refinement · V7.4 preview</h4>
              <p>
                Retry only unresolved V7.3 catalogue cases. Use literal release
                years and conservative channel-specific rating evidence. Past
                successful proposals are untouched.
              </p>
              <p>
                <strong>
                  {refinements.checked} checked ·{" "}
                  {refinements.targetCorrections} proposed title corrections
                </strong>{" "}
                · {refinements.held} held · {refinements.unavailable}{" "}
                unavailable
              </p>
              <button
                className="rd-button primary"
                disabled={!loaded || busy || !refinementBatch.length}
                onClick={() => run(refinementBatch, true, true)}
              >
                {refinementBatch.length
                  ? "Check refinement candidates (" +
                    refinementBatch.length +
                    ")"
                  : "No new refinement candidates"}
              </button>
              {!!refinements.checked && (
                <button
                  className="rd-button quiet"
                  disabled={busy}
                  onClick={() => {
                    setChannel("");
                    setLane("");
                    setFilter("refinement");
                  }}
                >
                  Show refinement results
                </button>
              )}
            </div>
          )}
          {(rematchBatch.length > 0 || rematches.checked > 0) && (
            <div className="rd-match-panel">
              <h4>Recover wrong-title reviews · V7.3 preview</h4>
              <p>
                Recheck only previously held sources with saved captions and a
                possible title or evidence repair. The prior V7.2 result stays
                in your report. Even a passing correction is not published or
                moved.
              </p>
              <p>
                <strong>
                  {rematches.checked} checked · {rematches.targetCorrections}{" "}
                  proposed title corrections
                </strong>{" "}
                · {rematches.sameTargetPassed} same-title passes ·{" "}
                {rematches.scopeCorrections} scope corrections ·{" "}
                {rematches.held} held · {rematches.unavailable} unavailable
              </p>
              <button
                className="rd-button primary"
                disabled={!loaded || busy || !rematchBatch.length}
                onClick={() => run(rematchBatch, true)}
              >
                {rematchBatch.length
                  ? "Check rematch candidates (" + rematchBatch.length + ")"
                  : "No new rematch candidates"}
              </button>
              {!!rematches.checked && (
                <button
                  className="rd-button quiet"
                  disabled={busy}
                  onClick={() => {
                    setChannel("");
                    setLane("");
                    setFilter("rematch");
                  }}
                >
                  Show rematch results
                </button>
              )}
            </div>
          )}
          {olderCount > 0 && (
            <p className="rd-callout">
              {olderCount} earlier results saved. Retest them with V7.2; your
              previous report is preserved for comparison.
            </p>
          )}
          <div className="rd-actions">
            {!!retest.length && (
              <button
                className="rd-button primary"
                disabled={!loaded || busy}
                onClick={() => run(retest)}
              >
                Retest next {retest.length} earlier{" "}
                {retest.length === 1 ? "result" : "results"}
              </button>
            )}
            <button
              className={"rd-button " + (!retest.length ? "primary" : "quiet")}
              disabled={!loaded || busy || !pending.length}
              onClick={() => run(pending)}
            >
              {pending.length
                ? "Check next " +
                  Math.min(BATCH_SIZE, pending.length) +
                  (pending.length === 1 ? " source" : " sources")
                : "No new sources"}
            </button>
            {!channel && !!widerSample.length && (
              <button
                className="rd-button quiet"
                disabled={!loaded || busy}
                onClick={() => {
                  setLane("");
                  run(widerSample);
                }}
              >
                Check cross-critic sample ({widerSample.length})
              </button>
            )}
            {!!retry.length && (
              <button
                className="rd-button quiet"
                disabled={busy}
                onClick={() => run(retry)}
              >
                Retry {retry.length} unavailable
              </button>
            )}
            <button
              className="rd-button"
              disabled={
                (!Object.keys(data.results).length &&
                  !Object.keys(data.judgments).length) ||
                busy
              }
              onClick={exportReport}
            >
              Save private report
            </button>
          </div>
          {busy && (
            <p role="status" className="rd-progress">
              {progress}. Leave this page open.{" "}
              <button
                className="rd-button quiet"
                disabled={stopping}
                onClick={() => {
                  stopRequested.current = true;
                  setStopping(true);
                }}
              >
                {stopping
                  ? "Stopping after this source…"
                  : "Stop after this source"}
              </button>
            </p>
          )}
          <div className="rd-stack">
            {visible.map((row) => (
              <RecoveryRow
                key={recoveryKey(row)}
                row={row}
                report={data.results[recoveryKey(row)]}
                rematch={
                  filter === "refinement"
                    ? (data.refinementResults[recoveryKey(row)] ??
                      data.rematchResults[recoveryKey(row)])
                    : data.rematchResults[recoveryKey(row)]
                }
                judgment={data.judgments[recoveryKey(row)]}
                revealed={!!data.revealed[recoveryKey(row)]}
                expanded={expanded === row.id}
                toggle={() => setExpanded(expanded === row.id ? null : row.id)}
                reveal={() =>
                  setData((prev) => ({
                    ...prev,
                    revealed: { ...prev.revealed, [recoveryKey(row)]: true },
                  }))
                }
                save={(v, n) => saveJudgment(row, v, n)}
                check={() => run([row])}
                busy={busy}
                onOpen={() => onOpen(row.id)}
              />
            ))}
          </div>
          {!visible.length && <p>No cases match this filter.</p>}
        </>
      )}
    </section>
  );
}
function RecoveryRow({
  row,
  report,
  rematch,
  judgment,
  revealed,
  expanded,
  toggle,
  reveal,
  save,
  check,
  busy,
  onOpen,
}: {
  row: RecoveryCase;
  report?: Result;
  rematch?: Result;
  judgment?: HumanJudgment;
  revealed: boolean;
  expanded: boolean;
  toggle: () => void;
  reveal: () => void;
  save: (v: HumanJudgment["verdict"], note: string) => void;
  check: () => void;
  busy: boolean;
  onOpen: () => void;
}) {
  const [verdict, setVerdict] = useState<HumanJudgment["verdict"]>(
    judgment?.verdict ?? "unclear",
  );
  const [note, setNote] = useState(judgment?.note ?? "");
  const proposed = proposedVerdict(report);
  return (
    <article className="rd-report">
      <div className="rd-report-top">
        <div>
          <strong>{row.target}</strong>
          <p className="rd-muted">
            {row.critic} · {row.videoTitle}
          </p>
        </div>
        <button
          className="rd-button quiet"
          onClick={toggle}
          aria-expanded={expanded}
        >
          {expanded ? "Close" : "Inspect"}
        </button>
      </div>
      <div className="rd-actions">
        <a
          className="rd-link"
          href={
            "https://www.youtube.com/watch?v=" + encodeURIComponent(row.videoId)
          }
          target="_blank"
          rel="noreferrer"
        >
          Watch original source
        </a>
        {report ? (
          <span
            className={
              "rd-badge " + (report.kind === "verified" ? "good" : "warn")
            }
          >
            {report.kind === "verified"
              ? "Candidate passed"
              : report.kind === "held"
                ? "Still withheld"
                : "Unavailable"}
          </span>
        ) : (
          <span className="rd-muted">Not checked</span>
        )}
        {report && report.engine !== CURRENT_RECOVERY_ENGINE && (
          <span className="rd-badge warn">Earlier engine · retest needed</span>
        )}
        {rematch && (
          <span
            className={
              "rd-badge " + (rematch.kind === "verified" ? "good" : "warn")
            }
          >
            {rematch.kind === "verified"
              ? rematch.inspection?.targetChanged
                ? "Title correction proposed"
                : "Rematch preview passed"
              : "Rematch still withheld"}
          </span>
        )}
        {judgment && (
          <span className="rd-badge">
            {judgment.recordedBeforePreview
              ? "Source judged before AI check"
              : "Source judged after check/reveal"}
          </span>
        )}
      </div>
      {expanded && (
        <>
          <div className="rd-match-panel">
            <h4>Independent source judgment</h4>
            <p>
              Watch the original before running AI or revealing the stored
              verdict. Check the exact title/scope and record the actual critic
              or panel's conclusion. Do not guess if you cannot establish it.
            </p>
            <label>
              Actual conclusion{" "}
              <select
                value={verdict}
                onChange={(e) =>
                  setVerdict(e.target.value as HumanJudgment["verdict"])
                }
              >
                {Object.entries(names).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Evidence / timestamp{" "}
              <textarea
                maxLength={500}
                placeholder="What is the actual reviewer’s conclusion, or why is the source unsuitable?"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <button
              className="rd-button"
              disabled={note.trim().length < 15 || busy}
              onClick={() => save(verdict, note)}
            >
              Save source judgment (local only)
            </button>
          </div>
          {!report && (
            <button className="rd-button quiet" disabled={busy} onClick={check}>
              Check this source with AI
            </button>
          )}
          {!revealed && (
            <button className="rd-button quiet" onClick={reveal}>
              Reveal historical verdict and candidate evidence
            </button>
          )}
          {revealed && (
            <>
              <div className="rd-compare">
                <div>
                  <small>Historical (withheld)</small>
                  <strong>{names[row.storedVerdict]}</strong>
                  <p>{humanReason(row.reason)}</p>
                </div>
                <div>
                  <small>Candidate (not published)</small>
                  <strong>
                    {proposed
                      ? names[proposed]
                      : report?.kind === "verified"
                        ? "Scope repair proposed"
                        : report
                          ? humanReason(report.reason)
                          : "Not checked"}
                  </strong>
                  <p>
                    {report?.target?.title ??
                      report?.inspection?.identity?.title ??
                      ""}
                  </p>
                </div>
              </div>
              {report?.inspection?.verdictEvidence && (
                <p className="rd-evidence">
                  Literal overall verdict evidence: “
                  {report.inspection.verdictEvidence}”
                </p>
              )}
              {report?.inspection?.ratingEvidence && (
                <p className="rd-evidence">
                  Literal final rating: “{report.inspection.ratingEvidence}”
                </p>
              )}
              {report?.captionCache && (
                <p className="rd-muted">
                  {report.captionCache.status === "hit"
                    ? "Reused local captions · " +
                      report.captionCache.provider +
                      " · no caption API call"
                    : report.captionCache.status === "saved"
                      ? "Saved source captions locally · " +
                        report.captionCache.provider
                      : "No new captions saved locally"}
                </p>
              )}
              {report?.captionChecks?.length ? (
                <p className="rd-muted">
                  Captions:{" "}
                  {report.captionChecks
                    .map(
                      (c) =>
                        `${c.provider} (${c.attempts} ${c.attempts === 1 ? "attempt" : "attempts"}): ${humanReason(c.outcome)}`,
                    )
                    .join(" · ")}
                </p>
              ) : null}
              {report?.inspection?.scopeEvidence && (
                <p className="rd-evidence">
                  Literal scope evidence: “{report.inspection.scopeEvidence}”
                </p>
              )}
              {report?.result?.snippet && (
                <p>Supported candidate quote: “{report.result.snippet}”</p>
              )}
              {report?.inspection?.verification && (
                <p className="rd-muted">
                  Independent model check: identity{" "}
                  {report.inspection.verification.identity}; verdict{" "}
                  {report.inspection.verification.verdictSupported
                    ? "supported"
                    : "not supported"}
                  ; firsthand{" "}
                  {report.inspection.verification.firsthandVerdictSupported
                    ? "supported"
                    : "not established"}
                  ; channel{" "}
                  {report.inspection.verification.channelVerdictSupported
                    ? "supported"
                    : "not established"}
                  .
                </p>
              )}
              {report?.model && (
                <p className="rd-muted">
                  {report.model} · {report.engine ?? "earlier preview"}
                </p>
              )}
              {rematch && (
                <div className="rd-match-panel">
                  <h4>
                    {rematch.engine === REFINEMENT_ENGINE
                      ? "V7.4 catalogue & rating refinement"
                      : "V7.3 rematch preview"}{" "}
                    · not published
                  </h4>
                  <div className="rd-compare">
                    <div>
                      <small>Historical target</small>
                      <strong>{row.target}</strong>
                      <p>
                        {row.medium} · ID {row.targetId}
                      </p>
                    </div>
                    <div>
                      <small>
                        {rematch.kind === "verified"
                          ? "Verified model proposal"
                          : "Unconfirmed candidate"}
                      </small>
                      <strong>
                        {rematch.target?.title ??
                          rematch.inspection?.identity?.title ??
                          "Not resolved"}
                      </strong>
                      <p>
                        {rematch.target
                          ? [
                              rematch.target.releaseDate?.slice(0, 4),
                              rematch.target.medium,
                              "ID " + rematch.target.id,
                              rematch.target.season != null
                                ? "Season " + rematch.target.season
                                : null,
                              rematch.target.episode != null
                                ? "Episode " + rematch.target.episode
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")
                          : ""}
                      </p>
                    </div>
                  </div>
                  <p>
                    {rematch.kind === "verified" && rematch.result ? (
                      <strong>
                        {rematch.result.isNeutral
                          ? "Mixed / neutral"
                          : rematch.result.recommend === true
                            ? "Recommends"
                            : "Skip it"}
                      </strong>
                    ) : (
                      humanReason(rematch.reason)
                    )}
                  </p>
                  {rematch.inspection?.verdictEvidence && (
                    <p className="rd-evidence">
                      Literal verdict evidence: “
                      {rematch.inspection.verdictEvidence}”
                    </p>
                  )}
                  {rematch.result?.snippet && (
                    <p>Candidate quote: “{rematch.result.snippet}”</p>
                  )}
                  {rematch.inspection?.catalogueYearSearch !== undefined && (
                    <p className="rd-muted">
                      Catalogue search narrowed to explicit release year{" "}
                      {rematch.inspection.catalogueYearSearch}.
                    </p>
                  )}
                  {rematch.inspection?.ratingProfile && (
                    <p className="rd-muted">
                      {rematch.inspection.ratingProfile.profile}:{" "}
                      {humanReason(rematch.inspection.ratingProfile.reason)}
                      {rematch.inspection.ratingProfile.observedRating
                        ? " · “" +
                          rematch.inspection.ratingProfile.observedRating +
                          "”"
                        : ""}
                    </p>
                  )}
                  {rematch.inspection?.evidenceRetried && (
                    <p className="rd-muted">
                      One extra source-only evidence check.
                    </p>
                  )}
                  {rematch.inspection?.explicitYearNormalized && (
                    <p className="rd-muted">
                      Explicit release year separated from the title.
                    </p>
                  )}
                  {rematch.captionCache?.status === "hit" && (
                    <p className="rd-muted">
                      Reused local captions · no caption API call
                    </p>
                  )}
                  <p className="rd-muted">
                    No review has moved or been scored. Confirm the original
                    source before any future correction.
                  </p>
                </div>
              )}
              <button className="rd-button quiet" onClick={onOpen}>
                Open in Review Library for manual correction
              </button>
            </>
          )}
        </>
      )}
    </article>
  );
}
