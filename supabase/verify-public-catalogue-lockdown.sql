-- Read-only permission audit; run after migration.
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled,
  has_table_privilege('anon', c.oid, 'SELECT') AS anon_read,
  has_table_privilege('authenticated', c.oid, 'SELECT') AS authenticated_read,
  has_table_privilege('anon', c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') OR
    has_any_column_privilege('anon', c.oid, 'INSERT,UPDATE,REFERENCES') AS anon_write,
  has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') OR
    has_any_column_privilege('authenticated', c.oid, 'INSERT,UPDATE,REFERENCES') AS authenticated_write,
  has_table_privilege('service_role',c.oid,'SELECT') AND
    has_table_privilege('service_role',c.oid,'INSERT') AND
    has_table_privilege('service_role',c.oid,'UPDATE') AND
    has_table_privilege('service_role',c.oid,'DELETE') AS server_crud
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('creators','movies','shows','games','editorial_pins','box_office','videos','charts','chart_entries','verdict_matchups','verdict_votes','polls','poll_options','poll_votes','user_votes')
ORDER BY c.relname;
-- Expected: RLS enabled, no public writes, server CRUD true for all 15.
-- Only catalogue/list relations have public SELECT; votes are private.
