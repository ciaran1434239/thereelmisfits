# Locked source comparison 02 (2026-12-31)

Four previously unseen sources were captured and hashed before preliminary AI source adjudication, then evaluated using the guarded and experimental scoped paths pinned to production commit 7d9a1b1. All four hashes matched. This is diagnostic, not independently human-labelled gold or a model-switch decision. The sample is small and contains no definitive negative verdicts. No scores or database rows were changed.

| Source target | Source-only preliminary judgment | Guarded | Scoped |
| --- | --- | --- | --- |
| Mickey 17 | Recommend | Unverified identity evidence | Verified recommend |
| Undertone | Qualified recommend | Unverified identity evidence | Unverified identity evidence |
| IT: Welcome to Derry | Recommend, season 1 only | Invalid scope | Exact season not established |
| Wolf's Rain | Uncertain review scope | Unverified identity evidence | Unknown scope, held |

Run: https://github.com/ciaran1434239/thereelmisfits/actions/runs/52995721856 . Raw captions and evidence remain outside the repository. No API credentials or database credentials appear in the report.

Mickey 17 produced a verified directional verdict but no publishable snippet; the optional quote must not be invented.

## Candidate-only changes

- Exact ordinal season phrases (first through twelfth season) count as explicit season markers. They are not guesses from an episode number, a premiere, or the database. Existing scope conflict, partial season and independent verification guards still apply.
- The existing single source-only literal-evidence retry also covers unverified identity evidence in the rematch/refinement path. The identity, medium, year, scope, season, episode, status and verdict must not change; all literal evidence and catalogue/verifier checks must pass. No extra retry for an unclear verdict. No automatic release of previously held records.

Tests exercise wrong season, partial season, missing exact evidence, series-wide mismatch, repeat fabrication and changed identity. These cases are tuning evidence from now on; use fresh sources, including negative reviews, for the next unbiased comparison. The post-fix live model outcome has not yet been measured.
