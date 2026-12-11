-- 0316 — "DELETE MY DATA" MUST BE ABLE TO DELETE IT.
--
-- 0296's process_data_deletion deletes, table by table, every public row keyed
-- to the user (owner_id / user_id) in ONE transaction. Eight guard triggers
-- refuse that delete, so the first one raised, everything rolled back and the
-- request ended 'failed' — for any user with an edit, a director call, an
-- analysis, a capture row, a lineage record or a post reading. Three of them
-- (edit_plans, edit_outputs, the creative-lineage tables) refuse even a parent
-- cascade, so deleting the login could not do it either.
--
-- ONE SANCTIONED ERASURE PATH, nothing else loosened:
--   process_data_deletion sets the transaction-local flag `twin.erasure`;
--   each guard lets a DELETE through only when that flag is on AND the
--   statement runs as the database owner (the definer function), which no
--   client role can become. UPDATE rules, client deletes and every other
--   refusal are byte-for-byte what they were.
--
-- ORDER: apply after 0296 (which creates data_deletion_requests). Tested on the
-- full-loop fresh copy: every one of 78 owner tables seeded, deletion ends
-- done, nothing of hers left outside the retained tables, guards still refuse
-- a client or service-role delete. The storage purge jobs her deletion queues
-- are kept, with no owner, so her files are removed too.

create or replace function public.erasure_in_progress()
returns boolean language sql stable set search_path to 'pg_catalog', 'public' as $$
  select coalesce(current_setting('twin.erasure', true), '') = 'on'
     and current_user in ('postgres', 'supabase_admin')
$$;
-- Callable by every role on purpose: the guards below run as whoever issued
-- the statement (service role on a retention cascade, for one), and the answer
-- is a harmless boolean. It is true only for the database owner.

CREATE OR REPLACE FUNCTION public.creative_lineage_is_append_only()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if tg_op = 'DELETE' and public.erasure_in_progress() then return old; end if;
  raise exception
    'creative_lineage_append_only: % on %.% is refused; this record is hashed and cited '
    'downstream, so a change creates a NEW row (contract §6)',
    tg_op, tg_table_schema, tg_table_name
    using errcode = 'raise_exception';
end;
$function$;

CREATE OR REPLACE FUNCTION public.edit_director_calls_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if tg_op = 'DELETE' and public.erasure_in_progress() then return old; end if;
  if tg_op = 'UPDATE' then
    if old.state in ('succeeded','failed','unknown') then
      raise exception 'edit_director_calls: state % is terminal and immutable', old.state;
    end if;
    if not (
      old.state = new.state or
      (old.state = 'started'  and new.state in ('received','failed','unknown')) or
      (old.state = 'received' and new.state in ('succeeded','failed','unknown'))
    ) then
      raise exception 'edit_director_calls: illegal transition % -> %', old.state, new.state;
    end if;
    if new.edit_project_id <> old.edit_project_id or new.owner_id <> old.owner_id then
      raise exception 'edit_director_calls: identity is immutable';
    end if;
  end if;
  if tg_op = 'DELETE' and pg_trigger_depth() = 1 then
    raise exception 'edit_director_calls: direct deletes are not permitted (retention runs via the project cascade)';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$function$;

