-- Additive migration. Existing rows and scores are preserved; their initial
-- status is legacy (not verified by the new engine).
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS quality_status text NOT NULL DEFAULT 'legacy'
    CHECK (quality_status IN ('legacy','pending','verified','needs_review')),
  ADD COLUMN IF NOT EXISTS quality_audit jsonb;

COMMENT ON COLUMN public.reviews.quality_status IS
  'legacy = previously imported; pending = awaiting source evidence; verified = verified or manually confirmed; needs_review = withheld pending human resolution';
COMMENT ON COLUMN public.reviews.quality_audit IS
  'Review engine metadata and short source evidence only; never full transcripts, API credentials or raw model output.';
