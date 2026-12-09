-- Rollback for supabase/migrations/0309_calendar_and_results.sql. Drops only what 0309 added.
drop index if exists public.posts_owner_scheduled_idx;
alter table public.post_stat_snapshots drop column if exists retention_pct;
alter table public.post_stat_snapshots drop column if exists avg_watch_seconds;
alter table public.posts drop column if exists retention_pct;
alter table public.posts drop column if exists avg_watch_seconds;
