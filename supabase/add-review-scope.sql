-- Additive only. Existing review identities and scores are untouched.
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS episode_number integer
    CHECK (episode_number IS NULL OR
      (show_id IS NOT NULL AND movie_id IS NULL AND game_id IS NULL
       AND season_number IS NOT NULL AND season_number >= 1 AND episode_number >= 1)),
  ADD COLUMN IF NOT EXISTS is_neutral boolean NOT NULL DEFAULT false
    CHECK (NOT is_neutral OR recommend IS NULL);
COMMENT ON COLUMN public.reviews.episode_number IS
  'Exact episode reviewed, only after confirmation; null means series or full season, not an unknown episode.';
COMMENT ON COLUMN public.reviews.is_neutral IS
  'Explicit confirmed mixed/neutral verdict; recommend remains null. Pending or ambiguous verdicts are not neutral.';
