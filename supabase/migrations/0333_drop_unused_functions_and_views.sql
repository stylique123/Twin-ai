-- Clean-up (deep audit N21, N24, N18; owner approved fixing all leftovers, 12 Dec).
-- Drops SQL functions and views that nothing calls or reads: no .rpc(), trigger,
-- cron, view or SQL caller in the repo or on prod (prod read-only check 13 Dec:
-- 0 callers, 0 calls in pg_stat_user_functions, 0 dependents). No table, column
-- or row is touched.
--
-- Kept on purpose:
--   editor_recording_script_sha256  the gate-d DB-test proves the TS and SQL
--                                   script hashes agree with it.
--   data_deletion_overdue           privacy chain (0296/0316), held for legal.
--   brain_brief_scoped              live (brain_brief below is the old unscoped one).

-- N21: functions with no caller.
drop function if exists public.admin_grant_credits(uuid, uuid, integer, text);
drop function if exists public.admin_log(uuid, text, uuid, jsonb);
drop function if exists public.enqueue_stale_knowledge_remine(integer, integer); -- replaced by the remine sweep
drop function if exists public.brain_nearest(vector, text, text, text, integer);
drop function if exists public.brain_brief(vector, double precision, integer);
drop function if exists public.decide_mention(uuid, boolean);                    -- sweeps removed 11 Dec
drop function if exists public.mentions_due(integer);
drop function if exists public.decide_shift(uuid, boolean);
drop function if exists public.shifts_due(integer);
drop function if exists public.learning_loops_weekly(integer);

-- N24: cost views nobody reads.
drop view if exists public.apify_cycle_report;
drop view if exists public.apify_cost_report;
drop view if exists public.ai_cost_by_day;
drop view if exists public.ai_cost_by_stage_worker;

-- N18: build_dna (the old Apify-in-edge scan) is gone; start-dna only queues the
-- worker's scrape_dna. The reaper keeps its voice half (manual voices and voices
-- whose scan job is gone still get failed after 10 minutes) and drops the
-- build_dna job half. The reap-stuck-dna cron stays: it runs this function.
create or replace function public.reap_stuck_dna_builds(p_timeout_secs integer default 600)
returns integer
language plpgsql
security definer set search_path = public
as $$
declare n integer;
begin
  with stale as (
    update public.brand_voices bv
       set status = 'failed',
           error  = 'Your voice scan took too long to finish. Try again, or set up your voice manually.',
           updated_at = now()
     where bv.status = 'building'
       and bv.updated_at < now() - make_interval(secs => p_timeout_secs)
       and not exists (
         select 1 from public.jobs j
          where j.type = 'scrape_dna'
            and j.status in ('queued', 'running')
            and j.payload ->> 'brand_voice_id' = bv.id::text
       )
    returning bv.id
  )
  select count(*) into n from stale;
  return n;
end;
$$;
revoke all on function public.reap_stuck_dna_builds(integer) from public, anon, authenticated;
grant execute on function public.reap_stuck_dna_builds(integer) to service_role;
