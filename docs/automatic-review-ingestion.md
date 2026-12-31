# Bounded automatic review ingestion (private beta)

## Current status

Implemented, not enabled by default. This is a website automation runner, not a persistent ChatGPT task. The development branch is `misfits-critics-edition`; GitHub's default branch is `main`. No production deployment URL or configured scheduler credential has been verified. No live paid ingestion has started.

## What runs

- One intake and one verify stage per six-hour UTC window. The private ledger claims a window before calling providers, rejects an overlapping or already-used stage, and never resets an interrupted window to spend again. Manual existing admin tools retain their own protections and are not subject to this automation ledger.
- Intake scans up to two upload pages per review channel in a seven-day lookback, plus due intake retries. It attempts no more than six sources per window (at most 24 intake attempts per UTC day). These are attempts, not an exact count of HTTP requests or API cost. Non-film identity results are held for deliberate review, not published.
- Verification selects at most three due, previously queued, still-unscored whole films per window (at most 12 verification attempts per UTC day). The exact creator/video/review must match the queued intake record. Old legacy rows, TV, games, future backoffs, terminal jobs and exhausted retries are excluded before applying the limit. The current guarded model and atomic pending publication function still own verdict and quote verification.
- Results are persisted as summary counts only; no captions, source excerpts, tokens or provider error response bodies enter the run ledger. An incomplete or budget-limited discovery pass is visible and the lookback is bounded; it is not guaranteed to capture every upload after a prolonged outage.
- If a provider block, overall discovery failure, time budget, request failure or unknown outcome occurs, the client stops rather than retrying or launching a second stage blindly. A used slot may be skipped on later invocation; overlapping runs are not treated as success. The private source job retry budget remains in force.

Admin → Review desk → Automatic review imports shows server configuration status and recent history. Endpoint enabled is not proof that a scheduler is installed; live activity is shown only when a run is recorded.

## Secure activation (when the deployment is ready)

1. Deploy the tested branch (or merge through the normal release process). Leave `REEL_INGESTION_ENABLED=false` initially. The additive `supabase/add-ingestion-runner.sql` migration is already applied to the live database.
2. Generate a dedicated random 32+ character token, e.g. `openssl rand -hex 32`. Put it in the server's environment as `REEL_INGESTION_TOKEN` and in the scheduler secret with the same name. Never use a Supabase key, expose it as NEXT_PUBLIC, put it in a URL, or commit it. The scheduler needs **only** the machine token, not OpenAI, YouTube or database keys; those stay in the application server environment.
3. Set `REEL_INGESTION_ENABLED=true` on the application server and verify the endpoint using the dedicated local/server runner. `REEL_INGESTION_ORIGIN` is the exact HTTPS origin, or HTTP localhost for local development. The runner is `node --env-file=.env.local scripts/run-ingestion.mjs` for local use with the dev server running. The CLI makes two sequential stage requests, never follows redirects and doesn't print secrets or raw response payloads.
4. For GitHub scheduling, set repository variable `REEL_INGESTION_ORIGIN`, repository variable `REEL_INGESTION_ENABLED=true`, and the repository secret `REEL_INGESTION_TOKEN`. The included workflow has explicit opt-in and concurrency protection. It is scheduled at minute 17 every six hours UTC and must be present on the default branch for scheduled runs. Do not merge unrelated development changes or enable the workflow until the deployment and application credentials are verified. If you use another scheduler, invoke the same CLI instead; do not activate both.
5. Check Review desk history after the first actual run. If it stops, diagnose the reported reason; don't repeatedly bypass the budget. To pause, disable the server switch (and scheduler variable). Already in-flight stages may finish; new requests are denied.

## Verification so far

Live database: migration installed; anonymous and authenticated users cannot read or write the ledger or execute claim/due RPCs; service role has the necessary privileges. Rollback-only integration fixtures verified first claim, concurrent claim rejection, replay rejection, independent stages, invalid stage rejection, future/due/exhausted verification selection, and full rollback. The live ledger had zero rows and no films were due at the time of the check. The query also excluded 15 unscored legacy films and one legacy TV row from automatic verification. No existing score or review was changed.

Local HTTP integration with a mock database/provider configuration checked the real API route: wrong token, arbitrary body fields, query override and browser origin rejected; intake and verify completed with no candidates; repeat intake skipped; protected admin status returned recorded results. No paid provider requests were made. This is not a deployed-site or live ingestion test.

Regression: 191 production tests passed, zero failures; TypeScript check passed. The separate experimental coverage-pilot test has two pre-existing failures and was not included in the production suite.
