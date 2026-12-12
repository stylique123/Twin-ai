-- LEARNING: THE BEST ~100 TALKING-HEAD VIDEOS PER NICHE, READ A TO Z, AND THE
-- PLAYBOOK THEY ADD UP TO (owner, 2026-12-10).
--
-- ⚠️ MEASURED IN PRODUCTION, 2026-12-10 (read-only): 14k corpus videos, read from
-- their CAPTIONS only. 2,159 captions were unreadable (hashtags, empty), and no
-- read knew when a story starts or when the CTA comes, because a caption cannot
-- say. The owner's rule: keep the ~100 best per niche, read each one from its
-- real transcript, and learn the structure. Built from videos we already have.
--
-- ⚖️ STRUCTURE ONLY. Nothing here stores another creator's words: the deep read
-- keeps closed-vocabulary moves and timings, never the transcript.
--
-- ⚖️ A $50 TOTAL CAP (owner). Every paid call writes `learning_spend`; the
-- worker stops at the cap. Only the owner raises it (LEARNING_SPEND_CAP_USD).
--
-- Files only; applied by hand like the other migrations.

-- ── 1. THE SPEND LEDGER ─────────────────────────────────────────────────────
create table if not exists public.learning_spend (
  id bigserial primary key,
  feature text not null,
  model text,
  usd numeric(12,6) not null default 0 check (usd >= 0),
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  ref text,
  detail jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create index if not exists learning_spend_at_idx on public.learning_spend (at desc);
alter table public.learning_spend enable row level security;

create or replace function public.learning_spend_total()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(usd), 0) from public.learning_spend;
$$;
revoke all on function public.learning_spend_total() from public, anon, authenticated;
grant execute on function public.learning_spend_total() to service_role;

-- ── 2. ONE DEEP READ PER VIDEO ──────────────────────────────────────────────
-- status: done | not_talking_head | no_speech | no_free_transcript | failed
create table if not exists public.corpus_deep_reads (
  gallery_item_id uuid primary key references public.gallery_items(id) on delete cascade,
  version integer not null default 1,
  status text not null,
  niche_key text,
  transcript_source text,
  duration_sec numeric,
  words_per_min numeric,
  look jsonb,
  format text,
  goal text,
  opening text,
  hook_move text,
  hook_sec numeric,
  has_story boolean,
  story_at_sec numeric,
  proof_at_sec numeric,
  cta_type text,
  cta_at_sec numeric,
  close text,
  title_shape text,
  beats jsonb not null default '[]'::jsonb,
  model text,
  cost_usd numeric(12,6) not null default 0,
  attempts integer not null default 1,
  failure text,
  read_at timestamptz not null default now(),
  constraint corpus_deep_reads_status check (status in ('done','not_talking_head','no_speech','no_free_transcript','failed')),
  constraint corpus_deep_reads_beats_array check (jsonb_typeof(beats) = 'array')
);
create index if not exists corpus_deep_reads_niche_idx on public.corpus_deep_reads (niche_key) where status = 'done';
alter table public.corpus_deep_reads enable row level security;

