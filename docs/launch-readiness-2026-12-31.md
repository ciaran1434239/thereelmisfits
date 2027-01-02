# Launch readiness checkpoint — 2026-12-31

## Evidence, not an estimated percentage

Read-only production database counts (not a browser/live deployment test):

- 963 movie IDs have at least one distinct creator with a binary verdict among legacy/verified records.
- 168 movie IDs have five or more distinct critics with binary verdicts (latest eligible binary vote per creator and movie).
- Of those 168, 7 have all negative votes and 33 all positive.
- Movie rows: 2,943 legacy (1,896 positive, 1,031 negative, 16 no binary verdict), 61 needs_review (36 previously positive, 25 previously negative), 4 pending, 0 verified.
- TV: 805 legacy rows, 0 verified. Existing TV records do not constitute a validated season-level catalogue.

The counts are catalogue evidence, not proof of quote or verdict accuracy. They are point-in-time counts and do not account for any additional homepage editorial selection or release availability filters.

## Launch gate

1. **Review integrity:** independently assess 50 fresh, usable sources without relying on stored scores; include strong positive, negative, mixed, wrong-target, multi-title and episode/season sources. Compare exact target and scope, verdict, source-supported quote, false publication and unnecessary holds. Report coverage by polarity rather than only aggregate agreement. Do not select based on engine results. A small diagnostic sample used to tune rules cannot serve as final holdout.
2. **Legacy audit:** prioritise films visible on the homepage and charts, followed by those with five or more distinct critics, and known title/quote mismatches. Keep a reversible audit trail. Do not mass-publish, discard negative reviews, or silently change the minimum score threshold.
3. **Recurring ingestion:** verify an end-to-end import of new real reviews, source evidence checks, bounded cost, and safe handling of unavailable captions. Do not rely on manual steps for routine imports.
4. **TV:** require exact scope, verified verdicts and separate counts, and do not roll episode opinions up into a series score. Keep out of the public launch until the data is sufficient.
5. **Website:** verify responsive navigation, search, movie/critic/cast routes, score consistency, chart and release freshness, empty states, links, accessibility, and attribution on the deployed preview. Security and permissions must be checked against the actual deployment configuration.

## Release recommendation

A films-only private beta is the natural next milestone, once the integrity and end-to-end ingestion checks pass for the promoted titles. The catalogue already has meaningful breadth; the production data has not yet been comprehensively verified. Do not equate TypeScript or regression-test success with content accuracy.

## Diagnostic comparison 03

The source-only capture selected critical-sounding titles before reading any stored scores or model outputs, plus a partial-season control. Three of four captions were usable; one (Doctor Strange in the Multiverse of Madness) exceeded the 100,000-character limit and was excluded, not counted as a model failure. Preliminary judgments were locked before comparison. All three source hashes matched. The comparison used commit eb62645.

| Source | Preliminary source judgment | Guarded | Patched scoped candidate |
| --- | --- | --- | --- |
| Avengers: Doomsday | Negative movie verdict | Held: firsthand not confirmed | Verified negative (no public quote) |
| Tower of God | Ambiguous directional verdict and exact TV scope | Held: invalid scope | Held: unknown scope |
| Wednesday season 2 part 1 | Partial season, no final rating | Held: episode/multiple/unknown scope | Held: multiple scope |

