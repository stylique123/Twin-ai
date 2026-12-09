-- Weekly staging cleanup. STAGING ONLY (otgzjsagybpgtwweuptj).
-- The workflow refuses any URL that is not staging; this file checks again
-- from inside the database before it deletes anything.
\set ON_ERROR_STOP on
set statement_timeout = 0;
set lock_timeout = '30s';

-- Inner check: the workflow passes the project ref it verified in the URL.
-- Anything other than staging stops here (division by zero + ON_ERROR_STOP).
select 1 / (case when :'target_ref' = 'otgzjsagybpgtwweuptj' then 1 else 0 end) as staging_only;

-- 1. Old edit_projects with NO edit_plans. Projects with a plan are protected
--    and are never selected. The delete cascades their events, director rows,
--    review rows and render rows (those guards allow cascade deletes).
--    media_assets are NOT touched: each delete queues a purge_media job.
--    Up to 5000 per run, oldest first; each row on its own so one refusal
--    cannot stop the run.
do $$
declare
  r record;
  n_ok int := 0;
  n_skip int := 0;
begin
  for r in
    select p.id
      from public.edit_projects p
     where p.created_at < now() - interval '14 days'
       and not exists (select 1 from public.edit_plans ep where ep.edit_project_id = p.id)
     order by p.created_at
     limit 5000
  loop
    begin
      delete from public.edit_projects where id = r.id;
      n_ok := n_ok + 1;
    exception when others then
      n_skip := n_skip + 1;
      raise notice 'skipped edit_project %: %', r.id, sqlerrm;
    end;
  end loop;
  raise notice 'cleanup: deleted % edit_projects, skipped %', n_ok, n_skip;
end $$;
