-- 0321 — CLIENT ROLES MAY NOT TRUNCATE, REFERENCE OR TRIGGER ANY PUBLIC TABLE.
--
-- Read-only prod check (11 Dec 2026): `anon` and `authenticated` held TRUNCATE
-- on 40 of 132 public relations, and REFERENCES + TRIGGER on 68 / 75. They come
-- from Supabase's default privileges (`arwdDxtm` for anon and authenticated on
-- every new table owned by postgres / supabase_admin).
--
-- RLS does not apply to TRUNCATE. Neither role can log in and PostgREST never
-- issues TRUNCATE, so no exploit path through the API is known today. But the
-- grant is a loaded gun for any future SECURITY INVOKER function with dynamic
-- SQL. Clients only ever need SELECT / INSERT / UPDATE / DELETE, behind RLS.
-- service_role and postgres are untouched.

do $$
declare
  r record;
begin
  for r in
    select c.oid::regclass as rel
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
  loop
    execute format('revoke truncate, references, trigger on table %s from anon, authenticated', r.rel);
  end loop;
end
$$;

-- New tables must not get them back. Migrations run as postgres, so that
-- default matters most; supabase_admin's needs membership and is skipped
-- quietly where the migration role does not have it.
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger on tables from anon, authenticated;

do $$
begin
  execute 'alter default privileges for role supabase_admin in schema public '
       || 'revoke truncate, references, trigger on tables from anon, authenticated';
exception when insufficient_privilege then
  raise notice '0321: no rights over supabase_admin default privileges; skipped (tables made by migrations are owned by postgres)';
end
$$;
