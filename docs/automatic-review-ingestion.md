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

## Local Mac scheduler (2027-01-01)

Owner confirmed the site is currently localhost-only. A cloud scheduler cannot reach it; no deployment or GitHub schedule has been enabled. For an optional local beta, from the project directory on macOS (Node 24, dependencies installed, existing .env.local credentials present):

- Check only (no provider calls): `node --env-file=.env.local scripts/local-ingestion.mjs --preflight`
- **Opt in to recurring imports:** `node scripts/install-local-ingestion.mjs install`. This checks the existing credential configuration and installs a user LaunchAgent at 00:17, 06:17, 12:17 and 18:17 local time. No immediate run. It works while the Mac is on and the user is logged in; macOS may coalesce sleeping schedules. The six-hour UTC database ledger still caps spending. Use only one scheduler.
- See installation: `node scripts/install-local-ingestion.mjs status`. Read run history in Review desk → Automatic review imports; the normal dev endpoint may remain disabled while the private scheduled worker is configured. Local result logs are under `~/Library/Logs/ReelMisfits`.
- Stop: `node scripts/install-local-ingestion.mjs uninstall`. Existing database records are not deleted. A job already in flight may have made provider calls.
- Optional explicit bounded manual run: `node --env-file=.env.local scripts/local-ingestion.mjs --run`. It may call the configured paid providers and consumes the current window.

The worker makes a temporary copy of application files (not .env files, Git metadata or unrelated workspace files), uses the existing node_modules and private caption cache, and binds Next.js only to a randomly chosen local loopback port. A fresh machine token is held only in process environment. The worker shuts down and removes its temporary project after both stages or on failure. No permanent changes to the normal .env.local are required. No cloud scheduler or Mac LaunchAgent was installed remotely. macOS-specific installation has not been run on a Mac; the worker lifecycle was exercised on Linux using a fake database and provider configuration. Once the actual site is deployed, remove this local schedule before activating a hosted scheduler.

The live claim RPC now serializes both stages, rejects direct verification until intake completed in the same UTC window, and returns previous terminal status for consumed slots. A stopped/failed/unknown slot cannot unlock verify via replay; completed replay may safely proceed. Rolled-back live SQL tests confirmed direct verify rejection, overlap prevention, completed/failed/stopped replay behavior and no public claim permission. Live ledger still has no real runs; this is not a live paid ingestion test.

## Scaling the channel roster (2027-01-02)

The owner's local schedule is now confirmed by live run history. The last three
completed intake windows used all six attempts. Unvisited counts from that
version described a bounded scan, not an exact backlog of valid reviews.

Install `supabase/add-channel-discovery-queue.sql` before updating the worker.
This additive migration has been applied to the connected database. Existing
review records and scores are unchanged.

- The scheduled worker checks up to 24 review channels per window, oldest
  attempted scan first and never-scanned channels first. It reads at most two
  pages per selected channel and looks back seven days.
- New candidates and scan checkpoints are saved atomically before paid
  classification. Unattempted videos remain eligible for 30 days from upload;
  due retries have independent eligibility. Older ledger entries are retained
  for inspection. Partial or failed scans do not overwrite the last successful
  checkpoint.
- Each worker pass samples up to 180 eligible candidates; creator ordering
  favours those with least recent intake activity. Existing round-robin pools
  reserve slots for unmarked titles and due retries. Candidates are not reviews,
  and no score is inferred from a title.
- AI limits remain six intake and three verification attempts per window.
  This may still be a bottleneck with a larger roster. Review throughput and
  queue age before increasing those limits or enrolling much larger batches.
- The Critic channels admin accepts a YouTube channel URL, @handle, legacy
  /user/ address or canonical channel ID. It confirms the uploads playlist
  and never overwrites an existing channel, even on duplicate requests.
  Channel deletion is no longer available at the old administrative endpoint.
  The roster shows last scan and unattempted candidate count.
- Film-only scheduled scoring remains in force: TV has separate scope and
  verification requirements. Manual TV intake is unaffected. Expanding
  scheduled TV verification requires a separately tested automation change.
