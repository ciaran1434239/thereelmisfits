# TV review scopes and mixed verdicts

The additive migration `supabase/add-review-scope.sql` adds `episode_number` and `is_neutral`. It changes no review identity, existing quote, score, recommendation or quality status. The single-video uniqueness constraint remains intact.

- Movie: movie_id set, season_number and episode_number null.
- Series: show_id set, both numbers null. A verified whole-series judgment is required.
- Season: show_id and season_number set, episode_number null.
- Episode: show_id and positive season_number and episode_number set.
- Multiple episodes/productions, ambiguous editions, commentary and unclear identity are withheld, not disguised as series or season reviews.
- Neutral: quality_status verified, is_neutral true, recommend null. It is not a pending verdict or an inferred lack of opinion. It never counts as a negative or contributes to the denominator. The 5 independent binary critic minimum applies per scope.
- Valid binary verdict with no trustworthy quote: display channel and source link without a quote.
- Legacy TV material stays in storage pending evidence verification. Do not bulk promote it.

Public TV browsing is at /tv; /show/:id/season/:season/episode/:episode provides the exact scope. The Review Desk has local-development-only scope/neutral confirmation with required evidence and TMDB existence checks. Manual confirmation is an explicit human judgment, not model validation. It preserves the former quote and verdict in the audit history and does not display a potentially mismatched quotation.

Existing automated publishing has deliberately not been expanded to episode/mixed extraction. The existing candidate inspection and review queue remain read-only/held for these cases. No bulk rerun or automatic reassignment of historic rows has been performed. Next: evaluate and implement a dedicated independent scope/neutral extractor with exact episode evidence, correct speaker, explicit neutral conclusion, and independent verification; do not make a blanket fallback for caption failures or ambiguous ratings.

Security: existing reviews and shows tables currently have RLS disabled; the current app uses a public client for many administrative operations. The new manual scope endpoint is local-dev only and checks the request origin. Do not expose a development server publicly. Before production launch, migrate administrative writes to authenticated server-only credentials and restrictive RLS, and keep audit fields out of public reads.
