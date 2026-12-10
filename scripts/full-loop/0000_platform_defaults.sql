-- FULL-LOOP ONLY (never a migration; copied in front of the real migrations in
-- the throwaway build). Hosted Supabase projects created before 2026 carry
-- these default privileges, and every grant/revoke migration in this repo was
-- written against them: production grants service_role every table and
-- anon/authenticated ALL until a migration revokes it. Newer local images no
-- longer do, which left service_role unable to read `profiles` in the fresh
-- copy. Restore the platform baseline so the copy matches production.
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
