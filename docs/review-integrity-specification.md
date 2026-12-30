# The Reel Misfits review integrity specification

The benchmark is the release gate for scoring-model changes. Current v4 is opt-in. Test known failures plus fresh independent film and TV cases before a model switch; historical rescoring must be reversible, preserve records, and be audited in batches.

| Risk                                      | Required behavior                                                                                                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wrong film, sequel, remake, film/TV mix   | Verify title, version, medium, release identity and source creator.                                                                                                   |
| Episode or preview counted as season      | Explicitly distinguish full season, whole series, individual episodes and partial screeners. Only the relevant complete scope can receive a score.                    |
| Quotes made from titles or paraphrases    | Exact contiguous transcript evidence, confirmed in context. No invented words.                                                                                        |
| Wrong speaker                             | Confirm firsthand designated critic; exclude co-host questions, listeners, ads and other titles.                                                                      |
| Bland, truncated or contradictory snippet | Use a representative complete quote; show the review without a quote if none qualifies.                                                                               |
| Lukewarm verdict                          | Preserve genuinely neutral as unscored, never turn uncertainty into a negative vote. A future verified neutral status must be distinct from pending/missing evidence. |
| Named rating scale                        | Apply explicit critic-specific editorial policy and retain literal evidence.                                                                                          |
| Sparse score                              | Five distinct eligible scored creators for the exact target.                                                                                                          |
| Inconsistent scores                       | Central all-time catalogue + shared deterministic tally; time-windowed rankings labelled explicitly.                                                                  |

One channel gets one binary vote per exact target (latest eligible scored review, deterministic tie break); the same channel may legitimately score multiple seasons independently. Historical unknown/neutral material never counts as a negative. Until old TV reviews have been audited, only verified reviews contribute to series/season scores; the page identifies older takes as awaiting audit. Keep episode coverage out of season scores.

**Current scope:** the homepage film catalogue, related film posters, film review page, browse cards, latest review totals, weekly rankings and box office score source share the same eligibility/counting logic. Movie detail queries are live while catalogue snapshots can be cached for five minutes. Other older secondary routes/components still require migration. The existing Best reviewed chart is a labelled 90-day window. Do not mix it with the all-time vote.

**Remaining release gates:** finish v4 live comparison, fresh validation, implement explicitly verified neutral review status and ingestion, migrate remaining secondary routes, audit historical movie/TV records and rebuild TV browsing. No production model switch or bulk data update as part of this change.
