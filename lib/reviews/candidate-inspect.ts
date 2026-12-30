// Experimental, inspection-only evaluator. Never used to publish or write data.
import { evaluateCandidate } from "./candidate.ts";
import { focusedCommentary } from "./candidate-pilot.ts";
import { resolveV6Target } from "./candidate-v6.ts";
import { extractCandidateReview, verifyCandidateReview } from "./model.ts";
import type { Evaluation, StoredReview } from "./evaluate.ts";
import {
  containsExactWords,
  televisionCue,
  episodeCue,
  identityIssue,
  titleMention,
  type Extraction,
  type Identity,
  type Source,
  type Target,
  type Verification,
} from "./policy.ts";

export const INSPECT_ENGINE = "review-engine-v6.2-inspection";
export const INSPECT_MODEL = "gpt-6-luna";

export type InspectionAttempt = {
  status: Identity["status"] | "unavailable";
  title: string | null;
  medium: Identity["medium"];
  scope: Identity["scope"] | null;
  season: number | null;
  year: number | null;
  identityEvidenceMatched: boolean;
  metadataEvidenceRecovered: boolean;
  proposedRecommend: boolean | null;
  verdictEvidenceMatched: boolean;
  verdictEvidence: string | null;
  identityIssue: string | null;
  catalogue: "not_checked" | "unconfirmed" | "resolved";
  resolvedTarget: Pick<Target, "id" | "title" | "medium" | "season"> | null;
  verifier: Verification | null;
};
export type InspectedEvaluation = Evaluation & {
  inspection: InspectionAttempt[];
};

// The title itself can supply *literal identity evidence*, not a verdict.
// Fix a copying failure only when the model's exact title is explicitly in a
// review-labelled title. All medium, edition and season gates still run,
// as does independent verification of the full transcript.
export function recoverIdentityEvidence(
  e: Extraction,
  source: Source,
  transcript: string,
): Extraction {
  const identity = e.identity;
  if (
    identityIssue(identity, source, transcript, true) !==
      "unverified_identity_evidence" ||
    !identity.title ||
    (identity.medium === "movie" && televisionCue(identity.evidence ?? "")) ||
    (identity.medium === "tv" && episodeCue(identity.evidence ?? "")) ||
    !/\breview\b/i.test(source.title) ||
    source.title.length > 240 ||
    !titleMention(source.title, identity.title, true)
  )
    return e;
  const repaired = { ...identity, evidence: source.title };
  // Never repair a copying error by suppressing a more material scope/version conflict.
  if (identityIssue(repaired, source, transcript, true)) return e;
  return { ...e, identity: repaired };
}

const defaults = {
  extract: extractCandidateReview,
  resolve: resolveV6Target,
  verify: verifyCandidateReview,
};
type Ops = typeof defaults;
export async function inspectCandidate(
  source: Source,
  transcript: string,
  stored: StoredReview,
  keys: { ai: string; tmdb: string },
  model = INSPECT_MODEL,
  ops: Ops = defaults,
): Promise<InspectedEvaluation> {
  const inspection: InspectionAttempt[] = [];
  if (focusedCommentary(source.title))
    return {
      kind: "held",
      reason: "focused_plot_commentary",
      target: null,
      inspection,
    };
  const evaluation = await evaluateCandidate(
    source,
    transcript,
    stored,
    keys,
    model,
    {
      extract: async (s, t, k, m, reason) => {
        const raw = await ops.extract(s, t, k, m, reason, true);
        if (!raw) {
          inspection.push({
            status: "unavailable",
            title: null,
            medium: null,
            scope: null,
            season: null,
            year: null,
            identityEvidenceMatched: false,
            metadataEvidenceRecovered: false,
            proposedRecommend: null,
            verdictEvidenceMatched: false,
            verdictEvidence: null,
            identityIssue: null,
            catalogue: "not_checked",
            resolvedTarget: null,
            verifier: null,
          });
          return null;
        }
        const e = recoverIdentityEvidence(raw, s, t);
        const i = e.identity;
        const matched =
          !!e.verdictEvidence &&
          e.verdictEvidence.length <= 240 &&
          containsExactWords(t, e.verdictEvidence);
        inspection.push({
          status: i.status,
          title: i.title?.slice(0, 240) ?? null,
          medium: i.medium,
          scope: i.scope,
          season: i.season,
          year: i.year,
          identityEvidenceMatched: [s.title, s.description, t].some((text) =>
            containsExactWords(text, i.evidence),
          ),
          metadataEvidenceRecovered: e !== raw,
          proposedRecommend: e.recommend,
          verdictEvidenceMatched: matched,
          verdictEvidence: matched ? e.verdictEvidence : null,
          identityIssue: identityIssue(i, s, t, true),
          catalogue: "not_checked",
          resolvedTarget: null,
          verifier: null,
        });
        return e;
      },
      resolve: async (i, s, k, t) => {
        const target = await ops.resolve(i, s, k, t, stored);
        const attempt = inspection.at(-1);
        if (attempt) {
          attempt.catalogue = target ? "resolved" : "unconfirmed";
          attempt.resolvedTarget = target
            ? {
                id: target.id,
                title: target.title,
                medium: target.medium,
                season: target.season,
              }
            : null;
        }
        return target;
      },
      verify: async (s, t, target, p, k, m) => {
        const v = await ops.verify(s, t, target, p, k, m, true);
        const attempt = inspection.at(-1);
        if (attempt) attempt.verifier = v;
        return v;
      },
    },
    true,
  );
  return { ...evaluation, inspection };
}

// Existing audit only; no candidate inference on public deployments,
// no batch, no general verification mode, and no mutations.
export function allowLocalInspection(
  audit: boolean,
  id: string | null,
  hostname: string,
  nodeEnv: string | undefined,
) {
  return (
    audit &&
    !!id &&
    nodeEnv === "development" &&
    ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname)
  );
}
