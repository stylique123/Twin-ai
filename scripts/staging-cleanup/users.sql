-- ONE BATCH of the weekly test-user clean-up. STAGING ONLY (otgzjsagybpgtwweuptj).
-- The workflow calls this file in a loop with a sleep between calls, so each
-- batch is its own short transaction and staging is never locked for long.
--
-- Who: auth.users whose email ends in '@staging.test' (FIXTURE_DOMAIN in
-- scripts/staging-integration/fixtureIdentity.mjs — the marker the harness
-- stamps on every fixture and that must never be given to a real account),
-- created more than :max_age_days ago.
--
-- How: one user at a time inside its own sub-transaction. The account delete
-- cascades to the user's rows. Where an append-only table refuses the cascade
-- (see the header of scripts/staging-integration/purge-fixtures.sql: those
-- guards are deliberate and are NOT weakened here), that one user rolls back
-- and is counted as skipped; the batch carries on.
--
-- purge_media: every media_asset that goes queues one purge_media job
-- (0099 trigger). Two caps stop a flood:
--   :purge_budget   jobs this batch may still queue (the workflow passes the
--                   per-run budget minus what earlier batches used)
--   :purge_backlog  if this many purge_media jobs are already queued, users
--                   who still own media are left for a later week
-- A user whose media would push past the budget is left for later.
--
-- Input variables: target_ref, max_age_days, batch_size, purge_budget,
-- purge_backlog, after_created (timestamptz cursor), after_id (uuid cursor).
-- Output: one line "deleted|skipped|purges_queued|last_created|last_id".
\set ON_ERROR_STOP on
\set QUIET on
set statement_timeout = '5min';
set lock_timeout = '10s';

-- Inner check, the same as cleanup.sql: anything but staging stops here.
select 1 / (case when :'target_ref' = 'otgzjsagybpgtwweuptj' then 1 else 0 end) as staging_only \g /dev/null

select set_config('cleanup.max_age_days', :'max_age_days', false),
       set_config('cleanup.batch_size', :'batch_size', false),
       set_config('cleanup.purge_budget', :'purge_budget', false),
       set_config('cleanup.purge_backlog', :'purge_backlog', false),
       set_config('cleanup.after_created', :'after_created', false),
       set_config('cleanup.after_id', :'after_id', false) \g /dev/null

-- psql does not substitute :vars inside a dollar-quoted DO body, so they
-- travel as session settings.
create temp table batch_result (
  deleted int, skipped int, purges int, last_created timestamptz, last_id uuid);

do $$
declare
  r record;
  n_del int := 0;
  n_skip int := 0;
  n_purge int := 0;
  budget int := greatest(current_setting('cleanup.purge_budget')::int, 0);
  backlog int;
  media int;
  last_c timestamptz := current_setting('cleanup.after_created')::timestamptz;
  last_i uuid := current_setting('cleanup.after_id')::uuid;
begin
  select count(*) into backlog
    from public.jobs where type = 'purge_media' and status = 'queued';

  for r in
    select u.id, u.created_at
      from auth.users u
     where u.email like '%@staging.test'
       and u.created_at < now() - (current_setting('cleanup.max_age_days') || ' days')::interval
       and (u.created_at, u.id) > (last_c, last_i)
     order by u.created_at, u.id
     limit current_setting('cleanup.batch_size')::int
  loop
    last_c := r.created_at;
    last_i := r.id;

    select count(*) into media
      from public.media_assets m
     where m.owner_id = r.id and m.bucket is not null and m.storage_path is not null;

    if media > 0 and (backlog + n_purge >= current_setting('cleanup.purge_backlog')::int or n_purge + media > budget) then
      n_skip := n_skip + 1;
      continue;
    end if;

    begin
      -- Rows with no foreign key to auth.users are not reached by the cascade.
      -- Queued purge jobs are kept (they own bytes) and only lose their owner.
      update public.jobs set owner_id = null where owner_id = r.id and type = 'purge_media';
      delete from public.jobs        where owner_id = r.id;
      delete from public.rate_events where user_id  = r.id;
      delete from public.ops_events  where user_id  = r.id;
      delete from auth.users where id = r.id;
      n_del := n_del + 1;
      n_purge := n_purge + media;
    exception when others then
      n_skip := n_skip + 1;
    end;
  end loop;

  insert into batch_result values (n_del, n_skip, n_purge, last_c, last_i);
end $$;

\pset format unaligned
\pset tuples_only on
\pset fieldsep '|'
select deleted, skipped, purges,
       to_char(last_created at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), last_id
  from batch_result;
