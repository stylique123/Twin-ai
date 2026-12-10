-- LEARNING LOOPS L6 (owner brief, 2026-12-10): ONE WEEKLY REPORT.
--
-- Read-only. One row: is each loop actually turning? Script numbers count
-- real creators only (never fictional panel accounts).
--
-- Baseline measured 2026-12-10 (same query, read-only on production):
--   videos read 635 · views saved 0 (all time 0) · own-video imports 0
--   (last 30 Sep) · real scripts 0 · filmed 0 · posted 0 · with views 0
--   (all time: filmed 0, posted 2, with views 0) · last Reddit refresh 12 Oct.
create or replace function public.learning_loops_weekly(p_days integer default 7)
returns table (
  since date,
  videos_read bigint, views_saved bigint, views_saved_total bigint, scored_vs_normal_total bigint,
  own_video_imports bigint, last_own_import date,
  real_scripts bigint, real_filmed bigint, real_posted bigint, real_with_views bigint,
  filmed_all_time bigint, posted_all_time bigint, with_views_all_time bigint,
  last_reddit_refresh date, reddit_niches_fresh bigint
)
language sql stable security definer set search_path = public as $$
  with w as (select now() - make_interval(days => greatest(1, p_days)) as since),
  real_owner as (
    select id from auth.users where coalesce(raw_app_meta_data->>'twin_test_account', '') = ''
  )
  select
    (select since::date from w),
    (select count(*) from public.corpus_reads, w where read_at >= w.since and status = 'read'),
    (select count(*) from public.corpus_reads, w where read_at >= w.since and views > 0),
    (select count(*) from public.corpus_reads where views > 0),
    (select count(*) from public.corpus_reads where (to_jsonb(corpus_reads) ->> 'views_vs_normal') is not null),
    (select count(*) from public.scraped_posts, w where observed_at >= w.since),
    (select max(observed_at)::date from public.scraped_posts),
    (select count(*) from public.generations g, w where g.created_at >= w.since and g.user_id in (select id from real_owner)),
    (select count(*) from public.generation_outcomes o, w where o.updated_at >= w.since and o.was_filmed and o.owner_id in (select id from real_owner)),
    (select count(*) from public.generation_outcomes o, w where o.updated_at >= w.since and o.was_published and o.owner_id in (select id from real_owner)),
    (select count(*) from public.generation_outcomes o, w where o.updated_at >= w.since and o.views_7d is not null and o.owner_id in (select id from real_owner)),
    (select count(*) from public.generation_outcomes where was_filmed),
    (select count(*) from public.generation_outcomes where was_published),
    (select count(*) from public.generation_outcomes where views_7d is not null),
    (select max(researched_at)::date from public.niche_reddit),
    (select count(*) from public.niche_reddit, w where researched_at >= w.since and failure is null);
$$;
revoke all on function public.learning_loops_weekly(integer) from public, anon, authenticated;
grant execute on function public.learning_loops_weekly(integer) to service_role;
