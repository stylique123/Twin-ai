-- Rollback for 0319: drop the view checks and restore 0263's comments_due.
drop function if exists public.post_views_due(integer);
drop table if exists public.post_view_checks;
create or replace function public.comments_due(p_limit integer default 1)
returns table (voice_id uuid, owner_id uuid, platform text, handle text, urls text[])
language sql stable security definer set search_path = public as $$
  select v.id, v.owner_id, v.platform, v.handle,
         (select array_agg(u) from (select s.url as u from public.scraped_posts s
            where s.voice_id = v.id and s.url is not null order by s.plays desc nulls last limit 6) t)
  from public.brand_voices v
  left join public.comment_reads r on r.voice_id = v.id
  where v.status = 'ready' and v.platform in ('tiktok', 'instagram')
    and exists (select 1 from public.scraped_posts s where s.voice_id = v.id and s.url is not null)
    and (r.voice_id is null or r.read_at < now() - interval '30 days')
  order by r.read_at nulls first
  limit greatest(1, least(p_limit, 5));
$$;
revoke all on function public.comments_due(integer) from public, anon, authenticated;
grant execute on function public.comments_due(integer) to service_role;
