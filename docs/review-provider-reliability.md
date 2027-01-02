# Scheduled review reliability — 2 January 2027

The previous Dune probe showed inconsistent caption availability (a previously
successful source received a 404) and an unavailable independent verifier.
Neither is a critic's verdict.

## Changes
- Scheduled verification reuses the existing private on-disk caption cache,
  only after current YouTube metadata confirms the exact creator and video.
  Valid English captions can be reused for up to seven days. The original
  scheduled retrieval budget and optional native fallback remain in force
  on cache misses. It does not cache provider failures, AI decisions or
  credentials, and cannot skip the identity, target or independent-verifier
  checks. Cache files stay out of Git, on the server, with restricted file
  permissions. The isolated local worker now passes the actual private project
  directory through its process environment instead of a symlink that the
  cache correctly rejects. Best-effort cleanup on writes removes expired entries and
  limits the cache to 256 caption entries; no background expiry guarantee
  when no new cache write occurs. If storage is unavailable, fetch normally.
- Private scheduled-run metrics include cache hits; previous log records
  remain compatible.
- Classification, extraction and verification now distinguish access/quota,
  provider/network/timeout, rejected request, refusal, incomplete output and
  invalid response. Only machine-readable reason codes are exposed, never
  provider response bodies or API credentials. Provider-wide or unknown
  errors stop the bounded batch; individual refused, incomplete or invalid
  responses retain the existing persistent retry budget without stopping
  unrelated sources. Neither is interpreted as a negative review or a real
  independent verifier disagreement. No extra automatic model call is added.
- No model, prompts, rating policy, score eligibility or database migration
  changed. The exact-evidence recovery experiment remains diagnostic only.

Tests cover scripted provider failures, a true verification disagreement,
private cache reuse through provider failure, expiry, creator mismatch,
cache tampering and retention. These are deterministic tests, not a fresh
live provider run or independent model-accuracy benchmark. The Mac's worker
must run the updated branch before the change takes effect.

Remaining reliability work: catalogue lookup currently collapses some
operational failures into ambiguous matches; distinguish full catalogue
search completion from incomplete provider responses before editorial holds.
