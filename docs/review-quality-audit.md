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
The deployed source specifies `gpt-4o-mini` for OpenAI classification/backfill, including the old isolated quote sentiment check. The separate sync-videos route uses Groq Llama for other video classification. Review records do not currently record the model/version or original transcript. We have not independently adjudicated 50 videos or run the comparison. The attached 50-review sample is blinded: no current scores or recommendation labels.

1. With Node 22 and your existing local .env.local, run:
   `node --env-file=.env.local scripts/benchmark-verdicts.mjs prepare /tmp/misfits-benchmark.json`
2. Read/watch the source independently. Set each expected.isReview, expected.correctTitle, expected.recommend (true, false or null if unclear), and expected.judged=true. Check that the actual source is available; replace any missing transcripts so 50 are adjudicated. Do not use an existing generated snippet as ground truth. Keep the transcript file local and private.
3. Choose a supported current OpenAI candidate in your account and compare:
   `BENCHMARK_CANDIDATE=<model-id> node --env-file=.env.local scripts/benchmark-verdicts.mjs compare /tmp/misfits-benchmark.json`
   Both models receive the production extraction prompt and same transcript excerpt. The script reports classification agreement, correct-title verdict agreement, errors, and exact quote evidence. Inspect ambiguous cases and whether each quote genuinely supports the overall verdict in context; substring matching does not guarantee that. The tool does not change any reviews. API requests may incur charges.
4. Only switch if independently adjudicated results improve. Stage a complete re-score, preserve manual overrides, validate counts and film/show associations, record model/prompt/source provenance, and review discrepancies before publication. Do not mix model generations silently. Do not expose keys or transcripts in Git.

## Availability and editorial rules
- Region: explicit country selector overrides Vercel's country header; unsupported or unavailable location defaults to the UK. No precise location is collected.
- In cinemas: regional TMDB now-playing list AND regional theatrical release (type 2/3) in the past 45 days; not a guarantee of nearby cinema showtimes.
- New releases: regional theatrical/digital release (2/3/4) in the past 30 days, not the global original release date.
- Streaming: regional flat-rate subscription offers (TMDB/JustWatch), no rental/purchase-only offers.
- Coming soon: regional theatrical date in the next 60 days, ascending dates.
- Hidden gems: 80%+ all-time recommendation rate, 5–10 scored reviews.
- Dead on upload: under 40%, at least five scored reviews in the last 90 days; scores and counts from that window.
- Film consensus needs at least five scored reviews. Individual recommendations can still be displayed independently.
- Box office comparison is deferred until dated, current local box-office data is available. The homepage won't highlight a stale chart.
