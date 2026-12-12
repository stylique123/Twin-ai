-- LEARNING LOOPS L5 FIX (11 Dec): A FAILED REDDIT RUN MUST RETRY, NOT WAIT A WEEK.
--
-- ⚠️ MEASURED IN PRODUCTION, 2026-12-11 05:30Z (read-only): every active niche
-- was stamped between 23:27Z and 01:26Z with a failure ("apify refused:
-- daily_limit" x11, "This operation was aborted", "apify ... returned 400").
-- niche_reddit_due (0312) treated any stamped row as fresh for 7 days, so
-- nothing was due again until ~17 Dec.
--
-- Rule now:
--   * failure is null                         -> fresh for p_ttl_days (7)
--   * 'no items' / 'only N threads'           -> a real empty answer: 7 days
--   * any other failure (refused, aborted, HTTP error, crash)
--                                             -> due again after 12 hours
-- The stuck niches become due by themselves 12 h after their failed stamp:
-- no row is changed or deleted here (function only). A failure stamp never
-- clears earlier items, so the writer keeps the last good items meanwhile.
-- Same body and grants as 0312 otherwise. Mirrored in worker nicheReddit.ts
-- (redditDue) for the fallback picker.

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
   where r.niche_key is null
      or r.researched_at < now() - case
           when r.failure is null or r.failure = 'no items' or r.failure ~ '^only [0-9]+ threads$'
             then make_interval(days => greatest(1, p_ttl_days))
           else interval '12 hours'
         end
   order by (r.niche_key is null) desc, r.researched_at nulls first
   limit 1;
$$;
revoke all on function public.niche_reddit_due(integer) from public, anon, authenticated;
grant execute on function public.niche_reddit_due(integer) to service_role;
