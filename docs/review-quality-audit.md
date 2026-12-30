# Review integrity audit

## Observed matching errors

The original database rows are preserved for review by an administrator. The public read queries exclude the IDs in `lib/data/review-integrity.ts`. This is a temporary quarantine, **not** a reassignment.

- Nerdrotic, Harry Potter and the Philosopher's Stone: the title alone is ambiguous; the reported HBO episode thumbnail needs source confirmation.
- Half (2026) → Harry Potter and the Half-Blood Prince.
- The Order (2024) → Harry Potter and the Order of the Phoenix.
- Snow White (2025) → a 2001 Snow White documentary.
- Marvel Phase 2 ranking → a making-of documentary.
- The Stranger → Pirates of the Caribbean: On Stranger Tides.
- Here (2024) → Ready or Not 2 (two videos).
- Primate (2026) → Primate Cinema: Movies for Monkeys.
- Spider-Noir → Lev Yashin. The Dream Goalkeeper.
- Him (2025) → Reminders of Him (three videos).
- The Beast → Beauty and the Beast.

A title mismatch query is a triage tool, not proof: abbreviated legitimate titles also appear in its results. Do not blanket-delete or reassign them. Confirm the full video and canonical title, medium, release year, season, and correct TMDB ID before lifting the exclusion. Review additional same-title and sequel matches separately.

## AI benchmark — no model switch yet

The current production extraction and verification model is `gpt-4o-mini`. The separate sync-videos route uses Groq Llama for other video classification. On 30 December 2026 the database contained 4,221 legacy records (4,201 scored) and 61 withheld records; none were marked verified. Legacy does not mean incorrect. The sample contains 50 primary cases plus 71 reserves, across 31 critics, with no existing scores or snippets in the test file. It deliberately covers suspected title mismatches, panels, borderline ratings, TV episodes, retrospective reviews and straightforward reviews. It is a targeted safety benchmark, not a random accuracy estimate of the entire database.

1. With Node 22.18+ or 24, and the project's existing local `.env.local`, run `npm run benchmark` and open http://127.0.0.1:4311.
2. **Prepare sources** downloads original YouTube metadata, thumbnail URLs and captions until there are 54 usable sources or the pool is exhausted. This uses API quotas. Missing or unusable sources are not counted as judged cases. Preparation preserves existing judgments and skips previously attempted unavailable sources to avoid repeated quota use; set `BENCHMARK_RETRY_MISSING=1` explicitly to retry.
3. Independently judge each usable primary video: true review, correct stored title/version/medium/season, actual overall recommendation (or unclear). Review the caption context and thumbnail, and watch the original when needed. Record a short evidence line and reason. If a source cannot be judged, document the exclusion and replace it with a reserve until 50 distinct cases are ready.
4. **Compare models** evaluates the exact same frozen cases via the production backfill evaluator, including the actual title resolver and publication gates. The default candidate is `gpt-6-luna`; `gpt-6.2-sol` is an alternative. Both use the same prompts; the baseline uses Chat Completions and candidates use Responses. Comparison uses local OpenAI and TMDB keys and may incur API charges. The workbench shows precision, useful coverage, wrong-title publication, wrong verdict, abstentions, errors and quote checks. Judge proposed quotes in context without model names, not merely by substring matching.
5. No automatic model switch. Prefer a candidate that avoids wrong matches and misleading quotes, while retaining useful coverage. Review each discrepancy, then test on additional representative cases before a full re-score. Preserve manual overrides, validate counts and film/show associations, record model/prompt/source provenance and stage changes before publication.

The workbench is a local-only separate server, not a public admin route. Progress, captions and results live under the gitignored `.benchmark-private/` directory. Neither preparation nor comparison updates Supabase. Comparison freezes the gold set and can resume completed evaluations. No live model comparison has been executed in this update. An AI-assisted independent source pass judged 37 uploaded usable caption files on 30 December 2026 (19 positive, seven negative, 11 withheld/ineligible). 33 original cases had unavailable or unusable captions. The comparison remains blocked until at least 50 are adjudicated. This targeted, caption-availability-selected pass is not human-validated or a population accuracy estimate.

