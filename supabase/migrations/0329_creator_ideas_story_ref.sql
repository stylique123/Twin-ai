-- Second brain (owner approved 12 Dec 2026): an idea names the story of hers it
-- starts from, so Create can show "Your story: ..." and the writer can lead with it.
-- Text, not a foreign key: it holds a creator_knowledge id or "passage:<story_passages id>".
alter table public.creator_ideas add column if not exists story_ref text;
comment on column public.creator_ideas.story_ref is
  'Her story this idea starts from: creator_knowledge.id or passage:<story_passages.id>. Null = not built on one of her stories.';
