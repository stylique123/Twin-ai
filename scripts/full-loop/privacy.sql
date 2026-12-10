-- full-loop privacy suite (runs as postgres on the THROWAWAY stack only).
\set ON_ERROR_STOP 1
create temp table t_result (name text, ok boolean, detail text);

-- A user, made the way auth makes one.
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'erase-me@loop.invalid', '', now(), now(), now(), '{}', '{}')
on conflict do nothing;

-- One synthetic row per table keyed to her (owner_id / user_id), triggers and
-- FKs off while seeding only. A table whose CHECKs we cannot satisfy is
-- REPORTED, never silently skipped.
create temp table t_seeded (tbl text, ok boolean, detail text);
do $$
declare r record; cols text; vals text; col record; v text;
begin
  set local session_replication_role = replica;
  for r in
    select distinct ic.table_name, ic.column_name from information_schema.columns ic
    join information_schema.tables it on it.table_schema=ic.table_schema and it.table_name=ic.table_name and it.table_type='BASE TABLE'
    where ic.table_schema='public' and ic.column_name in ('owner_id','user_id')
      and ic.table_name <> 'data_deletion_requests'
  loop
    cols := quote_ident(r.column_name); vals := quote_literal('11111111-1111-4111-8111-111111111111') || '::uuid';
    for col in select column_name, data_type, udt_name from information_schema.columns
             where table_schema='public' and table_name=r.table_name and is_nullable='NO' and column_default is null
               and column_name <> r.column_name and is_generated = 'NEVER' and identity_generation is null
    loop
      v := case
        when col.data_type = 'uuid' then 'gen_random_uuid()'
        when col.data_type in ('text','character varying') then quote_literal('x')
        when col.data_type in ('integer','bigint','smallint','numeric','real','double precision') then '0'
        when col.data_type = 'boolean' then 'false'
        when col.data_type in ('jsonb','json') then quote_literal('{}') || '::jsonb'
        when col.data_type like 'timestamp%' then 'now()'
        when col.data_type = 'date' then 'current_date'
        when col.data_type = 'ARRAY' then quote_literal('{}') || '::' || ltrim(col.udt_name, '_') || '[]'
        when col.data_type = 'USER-DEFINED' then '(select e.enumlabel::' || col.udt_name || ' from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname=' || quote_literal(col.udt_name) || ' order by e.enumsortorder limit 1)'
        else 'null' end;
      cols := cols || ', ' || quote_ident(col.column_name); vals := vals || ', ' || v;
    end loop;
    begin
      execute format('insert into public.%I (%s) values (%s)', r.table_name, cols, vals);
      insert into t_seeded values (r.table_name, true, null);
    exception when check_violation then
      -- Throwaway copy only: a synthetic row cannot meet every content CHECK
      -- (hash shapes, enums in text). Drop this table's CHECKs, which say
      -- nothing about deletion, and seed again. Guards (triggers) and
      -- foreign keys stay exactly as built.
      begin
        for col in select conname from pg_constraint where conrelid = ('public.' || quote_ident(r.table_name))::regclass and contype = 'c' loop
          execute format('alter table public.%I drop constraint %I', r.table_name, col.conname);
        end loop;
        execute format('insert into public.%I (%s) values (%s)', r.table_name, cols, vals);
        insert into t_seeded values (r.table_name, true, 'CHECKs relaxed');
      exception when others then
        insert into t_seeded values (r.table_name, false, left(sqlerrm, 160));
      end;
    when others then
      insert into t_seeded values (r.table_name, false, left(sqlerrm, 160));
    end;
  end loop;
end $$;
select 'seeded ' || count(*) filter (where ok) || ' of ' || count(*) || ' tables' from t_seeded;
select '  seeded with CHECKs relaxed: ' || string_agg(tbl, ' ') from t_seeded where ok and detail is not null;
select '  NOT SEEDED: ' || tbl || ' -- ' || detail from t_seeded where not ok;
insert into t_result select 'every owner table seeded', bool_and(ok), string_agg(tbl, ' ') filter (where not ok) from t_seeded;

