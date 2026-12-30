# Review engine v4 candidate (not active in production)

The 50-case v3 challenge set contained 33 eligible reviews. GPT-4o mini correctly accepted 12; GPT-6 Luna correctly accepted 18. Luna accepted no ineligible reviews but 15 eligible cases were held. The same candidate model now runs the experimental v4 policies against the identical source set; the original benchmark results remain immutable.

## Candidate policy

- Keep exact sequel, release-version, creator, media-type and season checks. Allow an optional leading article in catalogue matching, only if the resulting candidate is unique. Never pick by popularity.
- A TV season number must match the source, catalogue season date and stored season. Require the reviewed full season/series, not a few episodes. Season-year evidence refers to the season, not the show's premiere. Multi-title and genuinely partial reviews are still held.
- Allow a single full review inside a programme with incidental chat, but require independent confirmation of the reviewed subject, speaker and quotation. Promotional excerpts and separately reviewed multiple titles must not count as one vote.
- Recognize literal spoken rating words. A midpoint requires a distinct explicit overall verdict. Named rating policies remain in force.
- Retry certain recoverable failures once, from the original source without the benchmark's expected label. Do not retry hard catalogue mismatches or shop for the opposite verdict.
- Recover a short verbatim excerpt from overall verdict evidence only if a verifier confirms it in context; do not make a quote mandatory for a valid vote.

## Read-only experiment

From the repository, use the same validated benchmark JSON used for v3:

```sh
node --env-file=.env.local scripts/benchmark-verdicts.mjs compare-v4 /path/to/benchmark-final.json
```

By default this runs GPT-6 Luna only (50 evaluations, with bounded retries/quote verification). It checkpoints to a separate private file ending `.gpt-6-luna.v4.results.json`. It never uses the production database, modifies the baseline results, or needs new captions. Use the same command to resume. Keep transcripts/results out of Git. A complete run can incur API fees.

Compare the new result to the original Luna results by case ID: useful coverage, correct-published precision, unsafe publications, wrong target, and quote quality. Review all quotes blind and in context. The 50 labels are AI-assisted and the cases have already informed this iteration. Before switching production, validate fresh independent cases (including TV and ambiguous remakes) and spot-check labels with a human. Do not claim population accuracy from this small challenge set.

TV UI and ingestion still require a separate release decision: show/season scores should not pool unrelated seasons; partial-season content needs separate labelled treatment if ever supported. Do not bulk rescore or rematch until the candidate is approved.
