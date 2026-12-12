-- 0328 THE GALLERY SHOWS ONLY WHAT CREATE WILL ACCEPT (owner, 12 Dec).
--
-- The reference gate (worker ingest, script/referenceGate.ts) now refuses a
-- reference that is over 90 s, not a talking head or not in English. The
-- gallery is where a creator picks a reference, so it must not offer one
-- Create will then refuse:
--   * her-niche rows (0320's rule) now also drop videos over 90 s and videos
--     read as not English (English used to be only a score bonus);
--   * when her niche has nothing, the RPC returns verified talking heads from
--     other niches (match 'other_niche') under the same rules, so the Gallery
--     page shows only this RPC's rows and the old mixed list (every public
--     item, any format) is removed.
-- Same signature; one new match value. Unknown length still passes (the
-- worker's gate checks it before anything is spent).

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
           coalesce(r.duration_sec, d.duration_sec) as dur,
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
       -- 0328 (reference gate): only what Create will accept, ≤90 s and English.
       and coalesce(f.dur, 0) <= 90
       and f.english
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
  ),
  mine_rows as (
    select to_jsonb(g) as item,
           case when mine then 'sub_niche' else 'niche' end as match,
           score, views, (g).url as url
      from scored
     order by score desc, views desc, (g).url
     limit greatest(1, least(p_limit, 300))
  ),
  -- 0328: nothing in her niche yet? Then verified talking heads from other
  -- niches (match 'other_niche'), with the same Create rules: public, no
  -- screen recording, English, ≤90 s, and the visual pass or a deep read says
  -- talking head. Never the old mixed list.
  other_rows as (
    select to_jsonb(g) as item, 'other_niche'::text as match, 0::real as score,
           coalesce((select (m[1])::numeric * case upper(coalesce(m[2], '')) when 'K' then 1e3 when 'M' then 1e6 when 'B' then 1e9 else 1 end
              from regexp_match(replace(btrim(coalesce(g.reach, '')), ',', ''), '^(\d+(?:\.\d+)?)\s*([KkMmBb])?') m), 0) as views,
           g.url
      from public.gallery_items g
      left join public.reference_content_profiles r on r.url = g.url and r.visual_profile is not null
      left join public.corpus_deep_reads d on d.gallery_item_id = g.id
     where not exists (select 1 from mine_rows)
       and g.visibility = 'public'
       and coalesce(g.requires_screen_recording, false) = false
       and (r.visual_profile->'primaryMode'->>'value' = 'talking_head' or d.status = 'done')
       and coalesce(d.status, '') not in ('not_talking_head', 'no_speech', 'not_english')
       and coalesce(r.duration_sec, d.duration_sec, 0) <= 90
       and not exists (select 1 from public.corpus_reads cr
                        where cr.gallery_item_id = g.id and coalesce(cr.language, '') <> '' and cr.language !~* '^en')
  ),
  other_top as (
    select distinct on (url) item, match, score, views, url from other_rows order by url, views desc
  )
  select item, match, score from (
    select item, match, score, views, url, 0 as part from mine_rows
    union all
    select item, match, score, views, url, 1 from (select * from other_top order by views desc, url limit greatest(1, least(p_limit, 300))) o
  ) u
   order by part, score desc, views desc, url;
$fn$;
revoke all on function public.gallery_for_me(text, text, text, int) from public, anon;
grant execute on function public.gallery_for_me(text, text, text, int) to authenticated;
