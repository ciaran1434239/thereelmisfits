"use client";

import { ScopePreviewButton } from "./scope-preview";
import { IngestionInbox } from "./ingestion-inbox";
import { AutomationStatus } from "./automation-status";
import { IngestionPreview } from "./ingestion-preview";
import { ReviewRecovery } from "./review-recovery";
import { BetaAuditPlan } from "./beta-audit-plan";
import { HistoricalReviews } from "./historical-reviews";
import type { InspectionAttempt } from "@/lib/reviews/candidate-inspect";
import { useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  ClipboardCheck,
  Download,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

export type Creator = {
  id: string;
  name: string;
  handle: string;
  avatar_url: string | null;
  youtube_channel_id: string;
  content_types: string[] | null;
  discovery?: { last_attempt_at: string | null; last_complete_at: string | null; failed: boolean; pending: number } | null;
};
export type Quality =
  "all" | "pending" | "needs_review" | "legacy" | "verified";
export type ReviewSummary = {
  pending: number;
  withheld: number;
  legacy: number;
  verified: number;
};
export type OpenLibrary = (quality: Quality, id?: string) => void;

export async function api<T = any>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const result = await response.json();
  if (!response.ok || result?.success === false)
    throw new Error(result?.error || "Request failed. Please try again.");
  return result;
}
export function jsonBody(value: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  };
}
export function verdictText(value: boolean | null | undefined) {
  return value === true
    ? "Recommends"
    : value === false
      ? "Skips it"
      : "No clear verdict";
}
export const qualityTitles: Record<Quality, string> = {
  all: "All reviews",
  pending: "Awaiting verification",
  needs_review: "Withheld",
  legacy: "Legacy, not audited",
  verified: "Verified",
};
export function humanReason(reason?: string) {
  const names: Record<string, string> = {
    verified: "Evidence checks passed",
    firsthand_movie_viewing_unconfirmed:
      "The source may explicitly say the film was not watched",
    partial_season_unconfirmed:
      "A partial season or split release is not a complete-season verdict",
    firsthand_verdict_unconfirmed:
      "The verdict may come from someone who did not review the title",
    channel_verdict_unconfirmed:
      "The designated reviewer or panel verdict could not be established",
    borderline_channel_rating:
      "The channel’s rating is borderline; a separate explicit recommendation is required",
    channel_rating_verdict_conflict:
      "The stated channel rating contradicts the proposed verdict",
    stored_target_mismatch:
      "The original video appears to review a different production",
    catalogue_match_unconfirmed:
      "The exact film or series could not be confirmed",
    ambiguous_catalogue_match: "The catalogue did not establish a unique title and version",
    catalogue_search_too_broad: "Too many catalogue results to check safely",
    catalogue_exact_title_missing: "No exact film or series title was found",
    catalogue_release_unconfirmed: "The matching title has no confirmed eligible release date",
    catalogue_year_mismatch: "The review year does not match the eligible catalogue release",
    catalogue_multiple_versions: "More than one version matches this title and year",
    catalogue_cross_medium_ambiguous: "Both a film and a series match; the source does not establish which",
    catalogue_target_evidence_unconfirmed: "The catalogue title or version is not supported by the source evidence",
    catalogue_access_denied: "Catalogue access denied; check the TMDB credentials",
    catalogue_rate_limited: "Catalogue service rate or quota limit reached",
    catalogue_provider_error: "Catalogue service unavailable; retry later",
    catalogue_request_rejected: "Catalogue service rejected the request",
    catalogue_timeout: "Catalogue lookup timed out; retry later",
    catalogue_network_error: "Catalogue connection failed; retry later",
    catalogue_invalid_response: "Catalogue search was incomplete or returned invalid data; retry later",
    wrong_creator: "The source channel does not match the stored critic",
    transcript_missing_unusable_or_too_long:
      "A complete usable transcript was unavailable",
    caption_invalid_request:
      "Caption request configuration or video ID is invalid",
    caption_access_denied:
      "Caption provider denied access; check the API key and subscription",
    caption_rate_limited:
      "Caption provider rate or quota limit reached; try later or review the subscription",
    caption_source_restricted:
      "This video is restricted for the caption provider; other reviews can continue",
    caption_no_native_track:
      "The fallback provider confirmed no native captions; retry is spaced out",
    caption_not_found:
      "Caption provider could not find this video or its captions",
    caption_provider_error: "Caption provider failed after a bounded retry",
    caption_http_error: "Caption provider rejected the request",
    caption_network_error:
      "Caption provider connection failed after a bounded retry",
    caption_timeout: "Caption request timed out after a bounded retry",
    caption_payload_too_large: "Caption response exceeds the safe size limit",
    caption_format_unrecognised:
      "Caption provider returned an unsupported format",
    caption_too_short: "Caption text was empty or too short to verify a review",
    caption_too_long: "Caption text exceeds the safe full-transcript limit",
    thumbnail_unavailable: "The video thumbnail was unavailable",
    video_metadata_unavailable: "YouTube source information was unavailable",
    extraction_unavailable: "AI extraction did not complete",
    human_withheld: "Withheld manually; original verdict preserved",
    human_dismissed: "Previously dismissed by an administrator",
    reclassified_verify_verdict_before_publishing:
      "Target corrected; check the original verdict before publishing",
    reassigned_verify_verdict_before_publishing:
      "Target corrected; check the original verdict before publishing",
    not_review: "Not a full-title review",
    mixed_or_unclear_verdict: "The overall recommendation is unclear",
    no_clear_verdict: "No unambiguous overall recommendation was established",
    episode_multiple_or_unknown_scope:
      "Not established as a complete film, season or series review",
    explicit_season_not_series:
      "First-season review cannot count as a whole-series verdict",
    focused_plot_commentary: "Ending or scene analysis, not a dedicated review",
    unverified_identity_evidence:
      "The model could not copy literal title-identity evidence",
    identity_not_confirmed:
      "Independent verifier could not confirm the exact title or scope",
    verdict_evidence_missing: "No exact supported overall-verdict excerpt",
    verifier_disagrees:
      "The independent verdict check did not agree with the extraction",
  };
  return reason
    ? (names[reason] ?? reason.replaceAll("_", " "))
    : "Needs human review";
}

