# Catalogue pilot retry and operational review inspection

## Results

The existing 24-row V6.1 pilot was retried only for its ten missing caption records. Eight captions recovered. Outcomes: 4 verified (all agree with stored legacy verdict; 4 movies), 18 held, 2 missing, 0 processing errors. Remaining missing reasons: HTTP 404 and timeout after two attempts. Of the held records, six report episode/partial-season/multiple/unknown scope; the other 12 require title/identity, verdict, source-type or attribution investigation. These are not 18 demonstrated incorrect verdicts. The report's four agreements do not establish independently measured precision.

## Candidate V6.2 inspection

The current production scoring pipeline, quality status and data are unchanged. The local-only experimental inspector reuses V6's candidate adjudication, V6.1 commentary gate, and an additional bounded recovery for copied identity evidence. If a valid model review identification contains an unsupported textual excerpt, but its exact title is present in a review-labelled video title, the exact source title may supply identity evidence. Never repair a season/medium contradiction, invent a target, or infer a verdict from the title. All identity, catalogue, exact stored-target, version, scope and independent transcript-verification gates remain. TV scope mismatches remain withheld. This rescue is unit-tested but not yet measured on a separate real sample.

In development on localhost, Review Library > search a video > Inspect > Inspect with Luna. This performs one read-only evaluation and exposes the model's proposed title/scope, exact source-evidence availability, catalogue result, proposed binary verdict, source-matched verdict excerpt if available, and latest independent verification checks. A held report is not a decision to delete or alter a record. Unsupported model text is not presented as a transcript quote. The existing baseline audit button and normal verification retain their earlier behavior. Candidate inspection is rejected on production, non-loopback hosts, batch requests or write-mode requests; this local development feature is not a replacement for a secure production admin authentication policy.

No more full benchmark preparation is required to inspect individual cases. Keep working towards neutral-review representation and independently validated episode, season and series identities before any broad catalogue migration.
