-- STAGING ONLY. Indexes on the foreign-key columns that a retention delete
-- of one generation has to search. Without them, Postgres scans the whole
-- referencing table for every deleted parent row.
--
-- Measured on staging, 10 Dec 2026 (66k test media, 62k capture intents):
--   source_capture_intents.generation_id      ~4.0 s per lookup
--   generations.approved_edit_project_id      ~2.0 s per lookup
-- Phase 2's G6 ("retention cascade is permitted") deletes one generation
-- through the service role, whose statement timeout is 8 s. When staging is
-- busy the cascade passes 8 s (9.7 s on run 48326169835) and G6 goes red.
--
-- This file is applied to staging by staging-integration.yml and is never a
-- migration, so production is untouched. IF NOT EXISTS makes every run after
-- the first a no-op. Each index here is plain and small, and builds in seconds.

create index if not exists staging_ci_source_capture_intents_generation_id_idx
  on public.source_capture_intents (generation_id);
create index if not exists staging_ci_generations_approved_edit_project_id_idx
  on public.generations (approved_edit_project_id);
create index if not exists staging_ci_script_attempts_generation_id_idx
  on public.script_attempts (generation_id);
create index if not exists staging_ci_posts_generation_id_idx
  on public.posts (generation_id);
create index if not exists staging_ci_edit_director_decisions_director_call_id_idx
  on public.edit_director_decisions (director_call_id);
create index if not exists staging_ci_edit_outputs_edit_plan_id_idx
  on public.edit_outputs (edit_plan_id);