Runs: [capture](https://github.com/ciaran1434239/thereelmisfits/actions/runs/52996728590), [comparison](https://github.com/ciaran1434239/thereelmisfits/actions/runs/52997122774). This is an enriched diagnostic sample, not the 50-case human benchmark. Neither positive nor negative examples are sufficient to establish absence of bias. No production model switch, API key disclosure, or database write.

The candidate preview now distinguishes no proposed quote, nonliteral quote, independent verifier rejection, and publication-quality guard rejection, without showing rejected raw text. This adds observability, not relaxed publication rules or new API calls. The reason why prior model evaluations yielded no quote cannot be reconstructed from their reduced reports; record the reason in the next lab output.

## Private beta audit — priority batch 01

Live read-only aggregation found the lead Dune: Part Three (12/20 recommend, 60%) and next most reviewed Avengers: Doomsday (7/20, 35%, 19 recent). No active editorial pin. Selected the strongest opposing public takes using the existing excerpt scoring on both films. This is a risk-directed operational audit, not an unbiased benchmark.

| Film / critic | Prior vote | Candidate result | Stored quote |
| --- | --- | --- | --- |
| Dune / Luke Hearfield | Recommend | Verified recommend | Literal word match |
| Dune / The Critical Drinker | Skip | Held: neutral evidence not explicit | Literal word match, but overall verdict is conditional/mixed |
| Avengers / Sean Chandler | Recommend | Verified recommend | Literal word match |
| Avengers / Nerdrotic | Skip | Verified skip | Literal word match |

All four source captions were retrieved and evaluated; the three candidate verified verdicts included verified snippets. The fourth explicitly stated an overall indifferent conclusion and qualified advice for different audiences. Both extraction and verification said neutral, but the deterministic neutral rule did not recognise explicit overall “meh.” Added narrow recognition of overall conclusion/verdict/rating phrasing, with tests rejecting incidental comments and directional advice. Rechecked the actual captured evidence against the new guard (literal match and explicit neutral). This is a targeted fix, not a second live model run; do not silently change the historical vote or Dune score.

[Read-only workflow run](https://github.com/ciaran1434239/thereelmisfits/actions/runs/53001758122). Private captions and raw results remain encrypted/outside the repository. No database rows were changed.

The admin Review desk → Audit older reviews now includes a read-only priority list. It uses the actual homepage hero and chart selection, selects latest eligible votes per critic/movie, skips verified/manual/withheld/invalid video sources, prioritises both directions, and caps the plan at 24 sources. Opening a review does not run the AI. This is a planning view, not a durable audit completion ledger. Candidate results remain in the private lab report until an explicit reviewed publication path is used.

## Live pending review verification — batch 01

Four real queued pending films were probed using the production guarded engine and the existing caption providers in a read-only lab workflow ([run](https://github.com/ciaran1434239/thereelmisfits/actions/runs/53031712070)). No database credential was passed to the lab. Three captions were obtained; one was unavailable. The raw results were kept private. The production guard initially returned two positive verdicts; context inspection showed that one was conditional rather than a clear personal recommendation.

| Film / critic | Operational result |
| --- | --- |
| Pendulum / Movies and Munchies | Verified recommend (4/5 couches), literal quote and evidence checked. Published one new vote. Below five-review minimum. |
| Werwulf / Cody Leach | Held: audience-conditional verdict. The unconditional excerpt would misrepresent a qualified conclusion. |
| Jumanji: Open World / Adam Does Movies | Held: identity evidence not verified. The source sounds critical and contains a low rating; this must not be treated as a positive or automatic negative without the identity gate. |
| Mr. Irrelevant / deepfocuslens | Caption unavailable; scheduled normal bounded retry (six-hour first backoff). No model verdict. |

Added a narrowly scoped fan-only evidence guard, and the service-only atomic pending publication RPC. It rechecks the lease, exact stored snapshot, creator, target and competing scored vote. The migration was applied to the live database; anon and authenticated cannot execute it, service role can. The Pendulum row and verify job were successfully committed together through the RPC; replay was rejected (claim changed). Both holds and the retry were recorded on previously unscored rows. No previously scored row was changed. The live test exercised the source verifier and database RPC, not the deployed HTTP endpoint or public cache. The existing model remains enabled; this diagnostic is not an independent accuracy benchmark or evidence of unbiased coverage.

## Website launch hardening — directory and public navigation

The previous review directory performed one TMDB metadata fetch per movie and TV show before filtering and rendering. The new directory uses existing catalogue metadata (live schema inspected read-only), paginated database reads, canonical film totals, verified exact-scope TV scores and 36 titles per rendered page. Sorting and title/type filtering run across the complete locally retrieved catalogue before slicing. No per-title TMDB API requests are made. Unavailable catalogue sources are labelled rather than silently presenting a misleading empty result. Genre filtering is temporarily hidden because neither local title table stores reliable genre metadata; old genre URLs show an explanation. This is a deliberate launch tradeoff, not a finished genre catalogue.

The Movies navigation points to the directory, mobile/desktop menu dismissal has been improved, and regional availability anchors stay present when their feeds are empty. The footer no longer links to nonexistent submit/contact/privacy pages or generic social platform homepages. A real About / scoring methodology page and public 404/error recovery pages have been added. The movie detail route now surfaces a failed review query instead of presenting it as zero reviews. Search includes locally stored TV premiere years. Amber score tiles and badges use dark text for contrast.

Validation: 195 production regression tests passed (including four new directory tests); TypeScript passed. Fixture-backed HTTP requests confirmed directory sorting, 36-title pagination, title search, 60% score / pending states, About (200), not-found (404), and no TV fetch for movie-only browsing. The score catalogue was cached during the successful HTTP run. Chromium's installed launcher lacked the browser executable, so fresh desktop/mobile interactive validation could not run. No production database writes or paid API calls. Two known pre-existing experimental coverage-pilot failures remain outside the regression suite.

Outstanding before public launch: validate the actual deployed origin and mobile navigation, enable and verify scheduled ingestion, complete the independent benchmark and priority legacy audit, establish real contact/submission channels, and supply a privacy policy reflecting the actual operator, integrations and data practices. The old /movies discovery route and genre classification remain follow-up work. Do not treat this fixture check as a complete deployed-site audit.

## 2027-01-01 — real public film rankings and box office archive

Read-only live database check: zero editorial lists / list entries; 141 audience vote rows and 55 matchup rows (provenance not established; not evidence of genuine audience participation). The old seed-vote API had already been retired. The latest stored box office date was 2026-06-01 for both domestic and global, ten rows each. The old Ranked page additionally displayed three hard-coded editorial lists and a fabricated poll with 247 votes, and linked to missing endpoints.

Replaced Ranked with four real film charts: most reviewed (30 days, count), best reviewed (90 days, 70%+ and minimum five), Clash (all time, 40–60% and minimum five, homepage hero excluded), Thumbs down (90 days, below 40% and minimum five). Shared rank selection ensures the first five of the expanded popular/best lists match the homepage. Percentages always name their window; no TV season aggregation or audience votes enter the film charts. Removed public links to unpopulated editorial lists and unaudited standings; direct editorial index only queries published lists and no longer displays stored score snapshots or internal instructions. Both list detail URL forms enforce published status via the canonical route. The old /movies route redirects to the current movie directory, removing legacy score widgets. No homepage redesign.

The box office page preserves the stored report, explicitly labels reports older than 14 days as archive, rejects future/invalid reporting dates, labels the reporting date (not "updated"), and distinguishes domestic (US/Canada) from worldwide. Stored grosses are not independently verified; missing cumulative gross is not substituted with weekend gross. No title-only poster matches or unnecessary external metadata requests. This does not establish a fresh box office feed.

Audience voting and standings are paused in public pages and the legacy GET/POST vote endpoint returns 410 without accessing the database. Existing vote and matchup rows are preserved. **Additional security blocker:** a read-only privilege/policy inspection confirmed box_office has RLS disabled and public INSERT grants; verdict_votes has a public unrestricted INSERT policy and verdict_matchups has unrestricted public INSERT/UPDATE policies. Disabling the application endpoint does not prevent direct Data API writes. Charts/chart_entries have RLS enabled but no listed policies, so the public editorial publishing flow also needs a permissions review. Prior live database authorization was scoped to review security; no new permissions or data were changed here. Before beta, lock down box office / legacy matchup mutation to authorized server-side administration as appropriate and audit legacy vote provenance; review poll and published-list policies. Do not reopen community voting on the basis of existing vote counts.

Validation: 198 production unit/regression tests passed, TypeScript passed; fixture-backed HTTP checks passed for Ranked, archive notice / date / missing total, empty editorial state, paused standings/polls, legacy movie redirect and legacy GET/POST vote rejection (410). No audience vote/matchup queries made by those routes. The separate experimental coverage-pilot failures remain outside the production suite. No live review or other database writes; no paid AI calls. Interactive browser and deployed-site testing remain outstanding.

## 2027-01-01 — live catalogue and legacy voting lockdown

Applied the recorded `lockdown_public_catalogue_and_dormant_votes` migration to the connected live Supabase project. All 15 scoped tables now have RLS enabled, public write grants (including column-level grants) revoked, and service-role CRUD preserved. Nine catalogue/list tables retain SELECT; drafts and their child entries are invisible to both anon and authenticated roles. Six dormant vote/matchup/poll relations are server-only. No existing records were changed: counts before/after matched on all 15 tables and reviews (4,286). Existing reviews security, auth/profile tables, and ingestion policies were not changed.

Verification: ran `supabase/verify-public-catalogue-lockdown.sql`, followed by `supabase/test-public-catalogue-lockdown.sql` against the real database. The temporary transaction created a draft and published list with entries, proved catalogue reads, denied deletes and public publication, hid drafts and their entries, verified private vote reads were rejected for both public roles, and confirmed service-role create/publish/unpublish/delete. Rolled back all test records. The live permission audit passed. Supabase security advisor no longer reports the missing RLS on the scoped tables. Its no-policy notices are expected for the intentionally server-only tables; remaining unrelated warnings include mutable function search path, public EXECUTE on the signup trigger function, and leaked-password protection disabled. Do not treat this as a complete security audit.

Application compatibility: corrected editorial UUID handling in both public URL forms and the list editor; draft insertion now relies on the database's non-null date default, publishing writes a date, and publishing waits for a successful save and uses the returned ID. Removed the last active game-detail community vote widget (it had been passing a game ID as a movie ID). The admin credential status now distinguishes a key check from a permission audit. Regression: 200 production unit tests pass; TypeScript passes. Two known experimental coverage-pilot failures remain excluded from this production suite. Live database role checks passed, but the deployed application and interactive admin editor have not been independently smoke-tested. Existing editor batch entry replacement remains non-atomic and should be hardened before real editorial publication. No paid AI calls.

## 2027-01-01 — remaining database function warnings and atomic editorial saves

Applied `harden_functions_and_editorial_save` on live Supabase. Fixed the score RPC search path without altering its result, removed public EXECUTE on the signup trigger function, kept trigger execution intact, and added a SECURITY INVOKER, fixed-search-path, service-role-only `save_editorial_chart` RPC. Admin list metadata, entries and optional publication commit together; the prior delete-then-insert multi-request flow is retired. Stable client-generated UUIDs prevent duplicates after response loss. Invalid/empty publication requests fail closed; an in-flight save blocks competing editor actions, and edits made while saving remain dirty. Draft auto-save occurs after a 60-second quiet period; field-blur writes no longer race publication. TV entries no longer store their TV catalogue ID in a movie-ID field. Deletion uses existing cascading FK. This is not a multi-editor conflict/versioning system; concurrent administrators still have last-writer-wins behavior.

Live SQL verification (rollback-only): signup created a temporary profile after revoking direct trigger EXECUTE; public score RPC worked under both public roles; service-role save, same-ID retry, failed duplicate-rank transaction preserving old entries/metadata, draft invisibility, denied public save RPC, and publication all passed. Before/after review count (4,286), profile count (1), list and entry counts (0 each), and deterministic score RPC fingerprint matched. Supabase advisor now reports only the expected eight server-only no-policy informational findings and leaked-password-protection warning (Pro or above; no subscription or auth setting changed). No data or scores changed.

203 production regression tests and TypeScript passed; fixture-backed Next HTTP test confirmed save goes through exactly one RPC, database failure propagates, malformed and obsolete multi-request saves are rejected. Browser UI testing remains outstanding because installed Chromium launcher has no underlying executable. The API test was against a local fixture, not the deployed application. Two known pre-existing experimental coverage-pilot failures remain outside the production suite. No paid AI calls.

## 2027-01-01 — automated ingestion: local scheduler and two-stage replay safety

Owner confirmed no hosted deployment exists. Main has no scheduled ingestion workflow; the development branch has an opt-in workflow for future deployment. Live DB at inspection: 42 review channels, one due film, zero automatic runs, 4,286 reviews. No paid providers invoked. Installed `harden_automation_stage_order` on live DB: both stages share claim lock, verify requires successful intake in same six-hour UTC window, and consumed slots expose prior status; stopped/failed/unknown replay cannot trigger verify. Rollback-only live SQL tests passed. Local worker uses existing .env.local credentials with a temporary machine token, disposable isolated Next project and bound loopback port, then shuts down. Optional macOS LaunchAgent installer (not installed remotely) checks local credentials and dependencies and schedules four windows a day with no immediate start. It can be removed with uninstall. Mac must be on/logged in; it is not a substitute for hosted production scheduling. Full fixture-backed HTTP lifecycle succeeded for intake and verification without provider calls; 207 production tests and TypeScript passed. Mac launchctl installation itself cannot be tested in this Linux environment; no actual scheduled review has yet been ingested. Two known pre-existing experimental coverage-pilot failures remain excluded.

### 1 January 2027 — homepage delivery and mobile navigation
- Stream regional discovery separately from the editorial lead, latest reviews and
  charts. Hidden-gem and regional availability checks can run concurrently; shelf
  order, score thresholds, deduplication and country qualification are unchanged.
- Serve responsive TMDB backdrop/poster candidates with layout-specific widths;
  prioritise the lead image, lazy-load lower illustrations. Smaller phones get
  a single latest-review column at 360px and below.
- Direct mobile search access, larger menu/search controls, Escape focus return,
  outside-click dismissal, complementary panel exclusion and delayed hash support.
- Fixture HTTP regression (3.5s simulated catalogue delay): top reviews/charts
  arrived at 8.3s including cold dev compilation, regional shelves at 12.0s,
  a 3.7s head start. Not a real-world load-time measurement. Final response
  retained availability, correct regional film, responsive image sources and
  excluded withheld fixture reviews.
- Production unit regressions: 210 passed (experimental coverage-pilot suite
  excluded as before). TypeScript passed. A mobile Playwright smoke spec is
  included; browser binaries were unavailable in this environment, so visual
  layout and actual touch/keyboard behaviour still need browser verification.

## 2027-01-02 — pre-launch backlog batch 1: TV and critic navigation

Read-only live inspection: 805 TV reviews, all legacy (571 whole-series, 234 season rows; 804 stored binary verdicts; zero overlapping movie/game targets and zero verified TV rows). Scope engine separates series, seasons and episodes, requires latest verified exact-scope verdict per distinct critic and at least five binary votes. Legacy TV remains excluded by RLS; it has not been reverified. Keep TV browsing available but the “What to binge” shelf renders only with at least two qualifying shows (75%+ from five or more distinct critics on a verified exact season or series). No synthetic scores, mixing, or episode pooling. Streaming providers for the exact TV scope are still outstanding; no guessed provider displayed.

Clickable illustrated masthead, consistent light shell for current public pages, Movies / TV / Charts / Critics navigation, improved search width and font size, redesigned critic directory and profiles. Directory recommendation rates are deduplicated and labelled as scored film reviews; profile TV reviews link to exact season/episode and only include verified rows. Profile pagination fetches all eligible review pages rather than silently truncating counts. Footer copy aligned; no unconfigured privacy/contact destinations added. Remaining footer link verification, regional shelves and full lists, country override, compact spotlight, older-film imports, launch privacy/contact and investigation of reported local Next.js indicator remain open.

Review audit snapshot (read-only): 64 film rows currently needs_review, 25 originally negative, 36 positive and 3 unscored. Stored negative quarantine 25/(1031+25+1) = 2.37%; positive 36/(1896+36+1) = 1.86%. Current stored polarity is not ground truth and the historical recovery cohort is not a random sample. Most common recorded reasons were Double Toasted borderline ratings (14: 8 negative, 6 positive) and previously identified title/medium mismatch (13: 5 negative, 8 positive). Other reasons include wrong remakes, non-film source topics, second-hand speakers and ambiguous evidence. Counts are quarantine snapshot, not an exhaustive historical deletion audit. No database rows modified. Need complete per-review audit and independently labelled polarity-specific quality evaluation before claiming no bias.

214 production unit/regression tests passed, TypeScript passed; fixture-backed HTTP tests verified homepage masthead, no TV shelf with empty verified cohort, critic directory and profile. Four new tests cover no legacy/episode/season pooling, exact scope linking, duplicate/neutral handling and hybrid-target rejection. Interactive browser and local dev indicator verification remain outstanding. Two known experimental coverage-pilot failures remain excluded. No paid API calls.

## 2027-01-02 — historical film coverage and TV scope recovery

Live read-only inventory: 42 tracked review channels; Dune (2021) has one stored review, no counted vote; Dune: Part Two had three stored/counted critics; Part Three has 20 distinct counted critics across 21 stored reviews. The legacy TV inventory contains 805 rows and zero verified TV reviews. Seventeen stored TV scope groups have at least five distinct binary critics, but this is not evidence that the stored season or series scope is correct.

Historical review recovery in the admin review desk: choose an exact existing film, inspect its tracked-critic coverage, search up to six missing channels per batch (release minus 90 days through release plus 365 days if known), then submit an individual source to guarded intake. Only a source belonging to the selected critic and independently resolved to the exact selected movie can enter the pending queue. Search is not a review, and pending imports have no public recommendation or score. Already-stored videos/critics cannot create a duplicate. TV inventory prioritises stored exact scopes by distinct critics and flags episode/premiere/finale title cues; this is a spending priority, not a verdict or scope rule. The scope preview remains a local/private experiment.

Live bounded read-only lab (production engine pinned to f5485ba): six YouTube searches produced 47 candidate sources; five clearly titled Dune: Part Two movie-review candidates received guarded metadata checks. Austin Burke, Cody Leach and Dan Murrell resolved to TMDB 693134; Jeremy Jahns was held for unresolved catalogue target, Sean Chandler for unverified identity evidence. Three new sources were staged with the existing atomic intake RPC, null recommendation and pending status (live database count 4,287 -> 4,290; Part Two 3 -> 6 stored, still 3 counted). No old review was modified or deleted. A separate bounded TV pilot held Stranger Things finale and The Boys episodes 1–7 for incomplete/unknown scope, resolved Daredevil: Born Again S2 episode 1 to the specific episode (not the whole season), and timed out obtaining captions for the full-season 3C Films candidate. All TV pilots stayed read-only; TV remains conditional and no score was promoted.

Tests: 220 production unit/regression tests passed (the known experimental coverage-pilot failures remain excluded), TypeScript passed; live fixture-backed Next HTTP test verified coverage, bounded discovery, TV inventory, duplicate protection, rejected retry flags, and wrong-creator hold without staging. The three real sources passed live RPC staging and pending-state verification. No browser visual verification; the remote lab is bounded and not a new independent model accuracy benchmark.

Follow-up guarded transcript pass (read-only lab run 53289806338): Austin Burke's source returned caption_not_found; Cody Leach and Dan Murrell returned unverified_identity_evidence despite substantial captions (both visibly discuss Dune: Part Two). This isolates a literal model-evidence/coverage failure, not proof of a title mismatch. Zero of the three were approved for publication and all remain pending/unscored. No production prompt or score rule was relaxed; the next task is a bounded literal-evidence extraction repair experiment using the captured sources, including false-match controls, before a production rollout. No further provider retries were started this batch.

## 2027-01-02 — browseable homepage shelves and saved availability country

Owner clarified that exhaustive older-film backfill is not a launch dependency: prioritize current coverage, reliable verdict extraction and onboarding more YouTube critics. Keep older review gaps honest; do not lower score minimums or force the historical engine to fill them.

Homepage release/recommendation/TV/hidden-gem shelves now use native horizontal overflow, snap-to-card scrolling, visible left/right controls only on overflow, a partial next card on populated rows, and accessible keyboard controls. Where enough qualifying data exists, up to eight films are fetched for regional and upcoming rows; existing score thresholds, title deduplication and artwork qualification remain in force. Thumbs down and the hero/Clash layouts, Latest reviews and palette are preserved. Weekly critic spotlight has one avatar/profile left and three picks in parallel on desktop, with title, original quote and source link under each; mobile uses compact stacked entries. Title headings and See all lead to real pages.

Eight dedicated light-shell collection routes: in cinemas, new releases, streaming, coming soon, recommendations, thumbs down, hidden gems, verified TV recommendations. Header Movies submenu points to actual collections. The regional pages use the same release/provider predicates as the homepage, reject old re-releases, future and rent-only entries, and paginate TMDB candidate pages (verified result count can be smaller than provider page capacity; no invented verified total). Editorial pages paginate the qualifying catalogue independently of homepage duplicate exclusions; hidden gems apply the existing audience-reach guard on each candidate page and TV links retain exact scope. Invalid collection slugs 404. Upcoming dates are sorted within a returned page, not claimed to be a globally complete calendar.

Removed the homepage availability bar; a small footer country control stores an explicit country-only preference in a first-party cookie. Region precedence: valid explicit URL parameter, saved preference, country-level hosting header, UK fallback. Vercel/Cloudflare country headers supported; no third-party IP lookup or precise location tracking. Localhost cannot supply those headers; the saved manual selection works locally, and public IP detection must still be checked after deployment. Where-to-watch and collection country controls also share the saved preference; regional page changes reset pagination.

TypeScript passed; 223 production unit/regression tests passed (existing experimental coverage-pilot failures excluded). Fixture-backed HTTP verified the homepage with eight cinema cards, streaming and TV rails and compact spotlight, all eight collection routes, correct disqualification, second-page link, exact season links, unknown route 404, and country detection/cookie/explicit precedence. Playwright specs added for desktop arrows and mobile overflow; not executed because this environment's Chromium launcher lacks its underlying executable. No live database changes, model calls, or paid provider requests. Next: improve onboarding/bounded scheduling as critic count grows, and finish footer destinations, old-page consistency and reported local error indicator.
