// Local human approval drafts, not an accuracy benchmark or permission to write.
import { movieViewingUnconfirmed } from "./firsthand.ts";
import type { ScopedPreview } from "./scoped-candidate.ts";
import {
  recoveryKey,
  CURRENT_RECOVERY_ENGINE,
  REMATCH_ENGINE,
  REFINEMENT_ENGINE,
  type RecoveryCase,
  type RecoveryResult,
} from "./recovery-queue.ts";
import {
  checkedQuote,
  candidateMultiReview,
  containsExactWords,
  explicitlyYear,
  multipleReviewCue,
  normalizeTitle,
  televisionCue,
  titleMention,
  type Source,
} from "./policy.ts";

type Report = Partial<ScopedPreview> &
  RecoveryResult & { id: string; videoId?: string };
export type ApprovalCandidate = {
  id: string;
  videoId: string;
  expectedKey: string;
  oldId: number;
  targetId: number;
  targetTitle: string;
  releaseDate: string;
  engine: string;
  recommend: boolean;
  evidence: string;
  snippet: string | null;
};
export type ApprovalReadiness = {
  ready: boolean;
  createMissing?: boolean;
  blockers: string[];
  checkedAt: string;
};
export type RecoveryReceipt = {
  id: string;
  oldMovieId: number;
  movieId: number;
  createdMovie: boolean;
  cacheRefreshed: boolean;
  checkedAt: string;
};
export type ApprovalDraft = {
  signature: string;
  decision: "approve" | "withhold";
  titleConfirmed: boolean;
  verdictConfirmed: boolean;
  includeQuote: boolean;
  note: string;
  checkedAt: string;
  readiness?: ApprovalReadiness;
};
const positiveId = (v: unknown) =>
  typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const bounded = (v: unknown, min: number, max: number): v is string =>
  typeof v === "string" && v.trim().length >= min && v.length <= max;
export function validCandidate(
  c: ApprovalCandidate | null | undefined,
): c is ApprovalCandidate {
  return (
    !!c &&
    typeof c.id === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(c.id) &&
    typeof c.videoId === "string" &&
    /^[\w-]{11}$/.test(c.videoId) &&
    bounded(c.expectedKey, 1, 4000) &&
    positiveId(c.oldId) &&
    positiveId(c.targetId) &&
    bounded(c.targetTitle, 1, 200) &&
    typeof c.releaseDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(c.releaseDate) &&
    Number.isFinite(Date.parse(c.releaseDate)) &&
    new Date(c.releaseDate).toISOString().slice(0, 10) === c.releaseDate &&
    (c.oldId === c.targetId
      ? [CURRENT_RECOVERY_ENGINE, REMATCH_ENGINE, REFINEMENT_ENGINE]
      : [REMATCH_ENGINE, REFINEMENT_ENGINE]
    ).includes(c.engine) &&
    typeof c.recommend === "boolean" &&
    bounded(c.evidence, 3, 500) &&
    (c.snippet === null || bounded(c.snippet, 12, 180))
  );
}
export function approvalCandidate(
  row: RecoveryCase,
  report?: Report,
): ApprovalCandidate | null {
  const t = report?.target,
    i = report?.inspection,
    r = report?.result,
    v = i?.verification;
  if (
    row.medium !== "movie" ||
    row.season !== null ||
    row.episode !== null ||
    !report ||
    report.id !== row.id ||
    report.videoId !== row.videoId ||
    report.kind !== "verified" ||
    !t ||
    t.medium !== "movie" ||
    t.season !== null ||
    t.episode != null ||
    !i ||
    (t.id !== row.targetId
      ? i.targetChanged !== true
      : i.targetChanged === true ||
        (report.engine !== CURRENT_RECOVERY_ENGINE &&
          i.targetChanged !== false)) ||
    i.scopeChanged !== false ||
    !r ||
    r.isNeutral !== false ||
    typeof r.recommend !== "boolean" ||
    !v ||
    v.identity !== "confirmed" ||
    v.medium !== "movie" ||
    v.scope !== "whole" ||
    v.season !== null ||
    v.episode !== null ||
    v.verdict !== (r.recommend ? "recommend" : "skip") ||
    v.scopeEvidenceSupported !== true ||
    v.verdictSupported !== true ||
    v.firsthandVerdictSupported !== true ||
    v.channelVerdictSupported !== true ||
    (r.snippet != null && v.quoteSupported !== true)
  )
    return null;
  const c: ApprovalCandidate = {
    id: row.id,
    videoId: row.videoId,
    expectedKey: recoveryKey(row),
    oldId: row.targetId!,
    targetId: t.id,
    targetTitle: t.title,
    releaseDate: t.releaseDate,
    engine: report.engine!,
    recommend: r.recommend,
    evidence: r.verdictEvidence ?? "",
    snippet: r.snippet ?? null,
  };
  return validCandidate(c) ? c : null;
}
export function approvalSignature(c: ApprovalCandidate) {
  return JSON.stringify([
    c.expectedKey,
    c.videoId,
    c.oldId,
    c.targetId,
    c.targetTitle,
    c.releaseDate,
    c.engine,
    c.recommend,
    c.evidence,
    c.snippet,
  ]);
}
export function validDraft(
  c: ApprovalCandidate,
  d: ApprovalDraft | undefined,
): d is ApprovalDraft {
  return (
    !!d &&
    d.signature === approvalSignature(c) &&
    ["approve", "withhold"].includes(d.decision) &&
    bounded(d.note, 15, 500) &&
    typeof d.titleConfirmed === "boolean" &&
    typeof d.verdictConfirmed === "boolean" &&
    typeof d.includeQuote === "boolean" &&
    typeof d.checkedAt === "string" &&
    Number.isFinite(Date.parse(d.checkedAt)) &&
    (d.decision === "withhold"
      ? !d.includeQuote
      : d.titleConfirmed &&
        d.verdictConfirmed &&
        (!d.includeQuote || !!c.snippet))
  );
}
export const CAPTION_CACHE_BLOCKER =
  "Private caption cache missing or expired; source evidence must be refreshed before a restore.";
