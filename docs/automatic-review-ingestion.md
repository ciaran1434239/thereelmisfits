# Review intake and verification

Install `supabase/add-review-ingestion-jobs.sql` before using this version. The migration is additive, server-only, and does not change existing reviews or scores. It has already been applied to the connected Reel Misfits database.

## Review Desk

- **Find new reviews** discovers recent uploads, scans each configured review channel’s first playlist page before fetching deeper pages (at most three concurrent YouTube requests), and stages up to 24 attempted new sources per request. Due retries, explicitly review-labelled uploads and unmarked titles receive interleaved slots; title framing changes processing order only, not eligibility or scoring. Import coverage shows unique uploads and unvisited candidates in the bounded discovery window, including incomplete channel scans. Existing reviews, already handled sources and cooldowns are skipped. Unmatched, ambiguous, or non-review sources are recorded rather than discarded.
- **Compare next pending review** (local development only) runs the current guarded engine and experimental V7.4 on the same source. Export the comparison before verifying if you want to examine both proposals. The preview does not publish verdicts or change scores; it may use AI/caption credits.
- **Verify** evaluates unscored pending/legacy reviews. A review is verified only when its identity, scope, critic and transcript evidence are supported. The same critic cannot automatically add another vote for the same title/scope. Existing scored reviews are never overwritten by ordinary verification.
- **Ingestion inbox** lists intake and verify outcomes, with reasons and due dates; inspect a pending review or explicitly retry an eligible source. Retries may incur provider costs.

Retryable errors wait 6 hours after the first attempt, 24 hours after the second, and require attention after the third. Permanent format failures need attention immediately. Due intake jobs are recovered even when outside the current discovery window. Interrupted claims expire after 10 minutes. Provider quota/access failures stop the batch. No full captions or private audit evidence are exposed in this inbox.

The ordinary engine remains the same model with narrow deterministic V3.1 safety checks for scope, mixed ratings and specific observed rating conflicts. V7.4 remains experimental and read-only; compare its coverage and correctness with independently judged fresh sources before any promotion. No automatic schedule has been enabled: imports and verification run when triggered through the existing admin operations.
