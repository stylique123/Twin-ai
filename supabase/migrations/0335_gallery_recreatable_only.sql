-- 0335 THE GALLERY SHOWS ONLY WHAT SHE CAN EASILY RECREATE, AND ONLY HER NICHE
-- (owner, 16 Dec). Replaces 0328 (and through it 0320) in one place:
--   * 'unknown length passes' is gone: a row shows only when its length is
--     known and <= 90 s, it is read as a talking head, and it is not read as
--     another language. A row nobody has checked is invisible, so no insert
--     path can put an unchecked video in front of her;
--   * the 'other_niche' fallback is gone: only her niche (exact label, or two
--     of her words), never another niche's videos;
--   * each row carries goal and has_story from the deep read, for the chips.
-- gallery_facts holds the length (and language when the platform says it) read
-- from the video's own page without downloading it; the worker fills it for
-- every public row that lacks one, on a timer, so every new row is checked
-- without anyone asking. Service-role only.
create table if not exists public.gallery_facts (
  gallery_item_id uuid primary key references public.gallery_items(id) on delete cascade,
  duration_sec numeric,
  language text,
  failure text,
  read_at timestamptz not null default now()
);
alter table public.gallery_facts enable row level security;
revoke all on public.gallery_facts from public, anon, authenticated;

-- The next public rows with no facts yet; rows already read as talking heads
-- first, so the gallery fills with the likeliest ones soonest.
create or replace function public.gallery_facts_next(p_limit int default 40)
returns table(id uuid, url text)
language sql stable security definer set search_path = public as $f$
  select g.id, g.url
    from public.gallery_items g
    left join public.gallery_facts f on f.gallery_item_id = g.id
    left join public.reference_content_profiles r on r.url = g.url
   where f.gallery_item_id is null and g.visibility = 'public' and coalesce(g.url, '') <> ''
   order by (r.visual_profile->'primaryMode'->>'value' = 'talking_head') desc nulls last, g.created_at desc
   limit greatest(1, least(p_limit, 200));
$f$;
revoke all on function public.gallery_facts_next(int) from public, anon, authenticated;
grant execute on function public.gallery_facts_next(int) to service_role;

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
           coalesce(r.duration_sec, d.duration_sec, gf.duration_sec) as dur,
           gf.language as gl,
           d.goal as goal, d.has_story as story,
           (select (m[1])::numeric * case upper(coalesce(m[2], '')) when 'K' then 1e3 when 'M' then 1e6 when 'B' then 1e9 else 1 end
              from regexp_match(replace(btrim(coalesce((c.g).reach, '')), ',', ''), '^(\d+(?:\.\d+)?)\s*([KkMmBb])?') m) as views,
           lower(btrim(coalesce((c.g).creator, ''))) as who
      from cand c
      left join public.reference_content_profiles r on r.url = (c.g).url and r.visual_profile is not null
      left join public.corpus_deep_reads d on d.gallery_item_id = (c.g).id
      left join public.gallery_facts gf on gf.gallery_item_id = (c.g).id
     order by (c.g).url, c.mine desc, (d.status = 'done') desc nulls last
  ),
  -- 0335: ONLY WHAT SHE CAN EASILY RECREATE. A row shows only when every fact
  -- is KNOWN and passes: length known and <= 90 s, read as a talking head (the
  -- visual pass or a finished deep read), no screen recording, not read as
  -- another language. Unknown is NOT a pass, so a row nobody has checked is
  -- invisible whichever path inserted it (gallery_facts fills in on its own).
  kept as (
    select * from facts f
     where coalesce((f.g).requires_screen_recording, false) = false
       and coalesce(f.deep, '') not in ('not_talking_head', 'no_speech', 'not_english')
       and (f.pm = 'talking_head' or f.deep = 'done')
       and f.dur is not null and f.dur <= 90
       and f.english
       and (f.gl is null or f.gl ~* '^en')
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
    select k.g, k.mine, k.goal, k.story,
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
    select to_jsonb(g) || jsonb_build_object('goal', goal, 'has_story', story) as item,
           case when mine then 'sub_niche' else 'niche' end as match,
           score, views, (g).url as url
      from scored
     order by score desc, views desc, (g).url
     limit greatest(1, least(p_limit, 300))
  )
  select item, match, score from mine_rows order by score desc, views desc, url;
$fn$;
revoke all on function public.gallery_for_me(text, text, text, int) from public, anon;
grant execute on function public.gallery_for_me(text, text, text, int) to authenticated;