export function sourceBlockers(
  c: ApprovalCandidate,
  source: Source,
  transcript: string | null,
  includeQuote: boolean,
) {
  const errors: string[] = [];
  if (
    source.videoId !== c.videoId ||
    !titleMention(source.title, c.targetTitle) ||
    televisionCue(source.title) ||
    multipleReviewCue(source.title) ||
    candidateMultiReview(source)
  )
    errors.push("Video title does not confirm a single matching film.");
  const normalizedTitle = normalizeTitle(c.targetTitle);
  const normalizedVideo = " " + normalizeTitle(source.title) + " ";
  const matchAt = normalizedVideo.indexOf(" " + normalizedTitle + " ");
  // "Film II" is not confirmation of "Film", even though the base
  // title occurs literally in the metadata.
  if (
    matchAt >= 0 &&
    /^(?:(?:part|chapter|volume|vol)\s+\w+|(?:[2-9]|[1-9]\d|ii|iii|iv|vi|vii|viii|ix)\b)/i.test(
      normalizedVideo.slice(matchAt + normalizedTitle.length + 1).trim(),
    )
  )
    errors.push(
      "Video title names a possible sequel rather than this version.",
    );
  const delta = Date.parse(source.publishedAt) - Date.parse(c.releaseDate);
  if (
    !Number.isFinite(delta) ||
    delta < -14 * 86400000 ||
    (delta > 366 * 86400000 &&
      !explicitlyYear(source.title, Number(c.releaseDate.slice(0, 4))))
  )
    errors.push("Release year needs additional confirmation.");
  const explicitYears = [...source.title.matchAll(/\((\d{4})\)/g)].map(
    (m) => m[1],
  );
  if (
    explicitYears.length &&
    !explicitYears.includes(c.releaseDate.slice(0, 4))
  )
    errors.push("Video explicitly names a different release year.");
  if (!transcript) errors.push(CAPTION_CACHE_BLOCKER);
  else {
    if (movieViewingUnconfirmed(transcript))
      errors.push(
        "The captions may explicitly establish that the film was not watched. Recheck the original source.",
      );
    if (!containsExactWords(transcript, c.evidence))
      errors.push(
        "Verdict evidence is not present verbatim in the cached captions.",
      );
    if (includeQuote && !checkedQuote(c.snippet, transcript))
      errors.push(
        "The approved quote does not pass the literal caption check.",
      );
  }
  return errors;
}
