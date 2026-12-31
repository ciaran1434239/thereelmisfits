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