type Report = {
  id: string;
  videoId?: string;
  title: string;
  reason: string;
  oldTarget?: { type?: string; id?: number };
  oldRecommend?: boolean | null;
  oldSnippet?: string | null;
  oldScore?: number | null;
  candidate?: {
    title?: string;
    medium?: string;
    id?: number;
    season?: number | null;
  };
  proposedRecommend?: boolean | null;
  proposedSnippet?: string | null;
  verdictEvidence?: string;
  changed?: boolean;
  engine?: string;
  inspection?: InspectionAttempt[];
};
export type EngineResult = {
  success?: boolean;
  audit?: boolean;
  processed?: number;
  enriched?: number;
  held?: number;
  noContent?: number;
  failed?: number;
  added?: number;
  existing?: number;
  skipped?: number;
  needsReview?: number;
  timedOut?: boolean;
  deferred?: number;
  budgetReached?: boolean;
  stoppedReason?: string | null;
  channelFailures?: number;
  discovery?: {
    discoveredSources: number;
    excludedByFormat: number;
    unknownDateSources: number;
    candidateSources: number;
    unvisitedSources: number;
    channels: number;
    channelsRead: number;
    channelsIncomplete: number;
  };
  reports?: Report[];
  nextCursor?: string | null;
  issues?: { videoId: string; reason: string }[];
};
type Task = "import" | "verify" | "audit";

