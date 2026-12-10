-- LEARNING LOOPS L5 (owner brief, 2026-12-10): REFRESH REDDIT WEEKLY FOR EVERY
-- ACTIVE NICHE.
--
-- ⚠️ MEASURED IN PRODUCTION, 2026-12-10 (read-only): niche_reddit holds 52
-- rows, all from 11–12 Oct. It stopped because the worker switch
-- NICHE_REDDIT_ENABLED has been off since 15 Oct; its refresh was then set to
-- 30 days (23 Oct). Today's brief: weekly, and only for ACTIVE niches.
--
-- ⚖️ "ACTIVE" = the niche of a ready voice whose owner made a script in the last
-- 30 days (13 niches today). Reddit research is about the niche's audience,
-- never about a creator: nothing here reads or stores her facts.
--
-- The key is the same as worker nicheKey(): lower case, non-alphanumerics to
-- one space, trimmed, 80 characters.
create or replace function public.niche_reddit_due(p_ttl_days integer default 7)
returns table (niche_key text, sub_niche text, niche text)
language sql stable security definer set search_path = public as $$
  with active as (
    select distinct on (kk.k) kk.k,
           coalesce(nullif(btrim(v.profile->>'sub_niche'), ''), v.profile->>'niche') as sub,
           v.profile->>'niche' as niche
      from public.brand_voices v,
           lateral (select left(btrim(regexp_replace(lower(coalesce(nullif(btrim(v.profile->>'sub_niche'), ''), v.profile->>'niche', '')), '[^a-z0-9]+', ' ', 'g')), 80) as k) kk
     where v.status = 'ready' and v.profile is not null and kk.k <> ''
       and exists (select 1 from public.generations g
                    where g.user_id = v.owner_id and g.created_at > now() - interval '30 days')
  )
  select a.k, a.sub, a.niche
    from active a
    left join public.niche_reddit r on r.niche_key = a.k
   where r.niche_key is null or r.researched_at < now() - make_interval(days => greatest(1, p_ttl_days))
   order by (r.niche_key is null) desc, r.researched_at nulls first
   limit 1;
$$;
revoke all on function public.niche_reddit_due(integer) from public, anon, authenticated;
grant execute on function public.niche_reddit_due(integer) to service_role;