CREATE OR REPLACE FUNCTION public.edit_director_decisions_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  sel jsonb;
begin
  if tg_op = 'UPDATE' then
    raise exception 'edit_director_decisions is append-only: decisions are immutable once written';
  end if;
  if tg_op = 'DELETE' then
    if pg_trigger_depth() = 1 and not public.erasure_in_progress() then
      raise exception 'edit_director_decisions is append-only: direct deletes are not permitted';
    end if;
    return old;
  end if;
  -- INSERT: enforce the filler guard independently of the worker.
  if new.auto_filler_removal is distinct from false then
    raise exception 'director_filler_disabled: auto_filler_removal must be false';
  end if;
  if jsonb_typeof(new.decision -> 'selections') is distinct from 'array' then
    raise exception 'director_decision_invalid: decision.selections must be an array';
  end if;
  for sel in select value from jsonb_array_elements(new.decision -> 'selections') as t(value) loop
    if (sel ->> 'kind') = 'filler' then
      raise exception 'director_filler_disabled: a filler selection is not permitted';
    end if;
    if (sel ->> 'selectionEnabled') is distinct from '1' then
      raise exception 'director_filler_disabled: every selection must be selection-enabled';
    end if;
    if coalesce(sel ->> 'candidateIndex', '') !~ '^[0-9]+$' then
      raise exception 'director_decision_invalid: candidateIndex must be a non-negative integer';
    end if;
  end loop;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.edit_outputs_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if tg_op = 'DELETE' then
    if public.erasure_in_progress() then return old; end if;
    raise exception 'edit_outputs: rows are not deletable';
  end if;
  if new.edit_project_id <> old.edit_project_id
     or new.edit_plan_id <> old.edit_plan_id
     or new.owner_id <> old.owner_id
     or new.storage_path <> old.storage_path
     or new.storage_bucket <> old.storage_bucket
     or new.kind <> old.kind then
    raise exception 'edit_outputs: identity columns are immutable';
  end if;
  if old.state = 'ready' and new.state <> 'ready' then
    raise exception 'edit_outputs: ready is terminal — % is not reachable from it', new.state;
  end if;
  -- A measurement, once taken, is a fact about a specific file. Changing it
  -- means either the file changed under a path that is supposed to be stable,
  -- or the measurement was wrong — and both need to be loud.
  if old.sha256 is not null and new.sha256 is distinct from old.sha256 then
    raise exception 'edit_outputs: a recorded digest cannot be rewritten';
  end if;
  if old.bytes is not null and new.bytes is distinct from old.bytes then
    raise exception 'edit_outputs: a recorded size cannot be rewritten';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.edit_plans_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if tg_op = 'UPDATE' then
    raise exception 'edit_plans: rows are immutable — UPDATE is refused for every role';
  end if;
  if tg_op = 'DELETE' then
    if public.erasure_in_progress() then return old; end if;
    raise exception 'edit_plans: rows are immutable — DELETE is refused for every role';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.editor_capture_no_mutate()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  o jsonb;
  n jsonb;
