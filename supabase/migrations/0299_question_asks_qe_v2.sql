-- QE v2 (Question Engine v2, backend): each question shown on the final path records where it came from and, once answered,
-- the creator_knowledge row her answer was saved as. Additive and nullable: existing rows and the old path are unchanged.
-- Rollback: supabase/rollbacks/0299_question_asks_qe_v2.down.sql
alter table public.question_asks add column if not exists source_kind text;   -- what the question is about: 'story' | 'product' | 'request' | 'piece' | ...
alter table public.question_asks add column if not exists source_item text;   -- the item it asks about (story row id, product id, or request slug)
alter table public.question_asks add column if not exists mode text;          -- build mode: 'product' | 'reference' | 'idea'
alter table public.question_asks add column if not exists tier text;          -- 'deepen' | 'gaps' | 'first_story' | 'card_stop' | 'thin'
alter table public.question_asks add column if not exists question_kind text; -- the question's kind: 'story' | 'opinion' | 'product_fact' | 'steps' | ...
alter table public.question_asks add column if not exists knowledge_id uuid references public.creator_knowledge (id) on delete set null; -- her saved answer

create index if not exists question_asks_owner_request_key_idx on public.question_asks (owner_id, request_key);
