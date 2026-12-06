-- Rollback for supabase/migrations/0299_question_asks_qe_v2.sql. Drops only what 0299 added.
drop index if exists public.question_asks_owner_request_key_idx;
alter table public.question_asks drop column if exists knowledge_id;
alter table public.question_asks drop column if exists question_kind;
alter table public.question_asks drop column if exists tier;
alter table public.question_asks drop column if exists mode;
alter table public.question_asks drop column if exists source_item;
alter table public.question_asks drop column if exists source_kind;