For CLI use instead: `node --env-file=.env.local scripts/benchmark-verdicts.mjs prepare`, then use the workbench to judge, and `node --env-file=.env.local scripts/benchmark-verdicts.mjs compare` or `report`. The optional environment variable `BENCHMARK_CANDIDATE` selects a candidate. Keep keys, full captions and benchmark outputs out of Git.

## Availability and editorial rules

- Region: explicit country selector overrides Vercel's country header; unsupported or unavailable location defaults to the UK. No precise location is collected.
- In cinemas: regional TMDB now-playing list AND a released film whose first local theatrical release (type 2/3) is within the last 45 days; not a guarantee of nearby cinema showtimes.
- New releases: released titles whose original/earliest public release AND first local theatrical/digital release (2/3/4) fall within the last 30 days. Later digital entries and rereleases cannot reset the release clock.
- Now streaming: released titles with named flat-rate subscription providers in the selected region (TMDB/JustWatch), excluding rental/purchase-only offers and known future local release dates. This is current availability, not a new-release claim.
- Coming soon: first local theatrical date in the next 60 days, ascending dates; exclude cinema rereleases, canceled and rumored films.
- Hidden gems: 80%+ all-time recommendation rate, 5–10 scored reviews.
- Thumbs down: under 40%, at least five scored reviews in the last 90 days; scores and counts from that window.
- Regional availability shelves are independent of critic recommendations; they use TMDB catalogue candidates validated against movie-detail evidence and prefer reviewed films. Deduplicate across rows, show Score pending below five reviews, and omit unverifiable titles instead of padding shelves.
- Smash that like button: 75%+ all-time recommendations with at least five scored reviews, excluding featured titles and previously displayed films.
- Film consensus needs at least five scored reviews. Individual recommendations can still be displayed independently.
- Box office comparison is deferred until dated, current local box-office data is available. The homepage won't highlight a stale chart.

## Review engine v2 (December 2026)

Both sync endpoints now use a shared identity classifier: YouTube metadata plus the thumbnail (image analysis), strict typed model output, exact film/TV/game catalogue matching, remake/release-year and scope gates. A TV episode is not a full-season review. Older films require explicit version evidence. Conservative rules can hold legitimate abbreviated or undated retrospective reviews; inspect those manually.

Automatic backfill requires a usable complete English WebVTT transcript (up to 100,000 characters, no description fallback and no last-15k truncation). Extraction must produce contiguous first-person verdict evidence. A second full-context OpenAI verification must agree about identity and recommendation; a quote is optional and separately verified. A numeric score is only accepted if a literal scale/rating can be verified; qualitative recommendations use the existing zero-as-no-numeric-score field. Unknowns do not count as negative. The production model remains gpt-4o-mini. The historic extraction prompt is archived in scripts/legacy-verdict-prompt.txt for reference; the current benchmark compares the same live publication pipeline using the production model versus a candidate through Responses API. No transcript or key should be committed.

Additive database migration: supabase/add-review-quality.sql. Existing reviews start as legacy (unverified by v2). New imports are pending; after evidence verification they become verified; ambiguous/rejected entries become needs_review and are excluded from public reads. quality_audit records engine, model, date, reason, target and transcript hash; only short verified verdict evidence, not full captions. Human-confirmed overrides are distinguished by a manual audit record. User-approved schema migration was applied to the connected database. Database triage held 35 identified suspicious/mismatched rows (including the previous 14), preserving scores, snippets and IDs. No manual overrides were changed. The other 4,247 legacy rows still require audit; an unverified legacy row is not a claim of correctness.