-- ── 3. THE RANKING ──────────────────────────────────────────────────────────
-- Score = views ÷ the account's normal (median of its videos, 3+ videos), else
-- views ÷ the niche's median. Talking-head candidates only: TikTok and YouTube
-- (free transcripts), not flagged as screen recording, and not already found
-- to be something else. A video that drops out makes room for the next one, and
-- a new video that beats #100 takes its place, which is the weekly trickle.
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
       and coalesce(g.niche, '') <> ''
  ), eligible as (
    select * from base
     where k <> '' and coalesce(views, 0) > 0
       and coalesce(read_status, 'none') not in ('not_talking_head', 'no_speech', 'no_free_transcript')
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

-- The next videos to read: in the top N, never read (or one failed attempt),
-- real creators' niches first, then rank 1 of every niche before rank 2, so a
-- cap reached halfway still leaves every niche with its best videos read.
create or replace function public.corpus_deep_read_next(p_limit integer default 2, p_per_niche integer default 100)
returns table (gallery_item_id uuid, niche_key text, niche text, platform text, url text, title text, rnk integer)
language sql stable security definer set search_path = public as $$
  select c.gallery_item_id, c.niche_key, c.niche, c.platform, c.url, c.title, c.rnk
    from public.corpus_ranked(p_per_niche) c
   where c.read_status is null or c.read_status = 'failed'
   order by c.real_niche desc, c.rnk, c.gallery_item_id
   limit greatest(1, least(p_limit, 20));
$$;
revoke all on function public.corpus_deep_read_next(integer, integer) from public, anon, authenticated;
grant execute on function public.corpus_deep_read_next(integer, integer) to service_role;

-- The done reads inside each niche's current top N: what a playbook is built from.
create or replace function public.corpus_top_done(p_per_niche integer default 100)
returns table (niche_key text, niche text, real_niche boolean, duration_sec numeric, words_per_min numeric,
               format text, goal text, opening text, hook_move text, hook_sec numeric, has_story boolean, story_at_sec numeric,
               proof_at_sec numeric, cta_type text, cta_at_sec numeric, close text, title_shape text, beats jsonb)
language sql stable security definer set search_path = public as $$
  select c.niche_key, c.niche, c.real_niche, d.duration_sec, d.words_per_min, d.format, d.goal, d.opening, d.hook_move,
         d.hook_sec, d.has_story, d.story_at_sec, d.proof_at_sec, d.cta_type, d.cta_at_sec, d.close, d.title_shape, d.beats
    from public.corpus_ranked(p_per_niche) c
    join public.corpus_deep_reads d on d.gallery_item_id = c.gallery_item_id
   where d.status = 'done'
   order by c.niche_key, c.rnk;
$$;
revoke all on function public.corpus_top_done(integer) from public, anon, authenticated;
grant execute on function public.corpus_top_done(integer) to service_role;

-- ── 4. THE PLAYBOOK, PER NICHE AND PER GOAL (AND PER BUCKET) ───────────────
-- scope 'niche': scope_key = the niche key (same normalisation as
-- niche_research / niche_reddit). scope 'bucket': scope_key = 'bucket:<bucket>',
-- the fallback for thin niches. goal: one of the writer's eight goals, or null
-- for all goals. key = scope_key, or scope_key || '#' || goal. A playbook exists
-- only with 10+ talking-head reads, so the writer picks niche+goal, then niche,
-- then bucket+goal, then bucket.
-- playbook: see worker/src/learning/deepReadParse.ts `Playbook` (version 2).
create table if not exists public.niche_playbooks (
  key text primary key,
  scope text not null check (scope in ('niche', 'bucket')),
  scope_key text not null,
  goal text,
  label text,
  bucket text,
  videos integer not null default 0,
  playbook jsonb not null,
  computed_at timestamptz not null default now()
);
create index if not exists niche_playbooks_scope_idx on public.niche_playbooks (scope_key, goal);
alter table public.niche_playbooks enable row level security;
comment on table public.niche_playbooks is
  'What the best ~100 talking-head videos of a niche do: hook move and time, opening, story start, proof, '
  'CTA type and position, close, pace, title shape, beat orders. Structure only, never content. Written '
  'by the worker (learning loop), read by the writer. Service role only.';

-- ── 5. PER-PRODUCT RESEARCH (weekly, sourced) ───────────────────────────────
create table if not exists public.product_research (
  -- No owner column: a row belongs to its product and goes when the product does.
  product_entity_id uuid primary key references public.product_entities(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  sources jsonb not null default '[]'::jsonb,
  model text,
  researched_at timestamptz not null default now(),
  constraint product_research_items_array check (jsonb_typeof(items) = 'array')
);
alter table public.product_research enable row level security;

create or replace function public.product_research_due(p_ttl_days integer default 7, p_limit integer default 3)
returns table (product_entity_id uuid, owner_id uuid, name text, type text, niche text, product_url text)
language sql stable security definer set search_path = public as $$
  select p.id, p.owner_id, p.name, p.type,
         coalesce(nullif(btrim(v.profile->>'sub_niche'), ''), v.profile->>'niche'), p.product_url
    from public.product_entities p
    left join public.brand_voices v on v.id = p.voice_id
    left join public.product_research r on r.product_entity_id = p.id
   where p.archived_at is null and coalesce(btrim(p.name), '') <> ''
     and (r.product_entity_id is null or r.researched_at < now() - make_interval(days => greatest(1, p_ttl_days)))
   order by (r.product_entity_id is null) desc, r.researched_at nulls first, p.id
   limit greatest(1, least(p_limit, 20));
$$;
revoke all on function public.product_research_due(integer, integer) from public, anon, authenticated;
grant execute on function public.product_research_due(integer, integer) to service_role;

-- ── 6. HER POSTED VIDEO'S VIEWS, BACK ONTO THE SCRIPT ───────────────────────
-- ⚠️ MEASURED 2026-12-10: 0 views ever saved on a Twin post, and 0 of 8 posts
-- carried a link. The screens now capture the posted link; once a post has its
-- external_url, the account re-scan (which re-reads her own videos into
-- scraped_posts) finds the same video by its platform id and writes its views
-- onto the post and into generation_outcomes, with the same 24 h / 7 d window
-- rule as the social sync (set once, from a reading taken after the window). A post with
-- no link is never guessed at: no caption matching.
create or replace function public.video_key(p_url text)
returns text language sql immutable as $$
  select coalesce(
    substring(p_url from '/video/(\d+)'),
    substring(p_url from '[?&]v=([A-Za-z0-9_-]{11})'),
    substring(p_url from 'shorts/([A-Za-z0-9_-]{11})'),
    substring(p_url from 'youtu\.be/([A-Za-z0-9_-]{11})'),
    substring(p_url from '/(?:reels?|p|tv)/([A-Za-z0-9_-]+)'));
$$;

create or replace function public.post_views_from_scrapes()
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer := 0;
  r record;
begin
  for r in
    select distinct on (p.id) p.id, p.generation_id, coalesce(p.posted_at, p.created_at) as posted_at,
           s.plays, s.likes, s.observed_at
      from public.posts p
      join public.scraped_posts s
        on s.owner_id = p.owner_id and public.video_key(s.url) = public.video_key(p.external_url)
     where p.status = 'posted' and p.external_url is not null and public.video_key(p.external_url) is not null
       and s.plays is not null and s.observed_at is not null
     order by p.id, s.observed_at desc
  loop
    update public.posts set views = r.plays, likes = coalesce(r.likes, likes), stats_synced_at = now()
     where id = r.id and views is distinct from r.plays;
    if r.generation_id is not null then
      update public.generation_outcomes o
         set was_published = true,
             views_24h = case when o.views_24h is null and r.observed_at >= r.posted_at + interval '24 hours' then r.plays else o.views_24h end,
             views_7d  = case when o.views_7d  is null and r.observed_at >= r.posted_at + interval '7 days'   then r.plays else o.views_7d end
       where o.generation_id = r.generation_id;
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.post_views_from_scrapes() from public, anon, authenticated;
grant execute on function public.post_views_from_scrapes() to service_role;
