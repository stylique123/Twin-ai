-- ⚠️ OWNER 2026-12-10: "her niche gallery must show the best talking-head
-- videos closely related to HER niche, not loosely related or non-talking-head
-- ones."
--
-- Measured on production before this file (4 real voices, 120 cards each):
--   * only 3–48% of the cards were from her exact niche (sourdough: 4 of 120,
--     while 52 videos found FOR her niche sat unused). 0269 matched one head
--     word, so "startup" brought in "Microsoft" and AI news.
--   * 20–27% were videos the visual pass had already called NOT talking head
--     (product shots, screen recordings, skits), and only 0–28% were verified
--     talking heads.
--
-- Now:
--   1. Her niche first: the videos discovery searched FOR her niche or
--      sub-niche label (match 'sub_niche').
--   2. Then close videos: read videos about two or more of her distinctive
--      words (match 'niche'). One shared word is no longer enough. Her-label
--      videos that were read must share at least one of her words.
--   3. Talking head only: a video the visual pass or the corpus deep read
--      (0315) found not to be a talking head, or that needs a screen
--      recording, is never returned. Unknown ones stay, after verified ones.
--   4. Best first: her language (English), verified talking heads, then views ÷ that creator's
--      normal views (the same score the top-100 corpus uses), then raw reach.
--
-- And corpus_ranked (0315) now skips videos the visual pass already called
-- not talking head and videos read as not English, so the $50 deep-read budget
-- and the niche playbooks only use English talking heads she can copy.
--
-- Same signature and return shape as 0269: the Gallery page needs no change.

