# Offline source coverage

Use Node 22.18+ or 24.2+ with native TypeScript support. Keep inputs outside
the checkout. Run once per engine with the same discovery list and labels.

    node scripts/source-coverage.mjs < /private/path/cohort.json

The command accepts up to 2 MiB of JSON on stdin. It prints aggregate counts
only. It does no discovery, fetching, scoring, ingestion or publishing.

Synthetic example with an episode and one entirely unobserved source

```json
{
  "discovered": ["00000000001", "00000000002"],
  "engine": "trial",
  "observations": [
    {
      "youtube_video_id": "00000000001",
      "episode_number": 2,
      "eligibility": "eligible",
      "identity": "matched",
      "scope": "matched",
      "transcript": "missing"
    }
  ],
  "labels": []
}
```

Freeze up to 500 unique video IDs before filtering for review status, title,
episode, captions or outcome. Join one observation per ID when available.
A pending-only export cannot measure discovery coverage. Record these fields
from separate stage evidence for the selected engine. Leave unknowns absent.

- eligibility — eligible or ineligible
- identity — matched, unmatched or ambiguous for creator and title
- scope — matched, mismatch or ambiguous for medium, season and episode
- transcript — available, missing, blocked or error

Use the benchmark's `outputs[engine]` shape with simulated `published`,
boolean `recommend`, optional `quote`, `verbatim` and `error`. Held and failed
outputs count separately. Quote counts concern simulated publications only.
Use `quoteJudgments[engine]` for accurate, misleading or unverifiable context.
A verbatim quote can still be misleading.

Optional labels are separate objects with `youtube_video_id`, `judged: true`,
`independent: true` and boolean `recommend`. Supply only blind human judgments
for the intended review target. Independence is a caller attestation. Never
derive labels from stored scores or model predictions. Omit undecided cases.

Each polarity's sources include every such label, even without an observation.
Covered counts require eligibility, matched identity and scope, available text
and a binary simulated publication. Agreement and disagreement partition
covered cases. Raw verdict counts include predictions even on failed matches.
Zero labeled sources means coverage is unknown. These counts cannot establish
population accuracy or discover sources missing from the input list.
