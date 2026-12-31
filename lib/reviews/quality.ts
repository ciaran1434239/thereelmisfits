import { createHash } from "node:crypto";
import { DEFAULT_MODEL, ENGINE_VERSION, type Target } from "./policy.ts";

export type QualityStatus = "pending" | "verified" | "needs_review" | "legacy";
export function qualityFields(
  status: QualityStatus,
  reason: string | null,
  target?: Target,
  source?: string,
  verdictEvidence?: string | null,
  engine = ENGINE_VERSION,
) {
  return {
    quality_status: status,
    quality_audit: {
      engine,
      model: DEFAULT_MODEL,
      checkedAt: new Date().toISOString(),
      reason,
      target: target
        ? {
            id: target.id,
            medium: target.medium,
            year: target.releaseDate.slice(0, 4),
            season: target.season,
          }
        : null,
      transcriptHash: source
        ? createHash("sha256").update(source).digest("hex")
        : null,
      verdictEvidence: verdictEvidence ?? null,
    },
  };
}
