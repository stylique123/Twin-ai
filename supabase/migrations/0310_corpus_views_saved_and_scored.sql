-- LEARNING LOOPS L1 (owner brief, 2026-12-10): SAVE EVERY CORPUS VIDEO'S VIEWS,
-- AND SCORE IT AGAINST THAT ACCOUNT'S NORMAL.
--
-- ⚠️ MEASURED IN PRODUCTION, 2026-12-10 (read-only):
--   corpus_reads: 12,058 read + 2,159 unreadable + 16 failed = 14,233 rows,
--   `views` filled on 0 of them. Cause: `gallery_items.reach` is stored bare
--   ("1.2M", "1.1K", "373"), and the worker's viewsFromReach demanded the word
--   "views". The worker parser is fixed in the same PR; this fills the old rows.
--
-- ⚖️ WRITES ONLY corpus_reads. brain_notes.total_views is NOT recomputed here:
-- the writer ranks notes by it, and the writer belongs to another session.
--
-- ⚖️ "NORMAL" MEANS THAT ACCOUNT'S OWN MEDIAN, AND ONLY WHERE WE HAVE ONE.
-- An account needs at least 3 corpus videos with known views on the same
-- platform. Below that there is no honest "normal", so the score stays null
-- (measured: 4,381 of 12,058 read videos come from such accounts).

-- 1. One parser, the same rules as worker/src/nicheBrain/reader.ts viewsFromReach.
create or replace function public.reach_to_views(p_reach text)
returns bigint language plpgsql immutable as $$
declare s text; m text[]; n numeric;
begin
  if p_reach is null then return null; end if;
  s := btrim(replace(p_reach, ',', ''));
  m := regexp_match(s, '^(\d+(?:\.\d+)?)\s*([KkMmBb])?\s*(?:views?)?\s*\.?$');
  if m is null then m := regexp_match(s, '(\d+(?:\.\d+)?)\s*([KkMmBb])?\s*views?'); end if;
  if m is null then return null; end if;
  n := m[1]::numeric * case lower(coalesce(m[2], '')) when 'k' then 1e3 when 'm' then 1e6 when 'b' then 1e9 else 1 end;
  if n <= 0 then return null; end if;  -- "0" / "-1" are the scrape's "unknown"
  return round(n)::bigint;
end;
$$;

-- 2. Where the score lives.
alter table public.corpus_reads add column if not exists account_median_views bigint;
alter table public.corpus_reads add column if not exists account_videos integer;
alter table public.corpus_reads add column if not exists views_vs_normal double precision;

-- 3. A views/score update is not a read attempt. The attempt counter (0235)
-- fired on EVERY update; it now fires only when the row was read again.
drop trigger if exists corpus_reads_count_attempt on public.corpus_reads;
create trigger corpus_reads_count_attempt before update on public.corpus_reads
  for each row when (old.read_at is distinct from new.read_at)
  execute function public.corpus_reads_count_attempt();

-- 4. Fill the views the sweep failed to save.
update public.corpus_reads r
   set views = public.reach_to_views(g.reach)
  from public.gallery_items g
 where g.id = r.gallery_item_id
   and r.views is null
   and public.reach_to_views(g.reach) is not null;

-- 5. The score. Re-run by the worker's learner step (every 6 hours), so new
-- reads and new account videos move it. Returns rows changed.
create or replace function public.corpus_score_views()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with acct as (
    select g.platform, lower(btrim(g.creator)) as creator,
           percentile_cont(0.5) within group (order by r.views)::bigint as med,
           count(*)::int as vids
      from public.corpus_reads r
      join public.gallery_items g on g.id = r.gallery_item_id
     where r.views > 0 and g.creator is not null and btrim(g.creator) <> ''
     group by 1, 2
  ),
  scored as (
    select r.gallery_item_id,
           case when a.vids >= 3 then a.med end as med,
           case when a.vids >= 3 then a.vids end as vids,
           case when a.vids >= 3 and a.med > 0 and r.views > 0
                then round((r.views::numeric / a.med), 3)::double precision end as score
      from public.corpus_reads r
      join public.gallery_items g on g.id = r.gallery_item_id
      left join acct a on a.platform = g.platform and a.creator = lower(btrim(g.creator))
  )
  update public.corpus_reads r
     set account_median_views = s.med, account_videos = s.vids, views_vs_normal = s.score
    from scored s
   where s.gallery_item_id = r.gallery_item_id
     and (r.account_median_views, r.account_videos, r.views_vs_normal)
         is distinct from (s.med, s.vids, s.score);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.corpus_score_views() from public, anon, authenticated;
grant execute on function public.corpus_score_views() to service_role;

select public.corpus_score_views();

create index if not exists corpus_reads_views_vs_normal on public.corpus_reads (views_vs_normal desc)
  where views_vs_normal is not null;
