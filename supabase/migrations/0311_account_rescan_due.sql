-- LEARNING LOOPS L3 (owner brief, 2026-12-10): READ A CREATOR'S ACCOUNT AGAIN.
--
-- ⚠️ MEASURED IN PRODUCTION, 2026-12-10 (read-only):
--   * Last caption/transcript knowledge: 30 Sep. Nothing ever re-reads a
--     ready voice, so a creator's knowledge stops at the day she joined.
--   * October's scans wrote 0 knowledge: 4 real scans on 26 Oct were refused
--     by Gemini (429 RESOURCE_EXHAUSTED, failure_class 'billing'). A quota
--     refusal is not retried by the job (it would hit the same wall), and
--     nothing came back for them later.
--   * The 5 voices made in the last 30 days are all fictional panel accounts
--     (app_metadata.twin_test_account). Their scans are skipped on purpose:
--     their handles are invented. This function never picks them.
--
-- Read-only: picks who is due; the worker (accountRescan.ts) queues the scans.
create or replace function public.account_rescan_due(p_limit integer default 3)
returns table (brand_voice_id uuid, owner_id uuid, handle text, platform text, reason text)
language sql stable security definer set search_path = public as $$
  with real_voice as (
    select v.id, v.owner_id, v.handle, v.platform, v.status, v.created_at
      from public.brand_voices v
      join auth.users u on u.id = v.owner_id
     where coalesce(u.raw_app_meta_data->>'twin_test_account', '') = ''
       and v.handle is not null and btrim(v.handle) <> ''
       and v.platform in ('tiktok', 'youtube', 'instagram')
       and v.status in ('ready', 'failed')
  ),
  scans as (
    select (j.payload->>'brand_voice_id')::uuid as voice_id,
           max(j.created_at) as last_at,
           bool_or(j.status in ('queued', 'running')) as open_now,
           count(*) filter (where j.created_at > now() - interval '30 days'
                              and j.payload->>'reason' = 'quota_retry') as retries_30d
      from public.jobs j
     where j.type in ('scrape_dna', 'build_dna')
       and j.payload ? 'brand_voice_id'
     group by 1
  ),
  last_scan as (
    select distinct on ((j.payload->>'brand_voice_id')::uuid)
           (j.payload->>'brand_voice_id')::uuid as voice_id,
           j.created_at,
           coalesce(j.result->>'failure_class', '') as failure_class,
           coalesce((j.result->>'ok')::boolean, true) as ok
      from public.jobs j
     where j.type = 'scrape_dna' and j.payload ? 'brand_voice_id' and j.status = 'done'
     order by (j.payload->>'brand_voice_id')::uuid, j.created_at desc
  ),
  due as (
    select v.id, v.owner_id, v.handle, v.platform,
           case
             -- a scan the model refused for quota: once a day, 3 times a month at most
             when ls.ok = false and ls.failure_class in ('billing', 'rate_limited')
                  and ls.created_at < now() - interval '24 hours'
                  and coalesce(s.retries_30d, 0) < 3 then 'quota_retry'
             -- a ready voice not read for 30 days
             when v.status = 'ready'
                  and coalesce(s.last_at, v.created_at) < now() - interval '30 days' then 'monthly'
           end as reason,
           coalesce(s.last_at, v.created_at) as last_at
      from real_voice v
      left join scans s on s.voice_id = v.id
      left join last_scan ls on ls.voice_id = v.id
     where not coalesce(s.open_now, false)
  )
  select id, owner_id, handle, platform, reason
    from due
   where reason is not null
   order by (reason = 'quota_retry') desc, last_at asc
   limit greatest(1, least(p_limit, 20));
$$;
revoke all on function public.account_rescan_due(integer) from public, anon, authenticated;
grant execute on function public.account_rescan_due(integer) to service_role;