-- 1. Guards still refuse a delete outside erasure.
do $$ begin
  begin
    delete from public.edit_plans where owner_id = '11111111-1111-4111-8111-111111111111';
    insert into t_result values ('edit_plans delete refused outside erasure', not exists (select 1 from t_seeded where tbl='edit_plans' and ok), 'delete went through');
  exception when others then insert into t_result values ('edit_plans delete refused outside erasure', true, null); end;
end $$;

-- 2. The flag alone opens nothing: even the service role, with the flag on,
--    cannot delete a guarded row directly (only the definer function can).
do $$ declare n bigint := -1; err text; begin
  perform set_config('twin.erasure', 'on', true);
  set local role service_role;
  begin
    delete from public.edit_plans where owner_id = '11111111-1111-4111-8111-111111111111';
    get diagnostics n = row_count;
  exception when others then err := sqlerrm; end;
  reset role;
  perform set_config('twin.erasure', 'off', true);
  insert into t_result values ('service role + flag still cannot delete edit_plans directly', coalesce(n, 0) <= 0, coalesce(err, n || ' rows deleted'));
end $$;

-- 3. She asks; the service processes; everything of hers is gone.
do $$
declare rid uuid; res jsonb; st text; fail text; left_over text;
begin
  -- She asks; nobody touches it; the DAILY JOB processes it.
  insert into public.data_deletion_requests (owner_id, requested_at) values ('11111111-1111-4111-8111-111111111111', now() - interval '8 days') returning id into rid;
  insert into t_result values ('an 8-day-old pending request shows as overdue', exists (select 1 from public.data_deletion_overdue() o where o.request_id = rid), null);
  res := public.process_pending_data_deletions(50);
  insert into t_result values ('the daily job processed it', res = '{"done": 1, "failed": 0}'::jsonb, res::text);
  insert into t_result values ('nothing overdue after the daily job', not exists (select 1 from public.data_deletion_overdue()), null);
  select status, failure into st, fail from public.data_deletion_requests where id = rid;
  insert into t_result values ('deletion request ends done', st = 'done', fail);
end $$;
do $$
declare r record; n bigint; bad text := '';
begin
  for r in select tbl from t_seeded where ok and tbl <> all (public.data_deletion_retained_tables()) loop
    execute format('select count(*) from public.%I where %s', r.tbl,
      (select string_agg(quote_ident(column_name) || ' = $1', ' or ') from information_schema.columns where table_schema='public' and table_name=r.tbl and column_name in ('owner_id','user_id')))
      into n using '11111111-1111-4111-8111-111111111111'::uuid;
    if n > 0 then bad := bad || r.tbl || '=' || n || ' '; end if;
  end loop;
  insert into t_result values ('no row of hers left outside the retained tables', bad = '', bad);
end $$;
insert into t_result
  select 'billing rows (credit_events) are kept', bool_and(ok), string_agg(tbl, ' ') filter (where not ok)
  from (select s.tbl, (select count(*) > 0 from public.credit_events where user_id = '11111111-1111-4111-8111-111111111111') or s.tbl <> 'credit_events' as ok
        from t_seeded s where s.ok and s.tbl = 'credit_events') x;

select '  file purges queued (no owner): ' || count(*) from public.jobs where type = 'purge_media' and owner_id is null;
do $$ declare n int; begin
  if to_regclass('cron.job') is null then raise notice 'daily deletion job: pg_cron not on this copy (prod has it)';
  else execute $q$select count(*) from cron.job where jobname = 'twinai-process-data-deletions'$q$ into n;
       raise notice 'daily deletion job scheduled: %', n; end if;
end $$;
select case when ok then '  PASS  ' else '  FAIL  ' end || name || coalesce('  ' || detail, '') from t_result;
do $$ begin if exists (select 1 from t_result where not ok) then raise exception 'PRIVACY SUITE FAILED'; end if; end $$;
select 'PRIVACY SUITE: PASSED';