create or replace function public.gallery_for_me(p_sub_niche text, p_niche text, p_bucket text, p_limit int default 120)
returns table(item jsonb, match text, score real)
language sql stable security definer set search_path = public, extensions as $fn$
  with keys as (
    select distinct left(btrim(regexp_replace(lower(x), '[^a-z0-9]+', ' ', 'g')), 80) as k
      from unnest(array[p_sub_niche, p_niche]) as x
     where coalesce(btrim(x), '') <> ''
  ),
  exact as (
    select g
      from public.gallery_items g
     where (g.visibility = 'public' or g.owner_id = auth.uid())
       and left(btrim(regexp_replace(lower(coalesce(g.niche, '')), '[^a-z0-9]+', ' ', 'g')), 80) in (select k from keys)
  ),
  words as (
    select distinct regexp_replace(w, '(ies)$', 'y') as w0, w as raw, ord, src
    from (
      select w, ord, 'sub' as src from regexp_split_to_table(lower(coalesce(p_sub_niche, '')), '[^a-z]+') with ordinality as t(w, ord)
      union all
      select w, ord + 100, 'niche' from regexp_split_to_table(lower(coalesce(p_niche, '')), '[^a-z]+') with ordinality as t(w, ord)
    ) x
    where length(w) >= 4 and w <> all (array[
      'natural','clean','home','handmade','handcrafted','aesthetic','artisan','personal','lifestyle','storytelling',
      'making','make','crafts','craft','crafting','process','small','business','content','creator','tips','style',
      'daily','life','easy','best','using','with','from','your','their','about','products','product','brand','based',
      'focused','sharing','diyer','diys','video','videos','ideas','guide','beginner','beginners','simple','quick',
      'everyday','modern','luxury','cozy','sustainable','eco','friendly','women','mens','womens','owner','owners',
      'startup','startups','journey','mindset','growth','success','reviews','review','routines','routine'])
  ),
  core as (select distinct case when w0 ~ '[^s]s$' and length(w0) > 4 then left(w0, -1) else w0 end as w, ord, src from words),
  -- Every read video's own words: its read sub-niche, topic and title.
  vids as (
    select g, coalesce(c.language, '') ~* '^en' or coalesce(c.language, '') = '' as english,
           ' ' || regexp_replace(lower(coalesce(c.sub_niche, '') || ' ' || coalesce(c.topic, '') || ' ' || coalesce(g.title, '')), '[^a-z]+', ' ', 'g') || ' ' as t
      from public.corpus_reads c
      join public.gallery_items g on g.id = c.gallery_item_id
     where c.status = 'read' and (g.visibility = 'public' or g.owner_id = auth.uid())
  ),
  hits as (
    select (v.g).url as url, v.g, v.english,
           (select count(*) from core o where v.t ~ ('\m' || o.w || 's?\M'))::int as n
      from vids v
  ),
  -- Her niche: found FOR her label, and (when read) about at least one of her
  -- words, so a viral Disney cake found by a bakery search does not lead.
  -- Close: not found for her label, but about two or more of her words.
  cand as (
    select e.g, true as mine, coalesce(h.n, 0) as n, coalesce(h.english, true) as english
      from exact e
      left join lateral (select max(x.n) as n, bool_or(x.english) as english from hits x where x.url = (e.g).url) h on true
     where h.n is null or h.n >= 1
    union all
    select h.g, false, h.n, h.english from hits h where h.n >= 2
  ),
  facts as (
    select distinct on ((c.g).url) c.g, c.mine, c.n, c.english,
           r.visual_profile->'primaryMode'->>'value' as pm,
           d.status as deep,
           (select (m[1])::numeric * case upper(coalesce(m[2], '')) when 'K' then 1e3 when 'M' then 1e6 when 'B' then 1e9 else 1 end
              from regexp_match(replace(btrim(coalesce((c.g).reach, '')), ',', ''), '^(\d+(?:\.\d+)?)\s*([KkMmBb])?') m) as views,
           lower(btrim(coalesce((c.g).creator, ''))) as who
      from cand c
      left join public.reference_content_profiles r on r.url = (c.g).url and r.visual_profile is not null
      left join public.corpus_deep_reads d on d.gallery_item_id = (c.g).id
     order by (c.g).url, c.mine desc, (d.status = 'done') desc nulls last
  ),
  kept as (
    select * from facts f
     where coalesce((f.g).requires_screen_recording, false) = false
       and coalesce(f.deep, '') not in ('not_talking_head', 'no_speech', 'not_english')
       and (f.pm is null or f.pm = 'talking_head' or f.deep = 'done')
  ),
  acct as (
    select lower(btrim(coalesce(g.creator, ''))) as who, g.platform,
           percentile_cont(0.5) within group (order by v.views) as med, count(*) as n
      from public.gallery_items g
      cross join lateral (
        select (m[1])::numeric * case upper(coalesce(m[2], '')) when 'K' then 1e3 when 'M' then 1e6 when 'B' then 1e9 else 1 end as views
          from regexp_match(replace(btrim(coalesce(g.reach, '')), ',', ''), '^(\d+(?:\.\d+)?)\s*([KkMmBb])?') m
      ) v
     where lower(btrim(coalesce(g.creator, ''))) in (select who from kept where who not in ('', '@'))
       and coalesce(v.views, 0) > 0
     group by 1, 2
  ),
  scored as (
    select k.g, k.mine,
           ((case when k.mine then 2 else 0 end)
            + 0.75 * least(k.n, 3)
            + (case when k.english then 1.5 else 0 end)
            + (case when k.deep = 'done' then 2 when k.pm = 'talking_head' then 1.5 else 0 end)
            + least(coalesce(case when a.n >= 3 and a.med > 0 then k.views / a.med end, 1), 5) / 2.5
           )::real as score,
           coalesce(k.views, 0) as views
      from kept k
      left join acct a on a.who = k.who and a.platform = (k.g).platform
  )
  select to_jsonb(g) as item,
         case when mine then 'sub_niche' else 'niche' end as match,
         score
    from scored
   order by score desc, views desc, (g).url
   limit greatest(1, least(p_limit, 300));
$fn$;
revoke all on function public.gallery_for_me(text, text, text, int) from public, anon;
grant execute on function public.gallery_for_me(text, text, text, int) to authenticated;

-- The deep read now also says whether the speech is English; a non-English
-- talking head is kept out of the top 100 and the playbooks (owner, 10 Dec:
-- the "top" videos were songs, skits and other languages).
alter table public.corpus_deep_reads drop constraint if exists corpus_deep_reads_status;
alter table public.corpus_deep_reads add constraint corpus_deep_reads_status
  check (status in ('done','not_talking_head','not_english','no_speech','no_free_transcript','failed'));

-- corpus_ranked (0315) plus two rules: skip videos the visual pass already called
-- not talking head, and videos read as not English (caption read or deep read).
-- Everything else is unchanged.
create or replace function public.corpus_ranked(p_per_niche integer default 100)
returns table (gallery_item_id uuid, niche_key text, niche text, platform text, url text, title text,
               rnk integer, score numeric, real_niche boolean, read_status text)