export function AuditReport({
  report: r,
  onOpen,
  showOpen = true,
}: {
  report: Report;
  onOpen?: OpenLibrary;
  showOpen?: boolean;
}) {
  const passed = r.reason === "verified";
  return (
    <article className="rd-report">
      <div className="rd-report-top">
        <span className={"rd-badge " + (passed ? "good" : "warn")}>
          {passed
            ? r.changed
              ? "Proposed change"
              : "Evidence passed"
            : "Check needed"}
        </span>
        {r.videoId && (
          <a
            className="rd-link"
            href={
              "https://www.youtube.com/watch?v=" + encodeURIComponent(r.videoId)
            }
            target="_blank"
            rel="noreferrer"
          >
            Watch source <ArrowUpRight size={14} />
          </a>
        )}
      </div>
      <h4>{r.title}</h4>
      <p>{humanReason(r.reason)}</p>
      {r.candidate && (
        <p className="rd-muted">
          Suggested match: <strong>{r.candidate.title}</strong> ·{" "}
          {r.candidate.medium === "tv" ? "TV" : r.candidate.medium}
          {r.candidate.season ? " · Season " + r.candidate.season : ""}{" "}
          {r.candidate.id ? " · ID " + r.candidate.id : ""}
        </p>
      )}
      {passed && (
        <div className="rd-compare">
          <div>
            <small>Currently stored</small>
            <strong>{verdictText(r.oldRecommend)}</strong>
            <p>{r.oldSnippet ? "“" + r.oldSnippet + "”" : "No quote"}</p>
          </div>
          <div>
            <small>New engine proposes</small>
            <strong>{verdictText(r.proposedRecommend)}</strong>
            <p>
              {r.proposedSnippet
                ? "“" + r.proposedSnippet + "”"
                : "No supported quote"}
            </p>
          </div>
        </div>
      )}
      {!passed && r.oldSnippet && (
        <p className="rd-muted">Stored quote: “{r.oldSnippet}”</p>
      )}
      {r.verdictEvidence && (
        <p className="rd-evidence">
          Transcript evidence: “{r.verdictEvidence}”
        </p>
      )}
      {r.engine && <p className="rd-muted">Engine: {r.engine}</p>}
      {!!r.inspection?.length && (
        <details>
          <summary>
            Evidence checks ({r.inspection.length} attempt
            {r.inspection.length === 1 ? "" : "s"})
          </summary>
          {r.inspection.map((a, i) => (
            <div key={i} className="rd-report">
              <p>
                <strong>Attempt {i + 1}</strong> ·{" "}
                {a.title ?? "No title established"} ·{" "}
                {a.medium ?? "unknown medium"} · {a.scope ?? "unknown scope"}
                {a.season != null ? " " + a.season : ""}
                {a.year != null ? " · " + a.year : ""}
              </p>
              <p>
                Identity wording:{" "}
                {a.identityEvidenceMatched
                  ? "found in source"
                  : "not established"}
                {a.metadataEvidenceRecovered
                  ? " · recovered from exact video title"
                  : ""}
                {a.identityIssue ? " · " + humanReason(a.identityIssue) : ""}
              </p>
              <p>
                Catalogue: {a.catalogue.replaceAll("_", " ")}
                {a.resolvedTarget
                  ? " · " +
                    a.resolvedTarget.title +
                    " (ID " +
                    a.resolvedTarget.id +
                    ")"
                  : ""}
              </p>
              <p>
                Proposed verdict (unverified):{" "}
                {verdictText(a.proposedRecommend)} · Evidence:{" "}
                {a.verdictEvidenceMatched
                  ? "literal source match"
                  : "not established"}
              </p>
              {a.verdictEvidence && (
                <p className="rd-evidence">
                  Source words (not automatically publishable): “
                  {a.verdictEvidence}”
                </p>
              )}
              {a.verifier ? (
                <p>
                  Latest verifier check: identity {a.verifier.identity}; verdict{" "}
                  {verdictText(a.verifier.recommend)}; evidence{" "}
                  {a.verifier.verdictSupported ? "supported" : "not supported"};
                  firsthand{" "}
                  {a.verifier.firsthandVerdictSupported
                    ? "supported"
                    : "not established"}
                  ; channel{" "}
                  {a.verifier.channelVerdictSupported
                    ? "supported"
                    : "not established"}
                  ; quote{" "}
                  {a.verifier.quoteSupported ? "supported" : "not supported"}.
                </p>
              ) : (
                <p className="rd-muted">No independent verification result.</p>
              )}
            </div>
          ))}
        </details>
      )}
      {showOpen && onOpen && (
        <button className="rd-button quiet" onClick={() => onOpen("all", r.id)}>
          Inspect stored review
        </button>
      )}
    </article>
  );
}

