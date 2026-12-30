# V5 candidate and independent film/TV validation

This is experimental, not a production model change. No review rows or scores are changed by the benchmark.

## Development benchmark: 50 judged sources

V3 Luna accepted 18/18 correct (18/33 eligible); V4 accepted 23/25 correctly (23/33 eligible), no incorrect direction or target ID, but two multi-topic episodes were accepted when the benchmark required a hold. V4 produced 20 word-matched quotes. Verbatim matching is not sufficient proof of attribution or context.

Eight of the ten eligible V4 holds were reported as catalogue match failures. V5 has a larger bounded search window (15 pages instead of 5 for candidate only); it still requires complete results and a unique verified target. We do not know which of these eight failures the larger search will recover. No popularity fallback or blind reuse of the stored target. Safety blocks known multi-topic programmes and explicit multiple-review metadata before inference. Podcasts with one clear review and incidental chat can still qualify, except the known multi-topic programme which requires segment-aware processing. On saved V4 outputs the preflight alone removes the two unsafe accepts and no true accepts (23/23 precision, 23/33 coverage, 18 word-matched snippets). This is an offline replay, not an independent V5 run.

## Fresh validation

Run locally from the project directory (Node 24, existing .env.local):

```sh
node --env-file=.env.local scripts/benchmark-verdicts.mjs prepare-fresh
```

This selects a deterministic, channel-diversified sample from the existing movie and TV catalogue using only metadata and the existing anon key. All original sample video IDs are excluded. It saves the sample on first run, then prepares up to 27 usable sources per medium; reserve candidates are used when captions cannot be retrieved. No service credentials are required or requested. Rerunning resumes the same sample and skips already attempted missing sources unless BENCHMARK_RETRY_MISSING=1. The file is `.benchmark-private/fresh.json`, ignored by Git. Keep it private: it contains captions. If row-level security hides too many cases, preparation stops; do not broaden database permissions for testing.

Judge the new source cases independently, blind to model output, including title/medium, exact season, full-season versus episodes, actual speaker, whether an overall recommendation exists, and evidence. Only 25 films and 25 TV cases count toward the holdout. Must judge or document exclusions for usable primary cases. Reserve cases fill documented exclusions. Then run:

```sh
node --env-file=.env.local scripts/benchmark-verdicts.mjs compare-v5 .benchmark-private/fresh.json
```

The new result file is `.benchmark-private/fresh.json.gpt-6-luna.v5.results.json`. Results are saved incrementally and show overall and medium-specific metrics. Do not mix development and holdout cases. Review every proposed quote in transcript context after output. Old v4 reports remain readable; compare-v4 is explicitly archived to avoid mislabelling new outputs. Do not deploy based on the development replay alone. Compare with baseline on the same fresh labels, including useful coverage, wrong target/scope, wrong recommendation, and misattributed snippets. Unknown or neutral sentiment must not automatically become a negative vote; episode-only reviews must not count towards season or series scores.
