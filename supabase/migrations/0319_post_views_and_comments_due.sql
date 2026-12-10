-- HOME SHOWS REAL VIEWS AND REAL COMMENTS (owner, 10 Dec 2026: "go home data").
--
-- ⚠️ MEASURED IN PRODUCTION, 2026-12-10 (read-only):
--   * posts: 8 ever, 0 with external_url, 0 with views; post_stat_snapshots 0.
--     The post-link box (#1459) now saves the link. post_views_from_scrapes
--     (0315) ties a scraped play count to the post, but the only thing that
--     re-reads her account is the MONTHLY re-scan (0311), so "views 1/3/7 days
--     after posting" could never be true.
--   * comment_reads: 15 of 15 failed "apify refused: daily_limit" (shared batch
--     cap). A failed read stamps read_at, so the voice then waits 30 DAYS.
--     comment_candidates: 87, all from 1-2 Oct. The reader picks her 6
--     most-played posts ever, never her newest.
--
-- This migration:
--   1. post_view_checks: one row per post per check day (1, 3, 7). Owner-readable,
--      so Home can say "420 views · checked 3 days after you posted".
--   2. post_views_due(): which posts need a check now, with the voice to read.
--      The worker (postViews.ts) reads her latest posts, upserts scraped_posts,
--      calls post_views_from_scrapes (0315), then records the check.
--   3. comments_due() (replaces 0263's): a failed read is retried after a DAY,
--      a new post she marked posted triggers a read after 2 days, and the urls
--      are her newest posts (posted links first), not her all-time top 6.
--
-- Depends on 0315 (video_key, post_views_from_scrapes). Apply after it.

create table if not exists public.post_view_checks (
  post_id uuid not null references public.posts(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  day smallint not null check (day in (1, 3, 7)),
  checked_at timestamptz not null default now(),
  -- NULL means not read (the post was not among her latest posts, or the read
  -- failed: see failure). Never 0 for "unknown".
  views bigint check (views is null or views >= 0),
  likes bigint check (likes is null or likes >= 0),
  failure text check (failure is null or length(failure) <= 200),
  primary key (post_id, day)
);
create index if not exists post_view_checks_owner on public.post_view_checks (owner_id, checked_at desc);
alter table public.post_view_checks enable row level security;
drop policy if exists post_view_checks_owner_read on public.post_view_checks;
create policy post_view_checks_owner_read on public.post_view_checks
  for select to authenticated using (owner_id = auth.uid());
-- Writes are service-role only (the worker).

-- Posts due a view check now. One row per post: the newest check day reached
-- that has no row yet. A post older than 10 days is never checked again (a
-- missed day-7 check may be up to 3 days late). Fictional test accounts are
-- skipped for the same reason 0311 skips them: their handles are invented.
create or replace function public.post_views_due(p_limit integer default 5)
returns table (post_id uuid, owner_id uuid, platform text, external_url text, day smallint,
               voice_id uuid, handle text)
language sql stable security definer set search_path = public as $$
  with posted as (
    select p.id, p.owner_id, p.platform, p.external_url,
           now() - coalesce(p.posted_at, p.created_at) as age
      from public.posts p
      join auth.users u on u.id = p.owner_id
     where p.status = 'posted'
       and p.external_url is not null
       and public.video_key(p.external_url) is not null
       and p.platform in ('tiktok', 'instagram', 'youtube')
       and coalesce(u.raw_app_meta_data->>'twin_test_account', '') = ''
  ),
  due as (
    select d.*, case when d.age >= interval '7 days' then 7
                     when d.age >= interval '3 days' then 3
                     when d.age >= interval '1 day'  then 1 end::smallint as day
      from posted d
     where d.age >= interval '1 day' and d.age < interval '10 days'
  )
  select d.id, d.owner_id, d.platform, d.external_url, d.day, v.id, v.handle
    from due d
    join lateral (
      select bv.id, bv.handle
        from public.brand_voices bv
       where bv.owner_id = d.owner_id and bv.platform = d.platform
         and bv.status = 'ready' and bv.handle is not null and btrim(bv.handle) <> ''
       -- an agency with several voices on one platform: the one named in the link
       order by (position(lower(btrim(bv.handle, '@ ')) in lower(d.external_url)) > 0) desc, bv.created_at
       limit 1
    ) v on true
   where not exists (select 1 from public.post_view_checks c where c.post_id = d.id and c.day = d.day)
   order by d.age desc
   limit greatest(1, least(p_limit, 20));
$$;
revoke all on function public.post_views_due(integer) from public, anon, authenticated;
grant execute on function public.post_views_due(integer) to service_role;

-- Same signature as 0263, so the worker call does not change.
create or replace function public.comments_due(p_limit integer default 1)
returns table (voice_id uuid, owner_id uuid, platform text, handle text, urls text[])
language sql stable security definer set search_path = public as $$
  select v.id, v.owner_id, v.platform, v.handle,
         (select array_agg(t.u order by t.rank) from (
            select x.u, min(x.rank) as rank from (
              -- the posts she marked posted through Twin, newest first
              select p.external_url as u, row_number() over (order by coalesce(p.posted_at, p.created_at) desc) as rank
                from public.posts p
               where p.owner_id = v.owner_id and p.platform = v.platform and p.status = 'posted'
                 and p.external_url is not null and coalesce(p.posted_at, p.created_at) > now() - interval '30 days'
              union all
              -- then her latest observed posts (a re-scan or view check refreshes observed_at)
              select s.url, 100 + row_number() over (order by s.observed_at desc, s.plays desc nulls last)
                from public.scraped_posts s
               where s.voice_id = v.id and s.url is not null
            ) x group by x.u order by min(x.rank) limit 6
          ) t)
  from public.brand_voices v
  join auth.users u on u.id = v.owner_id
  left join public.comment_reads r on r.voice_id = v.id
  where v.status = 'ready' and v.platform in ('tiktok', 'instagram')
    and coalesce(u.raw_app_meta_data->>'twin_test_account', '') = ''
    and exists (select 1 from public.scraped_posts s where s.voice_id = v.id and s.url is not null)
    and (r.voice_id is null
         -- the usual month
         or r.read_at < now() - interval '30 days'
         -- a read that failed (spend cap, vendor error) is tried again the next day
         or (r.failure is not null and r.read_at < now() - interval '1 day')
         -- she posted since the last read, and the post has had 2 days to collect comments
         or exists (select 1 from public.posts p
                     where p.owner_id = v.owner_id and p.platform = v.platform and p.status = 'posted'
                       and p.external_url is not null
                       and coalesce(p.posted_at, p.created_at) > r.read_at
                       and coalesce(p.posted_at, p.created_at) < now() - interval '2 days'))
  order by r.read_at nulls first
  limit greatest(1, least(p_limit, 5));
$$;
revoke all on function public.comments_due(integer) from public, anon, authenticated;
grant execute on function public.comments_due(integer) to service_role;
