# V6 experimental review engine

No live model switch, review deletion, or database writes. V6 uses the same candidate model as V5.

## Paired fresh-sample comparison

The saved baseline and V5 results have matching source/gold signatures when recomputed against the same 50 judged sources (25 film and 25 TV, 26 eligible). The labels are transcript-based AI-assisted judgments, not a fully independent human audit.

| Metric | Baseline | V5 |
|---|---:|---:|
| Correct accepts | 6 | 14 |
| Incorrect accepts | 1 | 2 |
| Precision | 85.7% | 87.5% |
| Coverage of eligible cases | 23.1% | 53.8% |
| Correct film / TV accepts | 6 / 0 | 9 / 5 |
| Evaluation errors | 5 | 0 |
| Word-matched snippets | 5 | 13 |

This comparison changes both model and pipeline; it is not an isolated model experiment. Of 12 eligible cases held by V5, six reported a catalogue match failure. A false positive treated a neutral opinion as a skip; another treated a first-season review as a whole-series vote. A word-matched quote may still be misleading out of context.

## Changes in V6

- A strictly bounded movie identity fallback uses the stored ID only as a candidate. It requires the exact canonical title in the source title, compatible release evidence, an explicit movie cue, at least two distinct people credited on the film (including at least one of the first twelve cast members) named in the transcript, and independent source/target verification. Existing title, year, release timing, medium and sequel checks still apply. It cannot replace a conflicting independently resolved ID.
- Narrow deterministic middle-ground guard on overall evidence; the independent verifier must also distinguish neutral, negative and positive.
- Explicit first-season review scope must not count toward a whole-series score. Existing exact stored season matching remains.
- Perri Nemiroff's literal numeric Dewey scale out of five can be parsed without changing the source wording. The channel must match and evidence must be literal and independently verified.
- A missing good quote is not a failed verdict. No manufactured snippets.

Offline diagnostic: applying just the new neutral/season guards to V5's 16 accepted outputs flags the two known unsafe cases and none of the 14 correct cases. This is a retrospective check, not a V6 inference result. The failed/recovered catalogue cases must still be measured. V6 does not support arbitrary episode ranges or multi-review segmentation.

## Regression run

Use the **existing judged** file, without obtaining captions again; run from the project directory with Node 24 and configured local API keys:

```sh
node --env-file=.env.local scripts/benchmark-verdicts.mjs compare-v6 .benchmark-private/fresh-judged.json
```

The result is `.benchmark-private/fresh-judged.json.gpt-6-luna.v6.results.json`. Results are saved incrementally. This previously evaluated 50-case set is now a regression set, not a fresh holdout. Inspect every unsafe accept and compare recovery of the held cases before any deployment. A future blinded human sample should be used for final validation. Keep all source captions and benchmark results private.
