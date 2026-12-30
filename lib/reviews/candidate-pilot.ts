// Read-only pilot wrapper. V6 benchmark results remain reproducible.
import { evaluateCandidateV6 } from "./candidate-v6.ts";
import type { Evaluation, StoredReview } from "./evaluate.ts";
import { normalizeTitle, type Source } from "./policy.ts";

export const PILOT_ENGINE = "review-engine-v6.1-pilot";

// A spoiler warning is not a disqualifier. Only explicitly analysis-focused
// titles without a review label are routed to manual review; never convert
// the presence of praise in a scene breakdown into an additional channel vote.
export function focusedCommentary(title: string): boolean {
  const t = normalizeTitle(title);
  if (/\breview\b/.test(t)) return false;
  const topic =
    /\b(?:ending|end credits?|post credits?|mid credits?|final scene)\b/.test(
      t,
    );
  const analysis =
    /\b(?:explained|breakdown|analysis|meaning|why|theory|everyone was wrong|what (?:really )?happened)\b/.test(
      t,
    );
  return topic && analysis;
}

export async function evaluatePilot(
  source: Source,
  transcript: string,
  stored: StoredReview,
  keys: { ai: string; tmdb: string },
  model = "gpt-6-luna",
  evaluate = evaluateCandidateV6,
): Promise<Evaluation> {
  if (focusedCommentary(source.title))
    return { kind: "held", reason: "focused_plot_commentary", target: null };
  return evaluate(source, transcript, stored, keys, model);
}
