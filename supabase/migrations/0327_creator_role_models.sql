-- ROLE MODELS (owner, 11 Dec; thread "Shape her creator identity from a role model").
--
-- At onboarding she may name up to 2 creators she wants to be like
-- (brand_voices.pre_script_brief.roleModels, 0323). The worker reads each one's
-- best talking-head videos with the SAME deep read the corpus uses
-- (worker/src/learning/deepRead.ts) and keeps only what they add up to: the
-- same playbook shape as niche_playbooks (moves, timings, shares, how the set
-- looks). ⚖️ STRUCTURE AND STYLE ONLY: no transcript, caption or line of theirs
-- is stored, so the writer cannot copy their words.
--
-- The brief is the one source of truth: the worker adds a row for each name in
-- it and deletes rows for names she removed. She reads her own rows (Settings
-- shows "Learning from @x"); every write is the worker's (service role).

create table if not exists public.creator_role_models (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  brand_voice_id uuid not null references public.brand_voices (id) on delete cascade,
  -- What she typed (an @handle or a profile link), as saved in the brief.
  raw text not null check (length(raw) between 1 and 80),
  platform text check (platform is null or platform in ('tiktok', 'instagram', 'youtube')),
  handle text check (handle is null or length(handle) <= 80),
  status text not null default 'queued' check (status in (
    'queued',       -- waiting for the worker
    'ready',        -- playbook built from >= 10 talking-head videos
    'not_enough',   -- fewer than 10 of their best videos are talking-head (told to her)
    'not_found',    -- the handle could not be read
    'unsupported',  -- not a TikTok / Instagram / YouTube handle or link
    'failed'        -- anything else; retried on the next read
  )),
  -- Their niche as read from their captions, and how close it is to hers:
  -- same = everything structural may carry over; near = structure and pace only;
  -- far = pace and how the set looks only (roleModelMerge.ts).
  niche text check (niche is null or length(niche) <= 120),
  match text check (match is null or match in ('same', 'near', 'far')),
  videos_seen integer not null default 0 check (videos_seen >= 0),
  videos_read integer not null default 0 check (videos_read >= 0),
  -- niche_playbooks.playbook shape (worker/src/learning/deepReadParse.ts buildPlaybook + set).
  playbook jsonb,
  -- A short plain summary for her ("fast hooks, story first"). Built from the playbook.
  summary text check (summary is null or length(summary) <= 160),
  cost_usd numeric not null default 0 check (cost_usd >= 0),
  failure text check (failure is null or length(failure) <= 200),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (brand_voice_id, raw)
);
create index if not exists creator_role_models_due on public.creator_role_models (status, read_at);
create index if not exists creator_role_models_owner on public.creator_role_models (owner_id);
alter table public.creator_role_models enable row level security;
drop policy if exists creator_role_models_owner_read on public.creator_role_models;
create policy creator_role_models_owner_read on public.creator_role_models
  for select to authenticated using (owner_id = auth.uid());
-- Writes are service-role only (the worker).
revoke insert, update, delete, truncate, references, trigger on public.creator_role_models from anon, authenticated;

comment on table public.creator_role_models is
  'Creators she wants to be like (pre_script_brief.roleModels). Structure and style only, never their words: '
  'the playbook has the niche_playbooks shape. Written by the worker, read by the writer and Settings.';
