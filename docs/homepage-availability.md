# Homepage editorial and availability follow-up

- In cinemas is regional TMDB now-playing membership plus a recent first local theatrical release (type 2/3, within 45 days) and released status. It is not a live showtime search. Editorial hero/chart/review appearances no longer exclude a film from the availability rows. Cinema candidates with reviews keep TMDB's relevance order; films with fewer than five scored reviews may appear as Score pending. Four cards are shown, so eligibility does not guarantee visibility.
- Streaming requires an actual regional subscription provider. Cinema and subscription can coexist; display only once within availability shelves, preferring cinemas. Prime Video aliases and duplicates within a viewing method collapse into one label; an ad-only listing remains explicit.
- New releases requires a first local and global public release in the previous 30 days and at least five scored reviews. Do not display the shelf unless at least two eligible scored films remain. The navigation menu no longer links to an optional new-releases anchor.
- Latest reviews uses at most one film and one critic per grid. Picks from a critic uses the critic's latest distinct positive verdict on each title, exact stored quotes if suitable, original source links, a launch-week preference for eligible familiar channels and weekly rotation thereafter. The generic recommendation shelf is filled after reserving that feature.
- 40–60% inclusive receives the comments-section headline; 61–74% receives thumbs up. Numeric score rules and publication status are otherwise unchanged.
- Reported weak artwork uses alternate text-free TMDB stills for three exact catalogue IDs and a poster fallback if needed. This is a data-based image selection; a human should check the actual resulting crops.
- This change does not alter reviews, verdicts, matches, models, the database schema, or public quality-status gates.

## Check with real regional data

With your existing local project environment, run:

```bash
node --env-file=.env.local scripts/check-availability.mjs GB
node --env-file=.env.local scripts/check-availability.mjs IE
node --env-file=.env.local scripts/check-availability.mjs US
```

The read-only script uses the same eligibility predicates as the homepage, checks five reported films against the first two now-playing pages, prints their local theatrical dates and subscription evidence, and indicates cinema/new eligibility before the shelf limit. It does not expose API keys, call OpenAI, or update the database. TMDB does not establish exact local cinema showtimes.