Admin: Sync & Backfill → Verify next batch, then Audit next batch (read-only) for already-scored records. The cursor advances a bounded batch, including failures, so an unavailable transcript cannot trap the queue. Reviews → Show withheld reviews lists flagged records. Watch the original video and confirm the exact medium/version and full-title verdict before manually publishing. Reclassifying a held review does not publish its old verdict; the bulk title-prefix reclassification route now only previews. Clearing a bad snippet doesn't reset its score. Do not apply a blanket re-score until the benchmark has been independently adjudicated and reviewed.

## Control room (daily admin)

Default /admin opens **Review desk**, with exact counts from the database.

- **Find new reviews:** choose recent uploads and optionally one channel. Imports are unscored and do not generate quotations.
- **Verify 10 reviews:** run full-transcript evidence checks on pending/unscored records. Continue the batch cursor as needed.
- **Resolve withheld reviews:** inspect the source, stored title including its year/season, verdict, and audit evidence. Withholding preserves the stored verdict and quote. Correct a match and separately confirm its verdict only after watching the original. Remove an unsupported quotation without changing the verdict.
- **Audit older reviews:** a separate, read-only batch for previously scored legacy automatic reviews. Results compare existing and proposed verdict/quote and can open the exact review in the library. Audit does not change any record or permanently mark a legacy row verified. No paid calls run just by opening the admin.
- **Review library:** search by source video title, status or critic. Filters and pagination run on the server. Add a missing review here. Existing reviews are not deleted through the daily UI.
- **Critic channels:** add and view sources; select a specific critic in the review desk for imports or verification.
- **Other tools:** editorial lists, manual box-office entries, avatar refresh. The old artificial leaderboard vote generator is retired (HTTP 410); existing vote rows are untouched because older rows do not distinguish artificial votes reliably. The admin/database authorization hardening remains a separate production launch requirement.

## Hidden gems

80%+ recommendations, 5–10 scored Misfits reviews, verified TMDB audience-reach metadata: released at least 120 days ago, 20–500 TMDB audience votes, popularity no greater than 15, no TMDB collection, known budget at most $30m and known worldwide revenue at most $50m. Zero financial figures mean unknown (not proof of a small release); the audience and release checks still apply. These are conservative editorial heuristics, not an absolute definition of obscurity. Do not fall back to popular or unverified titles when the API fails; show fewer films or hide the shelf when fewer than two qualify.

## Review engine v3 (30 December 2026)

A second verifier must establish that the verdict is first-hand, belongs to the designated reviewer, and represents the channel's verdict. Where several critics give conflicting verdicts and there is no declared channel verdict, hold the review for human review. Keep actual WebVTT speaker labels, but do not guess missing speaker identities. On Kermode & Mayo, Mark Kermode's review is the evidence; Simon Mayo's second-hand responses, questions and listener correspondence are not a review.

Double Toasted uses price-tier ratings. The following is the Reel Misfits editorial conversion, not a claim that the channel uses numerical scores or this cutoff.

| Original rating                                             | Binary verdict if agreed and verified                                                               |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Better than sex / full price (including low full price)     | Recommends                                                                                          |
| High or ordinary matinee                                    | Recommends, qualified                                                                               |
| Low or lowest matinee / any rental                          | Unscored unless separate, first-hand and explicit overall endorsement or discouragement is verified |
| Some ol' bullshit / clearly stated final bottom-tier rating | Skips it                                                                                            |

A named rating alone must be literal and verified. Do not invent a numeric equivalent. Suppress a borderline quote on a scored review even when the score is supported by a separate clear recommendation. A panel must agree in the applicable binary direction or have an established channel verdict. The numeric scale for other reviewers is unchanged pending the benchmark.

The live database triage held 14 borderline Double Toasted records (including conflicting low matinee and rental classifications), and the Kermode & Mayo Hunger Games record with second-hand wording. Their stored scores and snippets were preserved. A subsequent podcast discussion corroborated Mark's negative opinion, but the original YouTube video's precise speaker/verdict could not be verified in this environment. Restore held reviews only from the actual source via the review library; no automatic sign reversal. No paid AI benchmark or backfill was performed for this update.
