# Catalogue provider reliability — 2 January 2027

The film/TV resolver formerly returned a single null value for both genuine
ambiguity and catalogue infrastructure failures. An intake caller could mark a
temporarily unavailable search as an editorial hold, and the verifier could
move a pending review to needs_review for an operational fault.

## Changes

- Detailed matching returns matched, unconfirmed, or an operational error.
  HTTP access, quota, request rejection, provider failures, timeouts, network
  errors and malformed responses have safe machine-readable reasons.
- Both film and TV searches must complete. Every required results page must
  be retrieved; invalid pagination, inconsistent totals, empty internal pages,
  duplicate results across pages and malformed hit records fail closed.
  Deliberately bounded overly broad searches and genuine ambiguous/no-match
  results stay unconfirmed, not retried indefinitely.
- In season/episode lookups, a competing show's transient detail failure can
  no longer silently remove that show from contention. A confirmed HTTP 404
  is treated as a missing season/episode; unknown release dates are not proof
  of release. The existing exact target, scope and release checks still apply.
- Intake and new pending-review verification use the existing persistent
  retry budget for operational faults, not an editorial hold. Provider-wide
  faults stop the batch; an invalid response is retried without necessarily
  stopping unrelated sources. No additional immediate provider retries.
- Manual add-review preview reports the distinction; it does not publish
  anything. The Review desk displays plain-language reasons.
- Existing nullable resolver API remains available to audits and experimental
  candidates, with more defensive handling of incomplete searches.

## Verification and limits

Deterministic fixtures simulate both media queries, page and season failures,
genuine ambiguity, a unique match, and the production evaluator's distinction
between retryable fault and true hold. The existing pagination fixture now
contains nonmatching hits on intermediate pages, rather than impossible
empty internal pages. No model prompt, scoring, review publication policy,
database schema, existing review or queue record changed.

Read-only live database check: two intake records are currently held under
the old ambiguous_catalogue_match reason; no needs_review records have either
of the two legacy catalogue-match reason codes in quality_audit. These two
sources may be genuine ambiguity and are not automatically requeued or
published. No live paid provider test was performed in this stage. The new
behavior starts when the updated code runs on the user's Mac. The game/IGDB
resolver is not covered by this TMDB-specific change.