- Apply future worker updates with the usual branch pull. The Mac scheduler
  reads the current project on each run; no new LaunchAgent is necessary.

Database integration test: `supabase/test-channel-discovery-queue.sql` uses
rollback-only fixtures. Run the existing production regression suite and
`npm run typecheck` before changing the schedule.

### Bulk channel onboarding

In Admin → Critic channels, paste up to 100 channel addresses (one per line;
comma-separated addresses also work). The same form handles single channels.
One click processes the list sequentially using the existing authenticated
channel-add endpoint; there are no new database permissions or AI calls.
Invalid addresses and repeated identifiers are skipped locally. Different
addresses for the same channel are deduplicated by the server's canonical
YouTube channel ID; existing channel settings are never overwritten.

Results show each added, already-present, invalid or rejected row. The importer
pauses on a provider failure, authentication problem, rate limit or uncertain
network response; resume retries only unresolved rows. Stop finishes the
current request before pausing. Switching admin sections preserves the
batch; closing or refreshing the page resets the displayed batch, but re-pasting
the list is safe. Scheduled discovery picks up newly enrolled channels without
changing the automated review-processing budget.

The optional starter list contains eight researched reviewer channels not
present in the roster when checked on 2027-01-02. It only appends addresses to
the form; it never enrolls them automatically. Individual videos still undergo
normal review, creator and title verification.


### Film-first intake ordering (2027-01-02)

The live roster was expanded from 42 to 83 review channels after verifying all
41 new canonical identities through the YouTube API. No review or verdict was
created in that enrollment. The last 48 hours of intake jobs included 21
attempts: nine metadata non-reviews, six TV scope issues, four queued, and two
other held cases. The persistent discovery table was still empty, indicating
that the running Mac worker had not yet picked up the discovery-queue update.

Within the same six-attempt automatic intake budget, prioritise explicit film
reviews, with reserved opportunities for due retries, generic review titles
and unmarked opinions. Numeric episode/season titles, series reviews,
rankings, trailer commentary and box-office updates move to a lower-priority
pool. They are not deleted or permanently excluded. Manual/TV intake and
all source, catalogue, transcript and verdict checks remain unchanged.
The private run summary records the five selection counts so the operator
can compare actual queue yield without recording titles or captions.

The new ordering takes effect after the local worker receives the code update.
Do not infer improved publication accuracy or volume from title-based
scheduling tests. Check subsequent run summaries before raising API budgets.


### Scheduled caption-provider fallback and diagnostics

Only the automated verification path uses an earlier native-caption fallback.
With a configured Supadata key, it attempts RapidAPI once (20-second timeout)
then at most one native-caption fallback (25-second timeout) for an eligible
failure. It does not fall back on primary auth/quota errors, invalid requests
or overlong captions. Without that key, the existing bounded primary retry
remains. Manual recovery keeps the previous 20/35-second primary retry and
optional fallback. All transcript format, language, length and speaker
evidence checks remain unchanged. This reduces worst-case waiting on repeated
primary failures; it does not guarantee that a native caption exists.

The private automation ledger now stores bounded numeric caption counts
(primary requests, primary successes/timeouts, fallback requests/successes,
failed sources) plus a boolean indicating fallback configuration. The admin
run history displays these without credentials, review titles, transcripts or
provider response bodies. No new API calls are made for these metrics.

Live read-only probe (2027-01-02): the two Dune: Part Two sources with stored
caption timeouts returned native WebVTT on recheck (one after two primary
requests); a third Dune source previously held for identity evidence also
returned WebVTT after two requests. All three still failed the existing
publication safeguards: one missing overall verdict evidence and two
unverified identity excerpts. The remote GitHub probe reported no configured
fallback key; this says nothing about the Mac's local configuration. No
review was published or reopened, and this small operational probe is not
an independent benchmark. Earlier captured diagnostics for Jumanji and
Mr. Irrelevant also did not establish a safe publishable result. A separate
grounded-evidence extraction test is appropriate before changing scoring.
