# Review engine V6.1 pilot (local and read-only)

## Regression findings

Against the same 50 AI-assisted reference judgments, V6 correctly accepted 15 of 26 eligible cases (57.7% coverage), 15 of 16 accepted cases (93.75% precision), with no wrong binary verdict on eligible sources, no wrong-target accept, and no processing errors. It fixed the previous neutral and TV season false positives; the remaining false positive was a plot-ending discussion, not a dedicated review. There were 15 word-matched quotes, including one in the false positive. Captions alone do not prove speaker attribution.

The V6.1 wrapper holds explicit ending/post-credit/final-scene analysis titles without a review label. It does NOT hold reviews merely because they contain spoilers. Applying this single check retrospectively to saved V6 outputs holds only the remaining false positive: 15/15 correct accepted, 15/26 eligible recovered, 14 word-matched quotes. This is a regression replay, not an independent estimate of real-world precision. Review videos with unusually worded titles might still be held, and other kinds of commentary can still slip through.

V6 remains unchanged to preserve benchmark reproducibility. V6.1 is not used by sync, backfill, public scores, or the admin verification button.

## Next step: real catalogue pilot

From the repository directory, on Node 24, with the existing .env.local and .benchmark-private/fresh-judged.json:

```sh
node --env-file=.env.local scripts/review-pilot.mjs
```

The script selects up to 12 recent film and 12 recent TV review records, alternating channels within each medium and excluding the previously prepared samples. It uses only the existing anon Supabase key to read, never writes any database records, and makes at most 24 source/AI evaluations (bounded retries within the evaluator). It compares V6.1 proposals with existing stored verdicts without treating those verdicts as truth. It records missing captions and errors separately, proposed targets/season, verdicts, snippets and short surrounding transcript excerpts when available. It saves results incrementally to .benchmark-private/review-pilot-v6.1.json; rerun to resume. No new sample preparation or manual judging is required to produce the report. API requests use existing credits; no credential is included in the output.

This is a capped operational pilot, not a replacement for independently checking the source videos. A held existing review is not necessarily wrong. Check changed verdicts, supported source evidence, title/season and quote attribution before any corrective action. No automatic remapping, publication, deletion, or bulk overwrite. If the anon key cannot read the selected rows, stop rather than loosening RLS. If there are insufficient unseen recent cases, the pilot may be smaller than 24.

The long-term approach is human review of disagreements and staged adoption, with neutral and episodic reviews separately represented, not repeated benchmark tuning or forcing every video into a binary vote.
