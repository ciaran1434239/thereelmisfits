# December 30 catalogue pilot: evidence supply and TV scope

24 legacy-scored records: 3 verified (all movies; all agree with stored verdict), 11 held, 10 missing usable caption text, zero model processing errors. There were 12 movie and 12 TV rows. Movie: 3 verified, 5 held, 4 missing; TV: 0 verified, 6 held, 6 missing. Do not infer accuracy from legacy verdict agreement. No public scores or database records were changed.

Four held TV cases were reported as episode/multiple/unknown scope (including explicit individual episode titles and an initial-episodes review). Several film reviews also need investigation (unconfirmed catalogue, unclear verdict, unverified identity or evidence). A hold does not establish that the prior verdict was false.

Read-only database census: 804 legacy TV records have a binary verdict stored; 182 have an episode or season/series-premiere title marker, 114 in a stored season and 68 at series level. These are inspection candidates, not proven mismatches or necessarily 182 public votes. Current TV score pages already require verified status and exact season/series scope. Do not blanket-delete or change them.

## Transport diagnostics

Caption retrieval now distinguishes authentication, quota/rate limit, not found, upstream HTTP failure, timeout/network, unsupported payload, too short/long and excessive response size. It accepts actual WebVTT or an explicit JSON envelope containing WebVTT, never arbitrary descriptions or plain-text provider messages. One bounded retry for transient server/network errors only; no automatic retry for auth or quota failures. Existing full-transcript limits and extraction/verification stay unchanged. These diagnostics do not establish which failure affected an earlier pilot until the requests are retried.

To retry only the incomplete caption records from an existing private pilot, not the other 14 or a new sample:

```sh
node --env-file=.env.local scripts/review-pilot.mjs --retry-missing
```

It updates the local private report incrementally and preserves the initial missing outcomes in previousMissing. Only recovered captions use the candidate AI for evaluation. This is diagnostic, not another benchmark. No live database mutations or engine switch.

Review Library now has a media filter and displays TV episode/premiere title hints to assist inspection. Hints never change identity, scope or score. Full episode aggregation requires separate episode identity and a migration plan, not automatic reinterpretation of legacy seasons.