begin
  if tg_op = 'DELETE' and public.erasure_in_progress() then return old; end if;
  if pg_trigger_depth() > 1 then
    -- Parent cascade from media_assets / auth.users (0091's correction).
    if tg_op = 'DELETE' then
      return old;
    end if;
    o := to_jsonb(old);
    n := to_jsonb(new);
    -- generations ON DELETE SET NULL, and ONLY that: the FK column must be
    -- going to NULL and every other column must be byte-identical.
    if tg_op = 'UPDATE'
       and n ? 'generation_id'
       and n->>'generation_id' is null
       and o - 'generation_id' = n - 'generation_id'
    then
      return new;
    end if;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'capture_row_immutable: % direct deletes are not permitted (retention runs via the parent cascade)', tg_table_name
      using errcode = 'raise_exception';
  end if;
  raise exception 'capture_row_immutable: % is append-only', tg_table_name
    using errcode = 'raise_exception';
end;
$function$;

CREATE OR REPLACE FUNCTION public.media_analyses_append_only()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if tg_op = 'UPDATE' then
    raise exception 'media_analyses is append-only: components are immutable once written';
  end if;
  if pg_trigger_depth() = 1 and not public.erasure_in_progress() then
    raise exception 'media_analyses is append-only: direct deletes are not permitted (retention runs via the asset cascade)';
  end if;
  return old;
end;
$function$;

CREATE OR REPLACE FUNCTION public.post_outcome_observations_append_only()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if tg_op = 'DELETE' then
    if public.erasure_in_progress() then return old; end if;
    if not exists (select 1 from public.posts p where p.id = old.post_id) then
      return old;
    end if;
    raise exception
      'post_outcome_observations is append-only - delete the post to remove its readings, not the readings on their own';
  end if;
  raise exception 'post_outcome_observations is append-only - a measurement that can be rewritten is not a measurement';
end;
$function$;

-- process_data_deletion: as 0296, plus (a) the erasure flag for the guards
-- above and (b) foreign-key order: a table whose rows are still referenced by
-- another of her rows (ON DELETE NO ACTION) is retried in a later pass instead
-- of failing the whole request. Anything still blocked after the passes fails
-- the request loudly, as before. Same signature, same grants (service only).
create or replace function public.process_data_deletion(p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid; v_status text; n bigint; counts jsonb := '{}'::jsonb;
  pending text[]; still text[]; item text; tbl text; col text; pass int := 0;
begin
  select owner_id, status into v_owner, v_status from public.data_deletion_requests where id = p_request_id for update;
  if v_owner is null then raise exception 'no such request'; end if;
  if v_status <> 'pending' then raise exception 'request is %', v_status; end if;
  perform set_config('twin.erasure', 'on', true);
  select coalesce(array_agg(c.table_name || '.' || c.column_name order by c.table_name), '{}') into pending
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
   where c.table_schema = 'public' and c.column_name in ('owner_id', 'user_id')
     and c.table_name <> all (public.data_deletion_retained_tables());
  while array_length(pending, 1) is not null and pass < 6 loop
    pass := pass + 1;
    still := '{}';
    foreach item in array pending loop
      tbl := split_part(item, '.', 1); col := split_part(item, '.', 2);
      begin
        execute format('delete from public.%I where %I = $1', tbl, col) using v_owner;
        get diagnostics n = row_count;
        counts := counts || jsonb_build_object(tbl, coalesce((counts ->> tbl)::bigint, 0) + n);
      exception when foreign_key_violation then
        still := still || item;
      end;
    end loop;
    exit when still = pending;
    pending := still;
  end loop;
  if array_length(still, 1) is not null then
    raise exception 'still referenced after % passes: %', pass, array_to_string(still, ', ') using errcode = 'foreign_key_violation';
  end if;
  -- Deleting her media_assets queues purge_media jobs that remove the FILES
  -- from storage (0099). They are still owned by her because her auth row
  -- exists until after this runs. Keep the purge, drop her name from it:
  -- the job is addressed by bucket and path and runs as the service role.
  update public.jobs set owner_id = null where owner_id = v_owner and type = 'purge_media';
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('file_purges_queued', n);
  perform set_config('twin.erasure', 'off', true);
  update public.data_deletion_requests
     set status = 'done', processed_at = now(), deleted_counts = counts
   where id = p_request_id;
  return counts;
exception when others then
  perform set_config('twin.erasure', 'off', true);
  update public.data_deletion_requests set status = 'failed', processed_at = now(), failure = sqlstate || ': ' || left(sqlerrm, 300)
   where id = p_request_id;
  -- The block's deletes are rolled back; the failed status is kept.
  return jsonb_build_object('failed', sqlstate, 'detail', left(sqlerrm, 300));
end $$;
revoke all on function public.process_data_deletion(uuid) from public, anon, authenticated;

-- ── THE 30-DAY PROMISE NEEDS SOMETHING THAT RUNS (owner, 10 Dec) ──────────
-- The notice says a request is done within 30 days. Nothing ran
-- process_data_deletion by itself, so every request waited for a person.
-- Once a day, every pending request is processed. A failed one keeps its
-- reason and shows up in data_deletion_overdue() for the daily loop report.
create or replace function public.process_pending_data_deletions(p_limit int default 50)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; res jsonb; n_done int := 0; n_failed int := 0;
begin
  if to_regclass('public.data_deletion_requests') is null then
    return jsonb_build_object('skipped', 'no data_deletion_requests table (0296 not applied)');
  end if;
  for r in select id from public.data_deletion_requests where status = 'pending' order by requested_at limit greatest(p_limit, 1) loop
    res := public.process_data_deletion(r.id);
    if res ? 'failed' then n_failed := n_failed + 1; else n_done := n_done + 1; end if;
  end loop;
  return jsonb_build_object('done', n_done, 'failed', n_failed);
end $$;
revoke all on function public.process_pending_data_deletions(int) from public, anon, authenticated;

-- What the daily loop report alerts on: a request still pending after 7 days
-- (the daily job should have taken it the next morning) or one that failed.
create or replace function public.data_deletion_overdue()
returns table (request_id uuid, status text, requested_at timestamptz, days_waiting int, failure text)
language plpgsql stable security definer set search_path = public as $$
begin
  -- plpgsql, not sql: staging has no data_deletion_requests (0296 is not applied there).
  if to_regclass('public.data_deletion_requests') is null then return; end if;
  return query
  select d.id, d.status, d.requested_at, (extract(epoch from now() - d.requested_at) / 86400)::int, d.failure
    from public.data_deletion_requests d
   where (d.status = 'pending' and d.requested_at < now() - interval '7 days') or d.status = 'failed'
   order by d.requested_at;
end $$;
revoke all on function public.data_deletion_overdue() from public, anon, authenticated;

do $outer$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'twinai-process-data-deletions';
    perform cron.schedule('twinai-process-data-deletions', '17 2 * * *', $c$select public.process_pending_data_deletions(50)$c$);
  end if;
end
$outer$;
