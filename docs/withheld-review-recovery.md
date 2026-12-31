# Withheld review recovery — candidate V7.2

## Why this first

The 30 December 2026 read-only audit found 61 withheld reviews (36 previously positive, 25 previously negative). Double Toasted accounts for 14 (6 positive, 8 negative). The old stored snippets use overlapping price-tier ratings in both groups. The historical vote is not a reference judgment. Dune: Part Three, Werwulf and The Debut are examples where withholding a former negative changes a public percentage. Neither reinstatement nor removal is justified by its effect on the score.

## Local workflow

1. Run the existing dev server, open Admin > Review desk > Withheld review recovery. The panel loads currently withheld, non-manual source records and starts with Double Toasted. The queue prioritizes the reported Dune, Hunger Games and Werwulf sources, alternating the old binary polarity. Other critics (including Perri Nemiroff) are available in the selector.
2. For an independent reference judgment, inspect the case and watch its original source **before** checking it with the AI or revealing the stored verdict. Record the actual conclusion and a short evidence/timestamp note. A “wrong title or scope” or “not a review” label remains distinct from a skip. The app records whether the judgment preceded checking/reveal in this workflow; it cannot establish whether the user had previous knowledge of the record.
3. Check next 3 sources (or one selected source). The app uses the current read-only V7.2 scope candidate. If the earlier V7.1 results remain in the browser, click **Retest next 3 earlier results** instead. This checks the same source records and preserves earlier reports automatically. This uses the existing caption and model credits, and stops on a quota/credential or request failure. Only rows still withheld and whose identity/verdict snapshot matches are evaluated.
4. Reveal the historical and candidate details to inspect exact source-matched verdict evidence, target/scope and reviewer/panel support. A model candidate can pass as binary or genuinely mixed, propose scope repair, stay held, or be unavailable. A missing quote is not a failed verdict. A model pass is **not** a newly published or independently proven review.
5. Checks and judgments survive refresh in local browser storage, tied to the source, catalogue ID, scope and stored verdict; changing a row invalidates its old proposal for the current queue. Retry unavailable/error cases only on the current engine; a version change enables a separate deliberate retest. Save private report downloads short evidence, provider outcomes, judgments and earlier-engine summaries for analysis, including previously checked snapshots, not full captions or keys. Keep the report private. Browser storage is local to this browser/origin, not the database; export it before clearing browser data.
6. Only after watching the original, use Review Library's existing manual correction process if appropriate. This preview does not publish even if the candidate and human agree. Do not recover a review from its stored snippet alone.

## Candidate policy change

Fix a narrow deterministic named-rating parser bug: “lower end of a matinee”, “lower end of the matinee”, “lower matinee” and “lowest of matinees” must be borderline, not strong positive. This shared guard affects future extraction validation only, not saved rows, and doesn't change the production AI model. V7.1 additionally recognizes the corresponding single borderline phrases as mixed candidates only when the independent checks support the actual overall conclusion and applicable panel. Multiple ratings and panel disagreement stay unresolved, rather than forced into neutral. No new rating scale or numeric proxy is invented.

## V7.2 changes and setup (30 December 2026)

