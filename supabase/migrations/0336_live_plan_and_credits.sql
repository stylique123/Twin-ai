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

-- Paid top-up packs: add credits atomically (never a read-then-write, so two
-- packs landing together cannot lose one) and log it. Only the billing webhook
-- (service role) may call this; the webhook's idempotency gate stops a replay.
create or replace function public.grant_topup_credits(p_user uuid, p_amount integer, p_reason text)
returns integer
language plpgsql
security definer set search_path = public
as $$
declare remaining integer;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  update public.profiles set credits = credits + p_amount where id = p_user returning credits into remaining;
  if remaining is null then raise exception 'NO_SUCH_USER'; end if;
  insert into public.credit_events (user_id, delta, reason) values (p_user, p_amount, 'topup:' || coalesce(p_reason, 'pack'));
  return remaining;
end;
$$;
revoke all on function public.grant_topup_credits(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.grant_topup_credits(uuid, integer, text) to service_role;
