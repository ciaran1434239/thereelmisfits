# Review engine V7 (candidate, read-only) and security handover

## Why another scope candidate

The active publishing engine remains V3 / GPT-4o mini. Existing candidate comparisons and V6.2 inspection are unchanged. The V7 scope preview uses the existing structured-output transport, defaults to the previously tested candidate model (gpt-6-luna), and separates explicit neutral judgments from unclear ones. The model can be overridden with REVIEW_SCOPE_MODEL. It does not write reviews, change scores, send full captions to the browser or auto-promote a result.

The new workflow is Admin > Review desk > TV recovery preview > Preview 3 TV reviews. Each click consumes at most three source evaluations, one request at a time; the next batch resumes at the last returned ID while the panel stays mounted. For a single source, Admin > Review Library > Inspect > Preview exact scope & mixed verdict. There is no benchmark-file export/import. Real source checks do consume caption/OpenAI API credits.

The full caption, title/description and thumbnail are considered; positive classification needs two agreeing AI passes, exact literal evidence, independently verified critic attribution and a matching catalogue identity. A numbered episode needs literal paired season and episode evidence, not an assumed season. TMDB must return that exact episode and its own air date. Multi-episode videos, conflicting numbers or uncertain edition remain withheld. Explicit neutral/midpoint/borderline judgments are distinct from unknown/no verdict or panel disagreement. A missing quote is not a failed verdict. A same-show scope correction is a proposed repair only, and a different production is a mismatch to investigate, not an automatic reassignment.

Unit tests exercise synthetic cases and mocked model and TMDB responses. They do not measure actual AI accuracy. Before any publishing switch, check a real pilot of independent source judgments across mixed/neutral, episode, full-season, wrong production, and ordinary movie reviews. Compare accepted accuracy and coverage. Do not mark model agreement as gold truth. No request in this preview writes to the catalogue.

## Security handover

The connected database was inspected: reviews, shows, movies, creators, games, editorial_pins and box_office had RLS disabled; anon and authenticated roles had broad grants. Additional existing public-write policies exist on videos and verdict_matchups. This makes database-level protection a launch blocker even if Next.js routes are protected.

Code is prepared:
1. Middleware restricts admin pages, admin APIs, imports, backfill, and debug endpoints to the local development workflow or a verified Auth user whose UUID is explicitly allowlisted via REEL_ADMIN_USER_IDS in production. Cross-origin administrative API requests are blocked, including legacy GET-based mutations. No public production fallback. A development server is not safe to expose publicly.
2. Admin routes, review persistence, and automated imports use a separate server-only Supabase client. The old anon key is a development-only transition fallback, not a production option. Server-only service credentials never use NEXT_PUBLIC_.
3. Public review reads no longer select every column; quality_audit and is_manual_override are deliberately excluded.
4. Supabase permission migration is staged as `supabase/prepare-catalogue-security.sql` but deliberately NOT applied. Do not apply it until the server key is confirmed locally and any deployment/scheduled tasks are configured, or the old import workflow will stop working. It enables RLS, restricts public content writes, limits reviews to public columns/statuses, and allows only published lists. It does not delete data.

Owner setup on the Mac:
- Obtain the secret/server key in Supabase dashboard > Project Settings > API Keys (legacy service_role or the current secret key). Add `SUPABASE_SERVICE_ROLE_KEY=...` to the ignored .env.local file. Do NOT paste the key in chat or commit it.
- Restart Next. Admin > Other tools > Database security > Check server key. The server checks privileged access without returning any key or user data.
- Report only the status message. Test existing admin reads and an appropriate approved non-destructive import. Then apply the staged migration via the connected project, with actual pre/post count and policy verification. Recheck public movie/TV pages, charts, admin queue and private audit exclusion. No need for the user to run raw SQL manually.
- Before a production deploy, configure both the server secret and `REEL_ADMIN_USER_IDS` (comma-separated actual Supabase Auth UUIDs; not an email or user-editable metadata). Existing scheduled calls to legacy sync endpoints require an authenticated administrative mechanism; none is silently authorized.

Remaining launch work: actual DB migration and verification, restrict/storage audit of other assets, anonymous audience vote handling, confirmed production deployment/Auth access test. This patch is a server-boundary improvement, not a claim that the live database is already locked down. Do not publish a public URL until database permissions have been verified.