- The first real 14-case Double Toasted report had 8 holds and 6 unavailable captions (5 timeouts, 1 not found). Three whole-film proposals were held by the scope-verification gate; two of those also lacked a usable literal verdict excerpt in the report. Agreement between models is not independent proof, so these rows are not approved automatically.
- Whole-film proposals no longer need a redundant TV scope excerpt when the verifier independently confirms the exact movie, whole scope, null season, and null episode. TV scope requirements remain unchanged. Candidate extraction now explicitly asks for final channel rating evidence and exact unedited caption words. Missing or nonliteral verdict/rating evidence stops before the paid verifier rather than getting promoted or relying on a paraphrase. No new rating tiers or numeric proxy; panel disagreement still holds.
- Existing provider remains primary. In this **local preview only**, transient failures get one retry with a 35-second timeout (first attempt 20 seconds). The existing publishing path retains its existing default of two 20-second attempts. A successful response is capped while reading rather than trusting its content-length.
- Optional second provider: add `SUPADATA_API_KEY` to `.env.local` (server only; never commit/share it), then restart the dev server. See [Supadata transcript API](https://docs.supadata.ai/get-transcript). Requests use `mode=native`, prefer English and accept only validated chronological English caption segments; no generated transcription or video/audio downloads. One fallback request at most, after an eligible primary failure; no fallback for primary auth/quota, invalid requests or oversized/long transcripts. The optional key is not needed to use the longer primary retry. When configured, the fallback may consume provider credits. No account or subscription is created by the code.
- Each retest records the engine version and sanitized provider attempt outcomes. Browser data is not wiped; the first result for each prior engine is kept. The JSON includes `currentEngineSummary`, `previousEngineSummaries`, and per-case `previousReports`. The legacy `summary` counts the latest saved result per case regardless of version; use current-engine summaries for a fair comparison after everyone is retested.
- To retest: select Double Toasted, click the retest button in batches of three until **V7.2 source checks completed** reaches 14/14 or a quota/configuration issue stops the run, then save the private report. If the browser has no prior reports, use Check next 3 sources instead. Do not approve review proposals or run the remaining 47 before analysing the comparison.

## Validation boundary

Synthetic tests exercise selection, versioned retest, snapshot invalidation, retry, caption fallback/limits, neutral handling, exact movie/TV scope, literal evidence, conflict and independent-judgment summaries. A local fixture verifies the browser workflow without paying for live calls. The actual 14 original videos have NOT been re-evaluated in this patch. The benchmark remains a release gate, not a population-wide accuracy claim. Do not apply a model switch or bulk re-score until real source-level recovery and a genuinely independent sample support it. Database security lockdown remains a separate staged task.

## Controlled publication (V7.4 follow-up)

The five rematch proposals in the 31 December report are **not** pre-approved.
In **Approve proposed film corrections**, watch the original video, confirm the
exact film/year and the critic's own overall recommendation, optionally verify
the exact quote, and record a short evidence/timestamp note. Save the draft,
then run **Check live readiness**. Only a passing check exposes **Publish this
corrected review**, with a separate confirmation; no bulk restore exists.

Publication repeats metadata, cache, source identity, target, year and duplicate
checks against the live database. Expired captions block; the explicit **Refresh source captions** button can retrieve
new provider captions (may use caption credits, never OpenAI) rather than
regenerating a quote from the old snippet.
Missing films can be created only from fresh exact-ID TMDB movie details, in the
same transaction as the single review update. A duplicate critic/film or video
blocks restoration regardless of quality status; distinguish alternate videos
manually rather than deleting either. The prior review snapshot, source hash,
human note, verdict evidence, candidate engine and optional quote decision are
recorded in private quality audit, and manual override protects the recovered
row from automatic scoring. Clear old title-specific generated copy. Scores are
computed from the shared distinct-review logic with the five-vote display
minimum; the app invalidates review-score caches on success.

Database setup: `supabase/lockdown-reviews-only.sql` secures just reviews (public
published columns only, server-only writing and audit). Then
`supabase/add-review-recovery-publish.sql` installs the service-only,
security-invoker transaction function. Installation itself does not change any
review or catalogue data. The function refuses to publish unless the reviews
table is secured; it compares the exact inspected editorial snapshot, locks
review writes briefly without blocking readers, rechecks uniqueness, and
creates missing films without overwriting existing catalogue data. Any
unconfirmed outcome requires refreshing the queue before attempting again.
Publication receipts are exported in the private recovery report but are not
independent benchmark judgments. Other catalogue permissions are a separate
security task. Do not copy the service-role key into any public environment
variable.

## Same-film recovery and triage (31 December 2026)

A live read-only count found 63 withheld rows: 36 formerly positive, 25 formerly negative and two never scored. Historical polarity is not a truth label. The Jumanji: Open World source from pending batch 01 has metadata naming Open World, but captions repeatedly say Welcome to the Jungle. The scoped candidate also identified the latter. Keep this source withheld: correcting the evidence merely to match the stored title would bypass the identity check.

The Review desk now has a **Recovery route** filter for title/scope, verdict/attribution, unavailable source, possible non-review and other cases. These are routing labels from recorded reasons, not evidence that a film or review is valid. The selected filter limits ordinary check/retest/retry batches; global rematch/refinement and cross-critic worklists remain explicitly separate. Latest unresolved preview reason supersedes the older reason for routing, with no change to publication eligibility.

Previously, the approval workflow accepted only a changed movie ID. A correctly matched film with a newly verified binary verdict could not be restored through it. The same-film path now accepts V7.2, V7.3 or V7.4 results only when source, target, whole-film scope, verifier verdict, firsthand and channel attribution and optional quote support all agree. A rematch still requires V7.3/V7.4 and an explicit target change. A later unsuccessful preview is not overridden by an earlier pass. Both paths still require explicit original-source human confirmation, a note, fresh creator/caption/catalogue/duplicate checks and one-review publication confirmation. Added a sequel-title check for the approval preflight. Neutral candidates and TV are not eligible for this binary recovery function.

Install `supabase/add-same-film-recovery.sql` after the ingestion queue migration. The additive v2 RPC leaves v1 intact for older clients. It validates the engine and exact snapshot, prevents duplicate review/video votes, rejects active or conflicting verify jobs, updates an existing matching verification job atomically with the restored review, and preserves private previous state. No same-film restore can create a missing catalogue row. Production probe confirmed version 2, review protection and service-role-only execution. A live database rollback-only test exercised success, stale snapshot, invalid engine and replay, and confirmed both review and job reverted byte-for-byte; no actual review was approved or republished. Code and UI tests use synthetic approvals only.

Applied the new candidate predicate to the user's previously exported (26-case) private report without any AI or caption calls: it identified the five previously eligible rematches plus two newly eligible same-film proposals (Double Toasted / Werwulf, skip; Double Toasted / Insidious: Out of the Further, recommend). A fresh database read confirmed both rows are still withheld, not manual overrides, and have no competing review/video attachment. Neither report has a recorded human judgment. These are approval candidates, not restored votes; no new publication occurred.

Validation: 185 production regression tests passed, TypeScript validation passed. A local Chromium smoke test with synthetic API responses verified the same-film approval panel, disabled save until confirmation, blocked readiness response, recovery-route filter, zero publication calls and no mobile horizontal overflow. The two pre-existing experimental coverage-pilot failures remain outside the production suite. The browser test did not use live API credentials; live database behaviour was verified separately through rollback-only SQL.
