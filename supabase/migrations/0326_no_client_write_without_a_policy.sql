-- 0326 — A CLIENT WRITE GRANT NEEDS A POLICY BEHIND IT.
--
-- scripts/ci/check_client_write_grants.sql (rule 1): `anon` / `authenticated`
-- may hold INSERT / UPDATE / DELETE on a public table only if that table has a
-- policy for that command (or FOR ALL). Supabase's default privileges grant ALL
-- on every new table, so tables written only by the server (ledgers, niche and
-- corpus research, brain notes, question asks, story passages, ...) carried
-- client write grants with nothing behind them.
--
-- Read-only prod check (11 Dec 2026): every such table has RLS ON, so those
-- writes are denied today (INSERT fails the policy check, UPDATE/DELETE touch
-- 0 rows). The three flagged views are security_invoker and written only by the
-- service role. So this changes no behaviour except the error a client gets:
-- "permission denied" instead of an RLS refusal or a silent no-op.
--
-- Derived from the policies at apply time, exactly like the check, so it covers
-- whatever tables exist on the database it runs on and keeps every grant that a
-- policy backs. service_role and postgres are untouched. Idempotent.

do $$
declare
  g record;
  n int := 0;
begin
  for g in
    select distinct rtg.table_name, rtg.grantee, rtg.privilege_type
    from information_schema.role_table_grants rtg
    where rtg.table_schema = 'public'
      and rtg.grantee in ('anon', 'authenticated')
      and rtg.privilege_type in ('INSERT', 'UPDATE', 'DELETE')
      and not exists (
        select 1 from pg_policies p
        where p.schemaname = 'public'
          and p.tablename = rtg.table_name
          and p.cmd in (rtg.privilege_type, 'ALL')
      )
  loop
    execute format('revoke %s on table public.%I from %I', g.privilege_type, g.table_name, g.grantee);
    n := n + 1;
  end loop;
  raise notice '0326: revoked % client write grant(s) with no policy behind them', n;
end
$$;
