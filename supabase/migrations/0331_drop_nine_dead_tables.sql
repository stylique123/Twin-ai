-- 0331 — DROP NINE DEAD TABLES (owner OK, 12 Dec 2026 23:23Z: "go but dont let
-- it break the loop").
--
-- Full audit: /mnt/project-files/cleanup/full-audit-2026-12-13.md. Each table
-- was checked on prod (read-only, 12 Dec) and in the repo before it was listed:
--   * 0 readers and 0 writers in web, shared, edge functions and worker code;
--   * no view, materialized view, cron job or foreign key from a live table;
--   * rows: 0, except mention_searches (88) and shift_searches (19), whose only
--     writers (the mentions / shifts sweeps) were removed on 11 Dec.
--
--   brand_truth_snapshots    0 rows  brand-truth function removed (#1497)
--   creative_transfer_plans  0 rows  code removed (#1570)
--   shadow_runs              0 rows  shadow runs removed (#1460, #1469)
--   templates                0 rows  never written
--   audience_questions       0 rows  never written
--   dna_claims               0 rows  never written
--   mention_searches        88 rows  mentions sweep removed 11 Dec
--   shift_searches          19 rows  shifts sweep removed 11 Dec
--   eval_consents            0 rows  code removed (#1570)
--
-- Functions that only served these tables go with them: mentions_due,
-- shifts_due (queue readers for the removed sweeps) and
-- assert_transfer_plan_lineage (trigger on creative_transfer_plans).
-- Kept: creative_lineage_is_append_only (still on campaign_intents and
-- reference_evidence_sets) and creator_knowledge_touch (shared trigger).
--
-- Idempotent: safe to apply twice. creative_transfer_plans goes before
-- brand_truth_snapshots because of its foreign key.

drop table if exists public.creative_transfer_plans;
drop table if exists public.brand_truth_snapshots;
drop table if exists public.shadow_runs;
drop table if exists public.templates;
drop table if exists public.audience_questions;
drop table if exists public.dna_claims;
drop table if exists public.mention_searches;
drop table if exists public.shift_searches;
drop table if exists public.eval_consents;

drop function if exists public.mentions_due;
drop function if exists public.shifts_due;
drop function if exists public.assert_transfer_plan_lineage() cascade;