export function ReviewDesk({
  creators,
  summary,
  summaryError,
  onRefresh,
  openLibrary,
}: {
  creators: Creator[];
  summary: ReviewSummary | null;
  summaryError: string;
  onRefresh: () => void;
  openLibrary: OpenLibrary;
}) {
  const [channel, setChannel] = useState("");
  const [period, setPeriod] = useState("24");
  const [busy, setBusy] = useState<Task | null>(null);
  const [results, setResults] = useState<Partial<Record<Task, EngineResult>>>(
    {},
  );
  const [errors, setErrors] = useState<Partial<Record<Task, string>>>({});
  const [cursors, setCursors] = useState<
    Record<"verify" | "audit", string | null>
  >({ verify: null, audit: null });
  const [auditOpen, setAuditOpen] = useState(false);
  const [inboxRefresh, setInboxRefresh] = useState(0);

  async function run(task: Task) {
    if (busy) return;
    if (
      task === "audit" &&
      !confirm(
        "Audit up to 10 existing reviews against the new AI engine? This uses API credits but does not change any reviews.",
      )
    )
      return;
    setBusy(task);
    setErrors((e) => ({ ...e, [task]: undefined }));
    try {
      const q = new URLSearchParams();
      let url: string;
      if (task === "import") {
        if (period !== "recent") q.set("since", period);
        if (channel) q.set("creator", channel);
        url = "/api/deep-sync?" + q;
      } else {
        q.set("limit", "10");
        if (task === "audit") {
          q.set("audit", "true");
          q.set("scope", "legacy");
        }
        if (channel) q.set("creator_id", channel);
        if (cursors[task]) q.set("cursor", cursors[task]!);
        url = "/api/backfill?" + q;
      }
      const result = await api<EngineResult>(url);
      setResults((r) => ({ ...r, [task]: result }));
      if (task !== "import")
        setCursors((c) => ({ ...c, [task]: result.nextCursor ?? null }));
      onRefresh();
      setInboxRefresh((n) => n + 1);
    } catch (e) {
      setErrors((r) => ({
        ...r,
        [task]: e instanceof Error ? e.message : "Request failed",
      }));
    } finally {
      setBusy(null);
    }
  }
  function changeChannel(value: string) {
    setChannel(value);
    setResults({});
    setErrors({});
    setCursors({ verify: null, audit: null });
  }
  const stat = (
    label: string,
    value: number | undefined,
    quality: Quality,
    description: string,
    tone: string,
  ) => (
    <button className={"rd-stat " + tone} onClick={() => openLibrary(quality)}>
      <span>{label}</span>
      <strong>{value == null ? "—" : value.toLocaleString("en-IE")}</strong>
      <small>
        {description} <ArrowUpRight size={13} />
      </small>
    </button>
  );
  function outcome(task: Task) {
    const r = results[task],
      error = errors[task];
    return (
      <>
        {error && (
          <p className="rd-error" role="alert">
            {error}
          </p>
        )}
        {busy === task && (
          <p className="rd-progress" role="status">
            <RefreshCw size={15} className="rd-spin" /> Working through the
            batch. This can take a few minutes; leave this page open.
          </p>
        )}
        {r && (
          <div className="rd-outcome" aria-live="polite">
            {task === "import" ? (
              <>
                <strong>{r.added ?? 0} new reviews queued</strong>
                <p>
                  {r.existing ?? 0} already imported · {r.skipped ?? 0} skipped
                  · {r.needsReview ?? 0} uncertain sources saved in the inbox.
                </p>
                {r.discovery && (
                  <details>
                    <summary>Import coverage</summary>
                    <p>
                      {r.discovery.channelsRead} of {r.discovery.channels}{" "}
                      channel playlists read · {r.discovery.discoveredSources}{" "}
                      unique uploads found in the selected window ·{" "}
                      {r.discovery.excludedByFormat} excluded by format.
                    </p>
                    <p>
                      {r.discovery.candidateSources} unique candidates
                      (including due retries) · {r.discovery.unvisitedSources}{" "}
                      not reached in this run.
                      {r.discovery.unknownDateSources
                        ? ` ${r.discovery.unknownDateSources} uploads had no usable publication date.`
                        : ""}
                    </p>
                    {!!r.discovery.channelsIncomplete && (
                      <p className="rd-warning">
                        {r.discovery.channelsIncomplete} channel scans stopped
                        at the page or time limit, or failed. These counts
                        describe the pages actually read, not the entire
                        catalogue.
                      </p>
                    )}
                  </details>
                )}
                {!!r.deferred && (
                  <p>
                    {r.deferred} previously checked, cooling down or held
                    sources not reprocessed.
                  </p>
                )}
                {r.budgetReached && (
                  <p className="rd-warning">
                    Reached the bounded import budget. Run again for more new
                    uploads.
                  </p>
                )}
                {!!r.channelFailures && (
                  <p className="rd-warning">
                    {r.channelFailures} channel playlists could not be read.
                  </p>
                )}
                {r.stoppedReason && (
                  <p className="rd-warning">
                    Stopped: {humanReason(r.stoppedReason)}. Check the inbox
                    before retrying.
                  </p>
                )}
                {r.timedOut && (
                  <p className="rd-warning">
                    Reached the time limit. Run again to continue; duplicate
                    videos are skipped.
                  </p>
                )}
                {!!r.issues?.length && (
                  <details>
                    <summary>Uncertain candidates ({r.issues.length})</summary>
                    <ul className="rd-issues">
                      {r.issues.map((i, n) => (
                        <li key={n}>
                          <a
                            target="_blank"
                            rel="noreferrer"
                            href={
                              "https://www.youtube.com/watch?v=" +
                              encodeURIComponent(i.videoId)
                            }
                          >
                            {i.videoId}
                          </a>{" "}
                          — {humanReason(i.reason)}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            ) : (
              <>
                <strong>{r.processed ?? 0} reviews checked</strong>
                <p>
                  {r.enriched ?? 0}{" "}
                  {task === "audit"
                    ? "passed evidence checks"
                    : "verified and published"}{" "}
                  · {r.held ?? 0}{" "}
                  {task === "audit" ? "questionable" : "withheld"} ·{" "}
                  {r.noContent ?? 0} missing evidence · {r.failed ?? 0} failed.
                </p>
                {!!r.deferred && (
                  <p>{r.deferred} sources deferred by the private queue.</p>
                )}
                {r.stoppedReason && (
                  <p className="rd-warning">
                    Stopped: {humanReason(r.stoppedReason)}.
                  </p>
                )}
                {task === "audit" && (
                  <p>
                    No existing data was changed. Compare each proposal with the
                    original video before making corrections.
                  </p>
                )}
                {r.nextCursor ? (
                  <p>
                    More reviews remain in this pass. Click the button again to
                    continue.
                  </p>
                ) : (
                  <p>End of this pass. A new pass starts from the beginning.</p>
                )}
                {!!r.reports?.length && (
                  <details open={task === "audit"}>
                    <summary>
                      Review-by-review results ({r.reports.length})
                    </summary>
                    <div className="rd-reports">
                      {r.reports.map((report, i) => (
                        <AuditReport
                          key={report.id + "-" + i}
                          report={report}
                          onOpen={openLibrary}
                        />
                      ))}
                    </div>
                  </details>
                )}
              </>
            )}
          </div>
        )}
      </>
    );
  }
  return (
    <div className="rd-stack">
      <div className="rd-section-head">
        <div>
          <h2>Review desk</h2>
          <p>
            Bring in new videos, check the evidence, then resolve anything the
            engine couldn't verify.
          </p>
        </div>
        <button
          className="rd-button quiet"
          onClick={onRefresh}
          disabled={!!busy}
        >
          <RefreshCw size={15} /> Refresh counts
        </button>
      </div>
      {summaryError && (
        <p className="rd-error" role="alert">
          {summaryError}
        </p>
      )}
      <div className="rd-stats">
        {stat(
          "Awaiting verification",
          summary?.pending,
          "pending",
          "New or unscored",
          "",
        )}
        {stat(
          "Withheld",
          summary?.withheld,
          "needs_review",
          "Not included in scores",
          "warning",
        )}
        {stat(
          "Legacy to audit",
          summary?.legacy,
          "legacy",
          "Older automatic verdicts",
          "",
        )}
        {stat(
          "Verified",
          summary?.verified,
          "verified",
          "Evidence checked or confirmed",
          "positive",
        )}
      </div>
      <div className="rd-taskbar">
        <label htmlFor="rd-channel">Work on</label>
        <select
          id="rd-channel"
          value={channel}
          disabled={!!busy}
          onChange={(e) => changeChannel(e.target.value)}
        >
          <option value="">All critic channels</option>
          {creators.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <span className="rd-muted">
          Applies to import, verification and audit.
        </span>
      </div>
      <section className="rd-task">
        <span className="rd-step">
          <Download size={23} />
        </span>
        <div className="rd-task-content">
          <h3>1. Import new reviews</h3>
          <p>
            Find recent YouTube uploads and match them to the right movie or
            series. New matches start unscored.
          </p>
          <div className="rd-actions">
            <select
              aria-label="Upload date range"
              value={period}
              disabled={!!busy}
              onChange={(e) => setPeriod(e.target.value)}
            >
              <option value="24">Last 24 hours</option>
              <option value="120">Last 5 days</option>
              <option value="recent">Recent uploads (up to 200/channel)</option>
            </select>
            <button
              className="rd-button primary"
              disabled={!!busy}
              onClick={() => run("import")}
            >
              {busy === "import" ? "Importing…" : "Find new reviews"}
            </button>
          </div>
          {outcome("import")}
        </div>
      </section>
      <section className="rd-task">
        <span className="rd-step">
          <ShieldCheck size={23} />
        </span>
        <div className="rd-task-content">
          <h3>2. Verify new reviews</h3>
          <p>
            Read full transcripts and check the verdict twice. Publish only
            supported recommendations; a quote is optional. Failed sources
            return to the inbox with a bounded retry delay. Existing scored
            reviews are never overwritten.
          </p>
          <div className="rd-actions">
            <button
              className="rd-button primary"
              disabled={!!busy}
              onClick={() => run("verify")}
            >
              {busy === "verify"
                ? "Verifying…"
                : cursors.verify
                  ? "Verify next batch"
                  : "Verify 10 reviews"}
            </button>
            {cursors.verify && (
              <button
                className="rd-button quiet"
                disabled={!!busy}
                onClick={() => setCursors((c) => ({ ...c, verify: null }))}
              >
                Restart pass
              </button>
            )}
            <button className="rd-link" onClick={() => openLibrary("pending")}>
              View pending queue <ArrowUpRight size={14} />
            </button>
          </div>
          {outcome("verify")}
        </div>
      </section>
      <section className="rd-task">
        <span className="rd-step warn">
          <CircleAlert size={23} />
        </span>
        <div className="rd-task-content">
          <h3>3. Resolve withheld reviews</h3>
          <p>
            Watch the original video when identity or verdict is uncertain.
            Correct the match, confirm a verdict or leave it hidden. No need to
            delete its history.
          </p>
          <button
            className="rd-button"
            onClick={() => openLibrary("needs_review")}
          >
            Open withheld queue
            {summary?.withheld != null ? " (" + summary.withheld + ")" : ""}
          </button>
        </div>
      </section>
      {process.env.NODE_ENV === "development" && (
        <IngestionPreview channel={channel} />
      )}
      <HistoricalReviews
        onOpen={(id) => openLibrary("all", id)}
        onRefresh={() => {
          onRefresh();
          setInboxRefresh((n) => n + 1);
        }}
      />
      <AutomationStatus />
      <IngestionInbox
        channel={channel}
        onOpen={(id) => openLibrary("all", id)}
        onRefresh={onRefresh}
        refreshToken={inboxRefresh}
      />
      {process.env.NODE_ENV === "development" && (
        <ReviewRecovery onOpen={(id) => openLibrary("needs_review", id)} />
      )}
      {process.env.NODE_ENV === "development" && (
        <section className="rd-audit">
          <div className="rd-section-head">
            <div>
              <h3>TV recovery preview</h3>
              <p>
                Find genuine mixed reviews and exact series, season or episode
                verdicts in the old TV catalogue. Checks up to three sources per
                click. Nothing is published or changed.
              </p>
            </div>
          </div>
          <ScopePreviewButton onOpen={(id) => openLibrary("all", id)} />
        </section>
      )}
      <section className="rd-audit">
        <div className="rd-section-head">
          <div>
            <div className="rd-inline">
              <ClipboardCheck size={21} />
              <h3>Audit older reviews</h3>
            </div>
            <p>
              Check existing automatic verdicts and quotes without modifying
              them. Useful for testing the AI and spotting errors like the Harry
              Potter mismatch.
            </p>
          </div>
          <button
            className="rd-button quiet"
            aria-expanded={auditOpen}
            onClick={() => setAuditOpen(!auditOpen)}
          >
            {auditOpen ? "Close audit" : "Open audit"}
          </button>
        </div>
        {auditOpen && (
          <div>
            <BetaAuditPlan onOpen={(id) => openLibrary("legacy", id)} />
            <p className="rd-callout">
              <CheckCircle2 size={17} /> Read-only · up to 10 existing reviews
              per batch · uses OpenAI credits. The current model is GPT-4o mini.
            </p>
            <div className="rd-actions">
              <button
                className="rd-button"
                disabled={!!busy}
                onClick={() => run("audit")}
              >
                {busy === "audit"
                  ? "Auditing…"
                  : cursors.audit
                    ? "Audit next batch"
                    : "Audit 10 older reviews"}
              </button>
              {cursors.audit && (
                <button
                  className="rd-button quiet"
                  disabled={!!busy}
                  onClick={() => setCursors((c) => ({ ...c, audit: null }))}
                >
                  Restart pass
                </button>
              )}
            </div>
            {outcome("audit")}
          </div>
        )}
      </section>
    </div>
  );
}
