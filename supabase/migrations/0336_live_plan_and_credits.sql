-- Live plan + credits: let the signed-in user's own profile and subscription
-- rows stream to the app over Realtime, so a payment, a plan change, a refill or
-- a credit spend shows on every screen (Home videos-left, Settings plan card,
-- sidebar) with no reload. RLS still applies: a user only receives their own row
-- (profiles: own row; subscriptions: subscriptions_owner_read).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles') then
      alter publication supabase_realtime add table public.profiles;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'subscriptions') then
      alter publication supabase_realtime add table public.subscriptions;
    end if;
  end if;
end $$;
