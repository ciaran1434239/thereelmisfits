# Exact-evidence recovery experiment — 2 January 2027

Status: read-only diagnostic; **not enabled in intake, backfill, or publication**.

## Method
The existing guarded engine extracts once, using its current model. Only an
unverified identity excerpt or missing literal verdict excerpt is eligible for
a bounded correction. Movie identity recovery copies the exact video title only
if the full extracted movie title is literally present and scope checks pass.
The verdict-only request cannot change the target, medium, scope, rating,
recommendation or quote, and cannot turn an unclear recommendation into a vote.
Repaired evidence must be literal; the entire guarded evaluator and independent
verifier must still pass. No database write path exists in the diagnostic.

## Live probe
GitHub Actions branch `remote-evidence-probe-20270102`, run 53330592588,
tested the same three Dune: Part Two sources from the earlier caption probe.
It had no Supabase credentials, and no fallback caption provider configured.

- Austin Burke: caption provider returned 404 despite the previous probe
  retrieving a usable transcript. No evaluation.
- Cody Leach: transcript retrieved; baseline held for identity evidence.
  Literal identity evidence repair passed that check, but the independent
  verifier was unavailable. No verified recovery.
- Dan Murrell: not reached; the probe stops on an evaluator error.

No review or score changed. These are diagnostic cases, not an independent
accuracy benchmark. In particular, the result does not establish that the repair
is correct across the catalogue or equally effective for positive/negative
reviews. Do not automatically publish based on it.

## Next gate
Stabilise caption and verifier access and distinguish operational failures
from editorial holds; compare the experiment on independently judged examples
including negative, positive, neutral, wrong-title, multi-review and TV cases.
Use the existing 50-case benchmark standard before any production promotion.