language sql stable security definer set search_path = public, auth as $$
  with base as (
    select g.id, g.platform, g.url, g.title, g.niche, lower(btrim(coalesce(g.creator, ''))) as who,
           left(btrim(regexp_replace(lower(coalesce(g.niche, '')), '[^a-z0-9]+', ' ', 'g')), 80) as k,
           (select (m[1])::numeric * case upper(coalesce(m[2], '')) when 'K' then 1e3 when 'M' then 1e6 when 'B' then 1e9 else 1 end
              from regexp_match(replace(btrim(coalesce(g.reach, '')), ',', ''), '^(\d+(?:\.\d+)?)\s*([KkMmBb])?') m) as views,
           d.status as read_status, d.attempts
      from public.gallery_items g
      left join public.corpus_deep_reads d on d.gallery_item_id = g.id
     where g.platform in ('tiktok', 'youtube')
       and coalesce(g.requires_screen_recording, false) = false
       and not exists (select 1 from public.corpus_reads cr
                        where cr.gallery_item_id = g.id and coalesce(cr.language, '') <> '' and cr.language !~* '^en')
       and not exists (select 1 from public.reference_content_profiles r
                        where r.url = g.url and r.visual_profile is not null
                          and coalesce(r.visual_profile->'primaryMode'->>'value', 'talking_head') <> 'talking_head')
       and coalesce(g.niche, '') <> ''
  ), eligible as (
    select * from base
     where k <> '' and coalesce(views, 0) > 0
       and coalesce(read_status, 'none') not in ('not_talking_head', 'no_speech', 'no_free_transcript', 'not_english')
       and not coalesce(read_status = 'failed' and attempts >= 2, false)
  ), acct as (
    select platform, who, percentile_cont(0.5) within group (order by views) as med, count(*) as n
      from base where coalesce(views, 0) > 0 and who not in ('', '@') group by 1, 2
  ), nich as (
    select k, percentile_cont(0.5) within group (order by views) as med, count(*) as n from eligible group by 1
  ), real_keys as (
    select distinct left(btrim(regexp_replace(lower(x.label), '[^a-z0-9]+', ' ', 'g')), 80) as k
      from public.brand_voices v
      join auth.users u on u.id = v.owner_id
      cross join lateral (values (v.profile->>'niche'), (v.profile->>'sub_niche')) as x(label)
     where v.status = 'ready' and coalesce(x.label, '') <> ''
       and coalesce(u.raw_app_meta_data->>'twin_test_account', '') = ''
  ), scored as (
    select e.*,
           round(coalesce(case when a.n >= 3 and a.med > 0 then e.views / a.med end,
                          case when ni.n >= 5 and ni.med > 0 then e.views / ni.med end, 0)::numeric, 3) as sc
      from eligible e
      left join acct a on a.platform = e.platform and a.who = e.who
      left join nich ni on ni.k = e.k
  ), ranked as (
    select s.*, row_number() over (partition by s.k order by s.sc desc, s.views desc, s.id) as r from scored s
  )
  select r.id, r.k, r.niche, r.platform, r.url, r.title, r.r::integer, r.sc,
         exists (select 1 from real_keys rk where rk.k = r.k), r.read_status
    from ranked r
   where r.r <= greatest(1, least(p_per_niche, 200));
$$;
revoke all on function public.corpus_ranked(integer) from public, anon, authenticated;
grant execute on function public.corpus_ranked(integer) to service_role;

-- Read the videos the visual pass already saw as talking heads first: the
-- first 72 prod reads (10 Dec) found 0 usable videos, because 54 were blocked
-- YouTube captions and 18 were skits, product shots or b-roll. A niche needs
-- 10 done reads for a playbook, so verified talking heads go to the front.
create or replace function public.corpus_deep_read_next(p_limit integer default 2, p_per_niche integer default 100)
returns table (gallery_item_id uuid, niche_key text, niche text, platform text, url text, title text, rnk integer)
language sql stable security definer set search_path = public as $$
  select c.gallery_item_id, c.niche_key, c.niche, c.platform, c.url, c.title, c.rnk
    from public.corpus_ranked(p_per_niche) c
   where c.read_status is null or c.read_status = 'failed'
   order by c.real_niche desc,
            exists (select 1 from public.reference_content_profiles r
                     where r.url = c.url and r.visual_profile->'primaryMode'->>'value' = 'talking_head') desc,
            c.rnk, c.gallery_item_id
   limit greatest(1, least(p_limit, 20));
$$;
revoke all on function public.corpus_deep_read_next(integer, integer) from public, anon, authenticated;
grant execute on function public.corpus_deep_read_next(integer, integer) to service_role;

-- The first prod reads (10 Dec) marked YouTube videos no_free_transcript
-- because YouTube blocked the caption API from the server's IP. The worker now
-- falls back to the free download + local transcription, so let those videos
-- be read once more (failed with one attempt is retried by corpus_ranked).
update public.corpus_deep_reads
   set status = 'failed', attempts = 1
 where status = 'no_free_transcript' and failure like '%RequestBlocked%';
