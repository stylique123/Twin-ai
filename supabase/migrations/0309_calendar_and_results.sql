-- CALENDAR + RESULTS (T22). Two nullable columns on the rows that already hold
-- a post's numbers. Retention is filled ONLY by a real platform reading
-- (Instagram `ig_reels_avg_watch_time`, or Outstand if it reports a watch
-- time); TikTok's Display API gives none, so TikTok rows stay null.
--
-- Moving a post needs no schema: `posts.scheduled_for` already holds the time,
-- and the social function changes it only while status is scheduled/failed.

alter table public.posts add column if not exists avg_watch_seconds numeric
  check (avg_watch_seconds is null or avg_watch_seconds >= 0);
alter table public.posts add column if not exists retention_pct numeric
  check (retention_pct is null or (retention_pct >= 0 and retention_pct <= 100));

alter table public.post_stat_snapshots add column if not exists avg_watch_seconds numeric
  check (avg_watch_seconds is null or avg_watch_seconds >= 0);
alter table public.post_stat_snapshots add column if not exists retention_pct numeric
  check (retention_pct is null or (retention_pct >= 0 and retention_pct <= 100));

-- The calendar reads one owner's posts by time.
create index if not exists posts_owner_scheduled_idx on public.posts (owner_id, scheduled_for);
