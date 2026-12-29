// A small number of Misfits reviews is not evidence that a film is obscure.
// Audience reach is a proxy, not a claim about actual worldwide viewership.
export type GemSignals = {
  id?: number;
  release_date?: string;
  vote_count?: number;
  popularity?: number;
  budget?: number;
  revenue?: number;
  belongs_to_collection?: { id: number } | null;
};

export const GEM_RULES = {
  minAgeDays: 120,
  minAudienceVotes: 20,
  maxAudienceVotes: 500,
  maxPopularity: 15,
  maxBudget: 30_000_000,
  maxRevenue: 50_000_000,
} as const;

export function isHiddenGem(signals: GemSignals | null, id: number, now: number): boolean {
  if (!signals || signals.id !== id || !signals.release_date) return false;
  const ageDays = (now - Date.parse(signals.release_date)) / 86400000;
  if (!Number.isFinite(ageDays) || ageDays < GEM_RULES.minAgeDays) return false;
  const { vote_count, popularity, budget, revenue, belongs_to_collection } = signals;
  // Don't fill the shelf from partial/missing metadata.
  if (!Number.isInteger(vote_count) || vote_count! < GEM_RULES.minAudienceVotes ||
    vote_count! > GEM_RULES.maxAudienceVotes || !Number.isFinite(popularity) ||
    popularity! < 0 || popularity! > GEM_RULES.maxPopularity ||
    belongs_to_collection !== null) return false;
  // TMDB reports zero when financial figures aren't available. Known large
  // budgets/gross disqualify even if audience votes are low.
  if (!Number.isFinite(budget) || budget! < 0 || budget! > GEM_RULES.maxBudget ||
    !Number.isFinite(revenue) || revenue! < 0 || revenue! > GEM_RULES.maxRevenue) return false;
  return true;
}
