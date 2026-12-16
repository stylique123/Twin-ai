// THE STAGING MATRIX'S MIGRATION LIST DRIFTS, AND THE SYMPTOM NEVER LOOKS LIKE
// THE CAUSE.
//
// `staging-integration.yml` applies a HAND-MAINTAINED list of migrations before
// running the editor end to end. Its own comments record the list falling
// behind three times, and each time the failure was unrecognisable:
//
//   0100  the analyze stage began writing an `alignment` component; without the
//         migration `editor_record_analysis` rejected it, and run 215 timed out
//         four times with the project stuck in `analyzing`.
//   0104  the glossary reader landed the day after the last green matrix; run
//         220 died with "Could not find the table 'public.brand_glossary_terms'"
//         on every attempt and Phase 3 timed out with the project `queued`.
//   0110/
//   0111  found by this author before they could bite — staging could not
//         exercise reference provenance or the approval binding at all, so the
//         gate protecting those changes was blind to them. A green tick that
//         implies coverage it does not have is worse than an absent gate.
//
// Every one of those presented as a HARNESS TIMEOUT. Nothing in the diff
// mentioned a migration. The list is exactly the kind of thing a person cannot
// be relied on to update, because the cost of forgetting arrives later, wearing
// someone else's face.
//
// ── WHAT THIS ENFORCES, AND WHAT IT DELIBERATELY DOES NOT ─────────────────
//
// NOT "apply every migration". Staging is a purpose-built editor test bed with
// no brand tables, and many migrations legitimately cannot run there. Demanding
// them all would be a rule the repo has to break on day one, and a rule that
// gets broken is a rule that gets deleted.
//
// Instead: every migration NEWER than the newest one in the list must be either
// APPLIED or EXPLICITLY EXCLUDED WITH A REASON. That converts "nobody noticed"
// into "someone wrote down why", which is the only difference between an
// omission and a decision — the same shape as `SERVER_ONLY` in the row-drift
// guard.
//
// An exclusion naming a migration that does not exist ALSO fails, so the list
// cannot rot into a set of names that excuse nothing.
//
// ── ⚠️ AN EXCLUSION IS A DEBT, NOT A DISMISSAL ────────────────────────────
//
// EXCLUDING A MIGRATION HERE MEANS NOTHING WILL EVER APPLY IT ANYWHERE. That is
// the whole cost and it went uncollected: on 2026-08-11, `0120_product_entities`
// and `0121_creator_knowledge` were found committed and NOT PRESENT IN
// PRODUCTION — the live ledger ended at 0119. Both were excluded below for a
// correct reason (their FK target is a staging fixture applied after the
// migration loop). Because they never ran on staging, nobody noticed they had
// never run in production either, and the branch that reads `product_entities`
// was one merge away from returning 503 on EVERY blueprint generation.
//
// So when you exclude a migration, you are taking on a manual apply. Say so in
// the reason, and do not ship code that reads the new tables until it is done.
// This guard cannot check production — it has no credentials and should not
// have any — which is exactly why the obligation has to be written down here.
//
//   node scripts/ci/check_staging_migration_coverage.mjs            # live
//   node scripts/ci/check_staging_migration_coverage.mjs --selftest # fixtures
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const REPO = join(fileURLToPath(import.meta.url), '..', '..', '..')
const WORKFLOW = join(REPO, '.github', 'workflows', 'staging-integration.yml')
const MIGRATIONS = join(REPO, 'supabase', 'migrations')

/**
 * Migrations the matrix deliberately does NOT apply, each with the reason.
 *
 * A migration belongs here when staging genuinely cannot host it or the editor
 * genuinely never reads it. "We did not get to it" is not a reason — that is
 * the case this guard exists to surface.
 */
export const EXCLUDED = {
  '0325_reddit_failed_runs_retry':
    'Learning loops L5 fix: niche_reddit_due() now makes a failed Reddit run (refused, aborted, HTTP error) due again after 12 hours; real empty answers keep 7 days. Function only; the editor matrix never runs the brain sweep; NOT yet applied (file only, owner applies by hand).',
  '0319_post_views_and_comments_due':
    'Home views and comments (owner 10 Dec): post_view_checks, post_views_due() and a new comments_due(). Read posts/brand_voices/scraped_posts/comment_reads and video_key from 0315, which staging does not have; the editor matrix never runs the brain sweep. NOT yet applied (file only, owner applies by hand after 0315).',
  '0338_gallery_recreatable_only':
    'Gallery shows only checked, recreatable videos: new gallery_facts table (service role only), gallery_facts_next(), and gallery_for_me redefined (known length <= 90 s, verified talking head, her niche only; adds goal and has_story). Reads gallery_items/corpus_deep_reads/reference_content_profiles like 0320 and 0328, which staging does not have (gallery_items is guarded off in staging); read by the Gallery page and the worker gallery-facts sweep only. full-loop-check applies it from zero. NOT yet applied on prod (owner applies by hand).',
  '0328_gallery_only_what_create_accepts':
    'Replaces gallery_for_me again (same signature): only talking heads of 90 s or less in English, and an other_niche fallback only when her niche has none. Reads gallery_items/corpus_deep_reads/reference_content_profiles like 0320, which staging does not have (gallery_items is guarded off in staging); read by the Gallery page only, which the editor matrix never opens. NOT yet applied (file only, owner applies by hand).',
  '0320_gallery_shows_her_niche_talking_heads':
    'Replaces gallery_for_me (her niche label first, talking heads only, best first) and corpus_ranked (skips known non-talking-head and non-English videos), and adds the not_english corpus_deep_reads status; read by the Gallery page and the worker corpus deep read only. Reads gallery_items/corpus_reads/reference_content_profiles/corpus_deep_reads, which staging does not have; the editor matrix never touches them. NOT yet applied (file only, owner applies by hand).',
  '0315_corpus_top100_playbooks':
    'Learning loop (owner 10 Dec): learning_spend ledger, corpus_deep_reads, niche_playbooks, product_research and their service-role ranking functions. Read gallery_items/brand_voices/product_entities, which staging does not have (gallery_items is guarded off in staging); the editor matrix never touches them. NOT yet applied (file only, owner applies by hand).',
  '0313_learning_loops_weekly':
    'Learning loops L6: one read-only report function over corpus_reads, scraped_posts, generations, generation_outcomes and niche_reddit. The editor matrix never calls it or reads those tables; NOT yet applied (file only, owner applies by hand).',
  '0312_niche_reddit_active_weekly':
    'Learning loops L5: niche_reddit_due() picks the next active niche for the worker Reddit refresh (brain sweep, off unless NICHE_REDDIT_ENABLED). Function only; the editor matrix never runs the brain sweep; NOT yet applied (file only, owner applies by hand).',
  '0311_account_rescan_due':
    'Learning loops L3: account_rescan_due() picks real voices due a monthly scrape_dna re-read. Function only; the editor matrix never runs the brain sweep or DNA scans; NOT yet applied (file only, owner applies by hand).',
  '0310_corpus_views_saved_and_scored':
    'Learning loops L1: backfills corpus_reads.views and adds views_vs_normal + corpus_score_views(). Staging does not hold the niche-brain corpus (0227 is excluded) and the editor matrix never reads it; NOT yet applied (file only, owner applies by hand).',
  '0314_a_saved_take_means_she_filmed_it':
    'Learning loop W2: AFTER triggers on generations (take/source/approved output/accepted final) and edit_projects mark the unanswered generation_outcomes row filmed, plus a one-time backfill. The editor matrix never reads was_filmed; checked on staging by hand in its own slot. NOT yet applied (file only, owner applies by hand).',
  '0309_calendar_and_results':
    'Calendar + Results (T22): nullable avg_watch_seconds / retention_pct on posts and post_stat_snapshots, plus an owner/scheduled_for index. Only the social function reads or writes them; the editor matrix never touches posts. NOT yet applied (file only, owner applies by hand).',
  '0318_the_referral_cap_production_never_got':
    'Puts back 0031\'s redeem_referral (25-referral cap per referrer) that production never got (found by deploy-drift, 10 Dec). Function body only; 0021/0031 are not in the matrix list and the editor never redeems referrals. NOT yet applied (file only, owner applies by hand).',
  '0308_drop_tmp_visual_baseline_pro':
    'Drops the one-off scratch table tmp_visual_baseline_pro, which nothing reads or writes; the editor matrix never touches it. NOT yet applied (file only, owner applies by hand).',
  '0307_a_running_scan_is_not_stuck':
    'Security audit #17: reap_stuck_scrape_dna fails a running scrape_dna job only after the 40-minute lease, and reap_stuck_dna_builds skips voices with a live scrape_dna job. Function bodies only; the editor matrix never runs DNA scans or these crons; NOT yet applied (file only, owner applies by hand).',
  '0306_a_post_points_only_at_her_own_video':
    'Security audit #14: posts insert/update policies also require media_path in the owner\'s folder and generation/edit project/output asset visible to the caller. The editor matrix never writes posts as a user; NOT yet applied (file only, owner applies by hand).',
  '0305_only_twin_changes_a_voice_status':
    'Security audit #13: BEFORE UPDATE trigger on brand_voices lets a signed-in user change status only from building to ready (the manual voice form); service role unaffected. Staging has no brand_voices fixture path that writes status as a user and the editor never does; NOT yet applied (file only, owner applies by hand).',
  '0304_a_job_that_kills_the_worker_stops':
    'Security audit #8: claim_job fails a stale running job that used all its attempts and only re-picks one with attempts left. The matrix does not apply 0004/0066 (staging\'s claim_job comes from its fixture), so this body change is not applied there either; NOT yet applied (file only, owner applies by hand).',
  '0303_one_rate_check_at_a_time':
    'Security audit #6: check_rate_limit takes a per-(user, action) advisory lock so simultaneous calls cannot all pass. Function-body change only; the editor matrix never calls check_rate_limit and 0003 is not in its list. NOT yet applied (file only, owner applies by hand).',
  '0302_a_profile_is_read_by_who_can_see_the_video':
    'Security audit #4: replaces the `using (true)` read policy on reference_content_profiles with "caller can see the URL in gallery_items, scraped_posts, generations or her ingest jobs". Staging has no gallery or scraped_posts tables and the editor never reads reference profiles as a user; NOT yet applied (file only, owner applies by hand).',
  '0301_an_invite_asks_and_a_teammate_can_leave':
    'Security audit #1: plan checks on create/accept_workspace_invite and a member-leave policy on workspace_members. Staging has no workspace or profiles tables (0049 is not applied there) and the editor never reads them; NOT yet applied (file only, owner applies by hand).',
  '0300_a_reference_row_is_written_by_the_server':
    'Security audit #7: drops the "gallery own insert" policy and revokes insert on gallery_items from anon/authenticated, guarded on to_regclass. Staging has no gallery_items table and the editor never reads it; NOT yet applied (file only, owner applies by hand).',
  '0299_question_asks_qe_v2':
    'Six additive nullable columns on question_asks (where each question came from, and the saved answer it led to) and an index on (owner_id, request_key), for the Question Engine v2 final path (FACTS_ONLY_WRITER, default off, panel and test accounts only); NOT yet applied (file only, Eashah applies it before merge; rollback in supabase/rollbacks/). The editor never reads them.',
  '0298_facts_only_ledger':
    'Additive nullable columns (creator_knowledge.question_text/topic_key, question_asks.topic_key/request_key) and two partial indexes for the facts-only writer (FACTS_ONLY_WRITER, default off, panel and test accounts only); NOT yet applied (file only, owner applies by hand). The editor never reads them. No staging-only surface.',
  '0297_writer_usage_ledger':
    'Service-role-only price row (gemini-embedding-001) and the ai_cost_by_day view over ai_usage_ledger; applied by hand. No staging-only surface.',
  '0295_apify_tiers_billing_cycle':
    'Adds a tier column to the service-role-only Apify spend ledger, apify_reserve_tiered (creator reads record-only, batch jobs capped per 22nd-to-22nd cycle with the anomaly breaker) and the apify_cycle_report view; NOT yet applied (file only, owner applies by hand). The editor never calls Apify. No staging-only surface.',
  '0294_apify_spend_ledger':
    'Service-role-only Apify spend ledger and apify_reserve hard stops (RLS on, no policies) plus the apify_cost_report view; applied in prod. Superseded for limits by 0295. The editor never calls Apify. No staging-only surface.',
  '0293_canary_feedback':
    'canary feedback table for the owner\'s canary account (scripts and Result screen only); staging is the editor test bed and runs no canary',
  '0292_check_line_source':
    "Widens creator_knowledge_source_check to allow 'check_line' (CHECK THIS LINE, trial only); NOT yet applied (file only, owner applies before CHECK_LINE_KILL is lifted for the trial). The editor never reads it. No staging-only surface.",
  '0296_consent_records_and_data_deletion':
    'Consent record, user data deletion request and service-role processor; NOT yet applied (file only, owner applies by hand after counsel signs off on the notice). Web side behind VITE_PRIVACY_NOTICE, default OFF. No staging-only surface.',
  '0291_release_flags':
    'Service-role-only release registry and kill switch (RLS on, no policies), seeded S0 everywhere, plus the `shadow` traffic tag on ai_usage_ledger; NOT yet applied (file only, owner applies by hand with 0290 before any component reaches S1). Read by the edge only when RELEASE_REGISTRY_SOURCE=table. No staging-only surface.',
  '0290_shadow_runs':
    'New service-role-only table (RLS on, no policies) for release S1 shadow comparisons; NOT yet applied (file only, owner applies by hand before any component reaches S1). Nothing reads or writes it yet. No staging-only surface.',
  '0289_audience_pain_map':
    'Service-role-only table (RLS on, no policies) for hand-written audience pain rows; NOT yet applied (file only, owner applies by hand). Written only by the ops importer; the editor never reads it. No staging-only surface.',
  '0288_metrics_exclude_panel_test_accounts':
    'Data-room rollups (metrics_overview, activation_funnel, retention_curve, founder_metrics) re-created to exclude app_metadata-tagged test accounts, plus two service-role helpers; NOT yet applied (file only, owner applies by hand). Read only by admin-metrics; no staging-only surface.',
  '0287_ai_model_prices':
    'Service-role-only price table (seeded, UNCONFIRMED) and two read views over ai_usage_ledger and generations; applied live by hand 2026-10-10 (owner rule). No staging-only surface.',
  '0286_ai_usage_ledger':
    'New service-role-only table (RLS on, no policies); applied live by hand 2026-10-10 (owner rule). Written by the worker job loop only. No staging-only surface.',
  '0285_brief_pillars_background':
    'Re-creates is_pre_script_brief with two more admitted keys (contentPillars array, background string); applied live by hand 2026-10-10 (owner rule). Widening only. No staging-only surface.',
  '0284_story_passages':
    'New service-role-only table (RLS on, no policies); applied live by hand 2026-10-10 (owner rule). Written for every creator by remine_knowledge (11 Dec); generate-blueprint reads complete stories. No staging-only surface.',
  '0283_lessons_synthetic':
    'One boolean column (default false) on creator_lessons; applied live by hand 2026-10-08 (owner rule). Readers tolerate its absence. No staging-only surface.',
  '0282_superseded_facts':
    'Three nullable columns on creator_knowledge and the writer view replaced in place with one more filter; applied live by hand 2026-10-06 (owner rule). No staging-only surface.',
  '0281_one_private_list':
    'Re-creates the 0273 private-flag triggers from the one shared list; same tables and readers as 0273.',
  '0280_nothing_like_that_happened':
    'Widens one CHECK on question_asks, read and written by generate-blueprint only. The editor never reads it.',
  '0279_private_by_meaning':
    'One creator_knowledge column read and written by a worker job only. The editor never reads it.',
  '0278_permits_are_private':
    'A creator_knowledge trigger plus a one-time re-classification; read by generate-blueprint only. The editor never reads it.',
  '0277_every_question_remembers_how_it_went':
    'A new table written and read only by generate-blueprint (spec questions log); applied to production by hand. The editor never reads it.',
  '0276_reddit_is_a_niche_source':
    'A new worker-only niche table (Reddit research); applied to production by hand. Staging runs no worker sweep, so it has nothing to read.',
  '0275_the_database_is_not_a_busy_loop':
    'Adds indexes (gallery_items/generations created_at, brain_notes HNSW, reaper partials), re-creates brain_brief_scoped with hnsw.ef_search, slows the reaper/liveness crons and trims cron.job_run_details; read by the worker, generate-blueprint and pg_cron only. The editor never reads it.',
  '0273_private_is_decided_when_stored':
    'Widens the creator_knowledge sensitive word list, moves private brand_voices.profile list entries to private_items on write, and re-classifies existing rows of both; read by generate-blueprint and the plan screen only. The editor never reads it.',
  '0274_her_corrections_reach_storage':
    'Adds script_ratings.corrections_at and clears it in the relearn trigger; written and read by the worker correction pass only. The editor never reads it.',
  '0272_batch_results_judge':
    'Adds script_batch_results.judge, written by the manual script-batch workflow and read by the audit only. The editor never reads it.',
  '0271_batch_scripts_get_the_persona_test':
    'Replaces audience_untested so heartbeat generations recorded in script_batch_results are persona-tested; read by the worker only. The editor never reads it.',
  '0270_script_batch_results':
    'Adds script_batch_results, written by the manual script-batch workflow with the service key and read by the audit only. The editor never reads it.',
  '0269_gallery_matches_on_her_words':
    'Replaces gallery_for_me with core-word matching (her head noun and distinctive words, generic words ignored, bucket-only dropped); read by the Gallery only. The editor never reads it.',
  '0268_every_fact_knows_what_it_is_for':
    'Adds creator_knowledge.serves / serves_basis / serves_at, fact_purpose_votes, and appends serves to creator_knowledge_writable; read by generate-blueprint, the plan screen and the worker. The editor never reads them.',
  '0267_angle_picks_are_lessons':
    'Adds the angle_pick lesson source and generations.angle_lesson_at; written and read by the worker\'s lesson learner only. The editor never reads them.',
  '0266_a_second_correction_is_an_alarm':
    'Adds lesson_misses and record_lesson_miss(); written by the worker\'s lesson learner and read by My Twin only. The editor never reads them.',
  '0265_every_fact_has_a_scope':
    'Adds creator_knowledge.fact_scope / brand_id, scope_fact() and a before-insert trigger, backfills every row, and appends both columns to creator_knowledge_writable; read by generate-blueprint only. The editor never reads them.',
  '0263_comments_become_candidates':
    'Adds comment_candidates / comment_reads, decide_comment and comments_due, and the \'comment\' knowledge source; read by My Twin, the worker and generate-blueprint only. The editor never reads them.',
  '0264_definer_functions_are_not_public':
    'Revokes EXECUTE from anon on four SECURITY DEFINER RPCs that no migration meant to expose '
    + '(panel_answers_pending, niche_research_due, merge_sub_niches, ensure_review_token); '
    + 'grants only, no schema change, and the editor calls none of them.',
  '0262_sub_niches_merge':
    'Adds corpus_reads.sub_niche_canonical + merge_sub_niches() and lets gallery_for_me match on it; read by the worker brain and the Gallery only. The editor never reads them.',
  '0261_views_against_her_normal':
    'Adds brain_notes.outcome_lift and ranks niche notes by views over the creator\'s median plays (brain_learn, brain_brief_scoped); read by generate-blueprint and the worker only. The editor never reads them.',
  '0260_a_fact_knows_its_product':
    'Adds creator_knowledge.product_entity_id (recreating creator_knowledge_writable) with a backfill; read by generate-blueprint only. The editor never reads it.',
  '0259_niches_research_themselves':
    'Adds niche_research + niche_research_due, widens the new-niche discovery trigger to thin niches (<12 videos), and leaves fabrication-tagged ratings out of brain_learn credit; read by the worker brain and generate-blueprint only. The editor never reads it.',
  '0258_gallery_reads_the_brain':
    'Enables pg_trgm and adds the gallery_for_me RPC (the Gallery ranked by the read corpus sub-niche/topic); read by the Gallery page only. The editor never reads it.',
  '0257_panel_closes_the_loop':
    'Adds audience_tests needs_her/working/unverified/out_of_scope, the answer_panel_question and panel_answers_pending RPCs, and a panel-version condition in panels_due; read by the worker audience test and the script page only. The editor never reads them.',
  '0256_corpus_hook_moves':
    'Adds nullable corpus_reads.hook_move and hook_gap (the finer hook labels from the creator-family research); written by the worker corpus sweep only. The editor never reads them.',
  '0255_private_by_model_or_word':
    'Widens the creator_knowledge sensitive word list and ORs in the extractor\'s own private flag; read by generate-blueprint and the plan screen only. The editor never reads it.',
  '0254_her_jobs_first':
    'Sets jobs.priority by type on insert (creator jobs 50, background -10) so creator work is claimed first; changes only claim ORDER, never what an editor job does.',
  '0253_she_left_it_out':
    'Adds creator_knowledge.creator_excluded_at and adds it to the creator_knowledge_writable view; read by generate-blueprint and the plan screen only. The editor never reads it.',
  '0252_private_facts_behind_a_view':
    'Flags private creator_knowledge rows (sensitive) and adds the creator_knowledge_writable view read by generate-blueprint only. The editor never reads it.',
  '0251_lessons_heard_and_scope':
    'Adds creator_lessons.heard and switches off one-off lessons; read by generate-blueprint and What Twin knows only. The editor never reads it.',
  '0250_twin_learns_from_her':
    'Adds creator_lessons (what Twin learned from her ratings, test viewers and hook picks) and lessons_at markers; '
    + 'written by the worker learner, read by generate-blueprint and What Twin knows. The editor never reads it.',
  '0249_audience_improved':
    'Adds audience_tests.improved (what the test viewers changed before the creator saw the script); '
    + 'written by the worker and read by the Result page only. The editor never reads it.',
  '0248_brand_claim_bans':
    'Adds brands.forbidden_claims (claims a brand\'s scripts must never make), read by generate-blueprint '
    + 'and the Product Library only. The editor never reads it.',
  '0247_ideas_in_idea_mode':
    'Idea basis/ready/event_day columns, creator_seasonal_ideas and the fold/ideas_due functions for the '
    + 'Ideas-for-you redesign; read by the worker idea writer and the studio only. The editor never reads it.',
  '0246_outstand_publishing':
    'Adds publishing columns (provider, title, media_path, external_post_id), post_stat_snapshots and the '
    + 'post-media bucket for the Outstand path; production-only (needs OUTSTAND_API_KEY). The editor never reads it.',
  '0245_niche_comment_questions':
    'Adds `niche_comment_reads` and `niche_comment_due`; used only by a production worker sweep that '
    + 'needs YOUTUBE_API_KEY. The editor never reads it.',
  '0244_when_she_said_it':
    'Adds `creator_knowledge.video_posted_at` (+ a stamping trigger), `creator_shifts`, `shift_searches`, '
    + '`decide_shift` and `shifts_due`; used by a production worker sweep. The editor never reads it.',
  '0243_found_you_elsewhere':
    'Adds `creator_mentions`, `mention_searches`, `decide_mention` and `mentions_due`; filled by a '
    + 'production worker sweep (grounded search). The editor never reads it.',
  '0242_customer_reviews':
    'Adds nullable `product_entities.customer_reviews`; written by the extractor, read by the writer '
    + 'with its own fail-open select. The editor never reads it.',
  '0241_her_replies':
    'Adds `her_reply`/`reply_filed_at` to `post_questions` and allows source \'reply\' on '
    + '`creator_knowledge`; filled only by the production social cron. The editor never reads it.',
  '0240_post_questions':
    'Adds `post_questions` and `posts.questions_synced_at`; filled by the production-only social '
    + 'cron (no platform keys on staging). The editor never reads it.',
  '0239_views_back':
    'Adds `stats_synced_at` to `posts`; the social stats sync is production-only (no platform keys on '
    + 'staging). The editor never reads it.',
  '0238_product_shape_from_photo':
    'Adds `shape_checked_at` to `product_entities`; inherited exclusion — `0120_product_entities` '
    + 'is excluded, so staging has no such table.',
  '0237_retest_with_her_panel':
    'Re-test selection for the test-viewer panel (0235/0236 family, excluded; tables absent on '
    + 'staging). The editor never reads them.',
  '0236_her_panel':
    'Fixed test-viewer panel per voice (0235/0227 family, excluded; brain tables absent on '
    + 'staging). The editor never reads them.',
  '0235_test_viewers':
    'Test-viewer panel + corpus read retries (0227 family, excluded; brain tables absent on '
    + 'staging). The editor never reads them.',
  '0234_is_it_still_for_sale':
    'Adds availability columns to `product_entities`; inherited exclusion — `0120_product_entities` '
    + 'is excluded, so staging has no such table.',
  '0233_what_she_thought_of_it':
    'script_ratings + niche-brain learner changes (0227 family, excluded; brain tables absent on '
    + 'staging). The editor never reads them.',
  '0232_ideas_for_her':
    'Owner-scoped `creator_ideas` written by the niche-brain worker (0227 family, excluded) and '
    + 'read by the Create screen; references product_entities, which staging does not have.',
  '0231_what_the_world_is_talking_about':
    'One worker-written table read by generate-blueprint for the niche brain (0227 family, '
    + 'excluded); the editor never reads it.',
  '0230_the_brain_learns':
    'Extends the niche-brain tables (0227, excluded: staging has no `gallery_items`) and adds '
    + '`own_post_reads` over `scraped_posts`; the editor reads none of it.',
  '0229_what_is_rising_and_what_she_already_did':
    'Two read-only RPCs over corpus_reads/gallery_items and creator tables, inheriting 0227\'s '
    + 'exclusion: staging has no `gallery_items`.',
  '0228_the_brain_reaches_the_script':
    'Adds one RPC over `brain_notes`, inheriting 0227\'s exclusion: staging has no '
    + '`gallery_items`, so it has no brain tables for this to read.',
  '0227_the_niche_brain':
    'New corpus_reads / brain_notes / brain_links tables read only by the worker sweep and, later, '
    + 'the script strategist; the editor never reads them. Requires `gallery_items`, which staging '
    + 'does not have (corpus_reads references it).',
  '0226_the_closest_ones_on_her_shop':
    'Adds nullable `product_entities.lookup_candidates` (jsonb). Inherited exclusion, same as 0225: '
    + '`0120_product_entities` is excluded, so staging has no such table.',
  '0225_what_only_she_knows_about_it':
    'Adds nullable `product_entities.creator_stories` (jsonb) for three optional per-product '
    + 'answers the creator types. THE EXCLUSION IS INHERITED, NOT A NEW JUDGEMENT: '
    + '`0120_product_entities` is itself excluded, so staging has no such table and the '
    + '`alter table` would fail on its first line rather than pass vacuously. '
    + '⚖️ NOTHING BREAKS BY WAITING: the web app and generate-blueprint read the '
    + 'column in a separate best-effort query, so an unapplied migration costs the answers '
    + 'and never the library or a generation. ',
  '0224_a_brand_and_the_things_it_sells':
    'Adds `brands` and `product_entities.brand_id` so a creator\u2019s business is a parent '
    + 'row her products point at, not a product type that changed nothing. THE EXCLUSION IS '
    + 'INHERITED, NOT A NEW JUDGEMENT: `0120_product_entities` is itself excluded, so staging '
    + 'has no `product_entities` and the `alter table` would fail rather than pass vacuously. '
    + '\u2696\ufe0f NOTHING BREAKS BY WAITING: `brand_id` is nullable, and the writer reads a '
    + 'brand only when one is linked AND confirmed, so an unapplied migration costs the brand '
    + 'block and never the product. ',
  '0223_a_type_the_database_had_never_heard_of':
    'Recreates `product_entities_type_known` with `BUSINESS`, which #967 added to '
    + '`ENTITY_TYPES` and not to the CHECK \u2014 so the picker offered "My whole business, '
    + 'not one product", the row was built, and the constraint would have refused it. '
    + 'Merged, deployed and dead on first use; found by reading `pg_constraint` on '
    + 'production after the merge, because every test mocks `supabase` and never asked the '
    + 'one authority that would have said no. THE EXCLUSION IS INHERITED, NOT A NEW '
    + 'JUDGEMENT: `0120_product_entities` is itself excluded, so staging has no such table '
    + 'and the `alter table` would fail on its first line rather than pass vacuously. '
    + '\u2696\ufe0f AND THE CLASS IS COVERED WHERE STAGING CANNOT COVER IT: '
    + '`check_enum_constraint_parity` compares every such list against its CHECK on every '
    + 'PR, reading the migrations rather than a database, so the next member cannot drift '
    + 'even while this table stays out of the matrix. ',
  '0222_the_offer_belonged_to_the_product_not_the_account':
    'Adds `product_entities.offer` so the offer belongs to the PRODUCT rather than the '
    + 'ACCOUNT. 52 of 54 ready voices carry a scanned `profile.offer` \u2014 one sentence per '
    + 'account, written by a model, editable nowhere \u2014 and a creator with two products had '
    + 'one offer between them. THE EXCLUSION IS INHERITED, NOT A NEW JUDGEMENT: '
    + '`0120_product_entities` is itself excluded, so staging has no such table and the '
    + '`alter table` would fail on its first line rather than pass vacuously. '
    + '\u2696\ufe0f NOTHING BREAKS BY WAITING. The column is nullable and nothing is '
    + 'backfilled, so until it lands the writer\u2019s offer chain reads exactly what it read '
    + 'before; both the web loader and the blueprint read carry a narrow retry keyed on the '
    + 'column name, so an unapplied migration costs the offer LINE and never the product. ',
  '0221_two_people_cannot_both_own_one_account':
    'Adds `brand_voices.ownership` + `ownership_asked_at` (\u00a7R), the conflict index, the '
    + 'restamp trigger and the `voice_ownership_conflicts()` reader, so a creator can ANSWER '
    + '\u201cis this your account?\u201d for a handle another owner also claims \u2014 six such '
    + 'handles cover 20 ready voices, and the false claim feeds a stranger\u2019s sentences to the '
    + 'writer as the creator\u2019s own. THE EXCLUSION IS INHERITED, NOT A NEW JUDGEMENT: the '
    + 'restamp trigger updates `public.transcripts`, which staging does not have (0004 creates it '
    + 'far outside the matrix \u2014 the same reason 0135, 0169 and 0220 are excluded). '
    + '\u26a0\ufe0f AND \u00a7P APPLIES: an excluded migration\u2019s first execution IS '
    + 'production, so this one was read against the real schema before applying rather than trusted '
    + 'because CI was green. '
    + '\u2696\ufe0f NOTHING BREAKS BY WAITING. `ownership` defaults to `unverified`, which behaves '
    + 'exactly as before the column existed; the worker\u2019s stamp read and the client\u2019s '
    + 'conflict read both degrade to the pre-0221 behaviour when the column or function is absent. '
    + 'Only an explicit \u201cno\u201d changes anything, and nobody can give one until this lands. ',
  '0220_ten_accounts_one_pool_and_the_writer_read_all_ten':
    'Adds `brand_voice_id` to `public.transcripts` (plus an index and a backfill) so the '
    + 'style compiler and the re-miner stop reading ONE OWNER\u2019S TEN VOICES as one '
    + 'creator. THE EXCLUSION IS INHERITED, NOT A NEW JUDGEMENT: staging has no '
    + '`public.transcripts` \u2014 0004 creates it far outside the matrix, which is why '
    + '0169 and 0135 are excluded for the same table \u2014 so the `alter table` would '
    + 'fail on its first line with `relation "public.transcripts" does not exist` rather '
    + 'than pass vacuously. It also references `public.brand_voices`, absent for the same '
    + 'reason. '
    + '\u26a0\ufe0f MANUAL APPLY, PENDING. Order-independent: it adds a column no other '
    + 'pending migration touches and replaces no function. '
    + '\u26a0\u26a0 UNAPPLIED IT COSTS NOTHING AND LOSES NOTHING, WHICH IS DELIBERATE: '
    + 'both readers and the writer carry a narrow retry keyed on the column name, so '
    + 'until the apply lands the speech is still STORED (counted `stored_unattributed`) '
    + 'and still READ with the owner-wide scope it has always had. The mixing is only '
    + 'FIXED by applying it; nothing breaks by waiting. ',
  '0219_she_confirmed_what_we_had_she_did_not_answer_the_question':
    'Adds `creator_confirmed_at` to `creator_knowledge`, so the story screen can let a '
    + 'creator VERIFY an extracted row without that counting as ANSWERING the question. '
    + '`0121_creator_knowledge` is itself EXCLUDED, so staging has no such table and the '
    + 'statement would fail on its first line rather than pass vacuously. THE EXCLUSION '
    + 'IS INHERITED from 0178/0214, not a new judgement. '
    + '\u26a0\ufe0f MANUAL APPLY, PENDING. Order-independent: it touches no function and no '
    + 'column any other pending migration adds. '
    + '\u26a0\u26a0 AND UNAPPLIED IT COSTS EXACTLY TWO THINGS, NEITHER OF THEM DATA: the '
    + 'confirm button reports failure and records nothing (`confirmExtractedRow` returns '
    + 'false and the tick does not appear, deliberately — claiming a confirmation we did '
    + 'not store is worse than not offering it), and the writer loses the '
    + '"she confirmed this herself" marker because the column rides the WIDE select, '
    + 'whose existing narrow retry already covers it. Knowledge itself still reaches the '
    + 'prompt either way.',
  '0181_a_remix_needs_something_to_be_a_remix_of':
    'Replaces `user_case_study` to add `opens` and `remix_rate`. ⚠️ EXCLUDED BECAUSE THE '
    + 'EDITOR MATRIX HAS NO `analytics_events` — that table comes from 0024, which is not in '
    + 'the matrix loop and should not be: the loop applies the EDITOR schema, and analytics '
    + 'is a different subsystem. Postgres validates a `language sql` body at CREATE time, so '
    + 'the function cannot be created against a database without the table, and it failed '
    + 'exactly that way on the first run (run 33789858998: `relation "public.analytics_events" '
    + 'does not exist`). Widening the loop to pull in 0024 would change the staging schema for '
    + 'an unrelated subsystem to make one function compile, which is a bigger change than the '
    + 'one being tested. '
    + '⚠️ SO THIS IS A MANUAL APPLY, and per this file\'s own header that is a debt I am '
    + 'recording rather than discharging: NOTHING will run 0181 anywhere until someone applies '
    + 'it to production by hand. The safety condition the header sets is met — no code in the '
    + 'PR that adds this reads `user_case_study`; the `gallery_opened` event it also adds '
    + 'writes to `analytics_events` and is unaffected by whether the function is replaced. So '
    + 'an unapplied 0181 costs a missing column in one investor-facing rollup, not a 503. '
    + 'It is `create or replace` with an unchanged signature and unchanged grants, so applying '
    + 'it late, twice, or never are all safe.',
  '0171_the_sample_is_written_down_or_it_never_happened':
    'Adds four own_sample_* columns to `brand_voices`. ⚠️ EXCLUDED FROM THE LOOP, NOT FROM '
    + 'STAGING — and the distinction is the whole reason for this wording. On staging '
    + '`brand_voices` is a STAGING-ONLY FIXTURE applied AFTER the migration loop '
    + '(scripts/staging-integration/staging-brand-schema.sql), not the product of any '
    + 'migration, so running this inside the loop would fail outright on a table that does '
    + 'not exist yet. It IS applied — immediately after that fixture — and the columns are '
    + 'asserted in the same step, so staging exercises it for real rather than vacuously. '
    + 'Excluding it outright would have been the convenient answer and would have left the '
    + 'one environment that can catch a drift here unable to see one.',
  '0148_would_you_actually_post_this':
    'The creator\'s own "would you post this?" answer. The staging matrix exercises the '
    + 'editor pipeline and never asks a human anything, so it cannot exercise this table. '
    + '⚠️ THIS IS A DEBT: it must be applied to production by hand BEFORE any UI writes '
    + 'to `publish_intents`. Nothing reads or writes it yet — the funnel in '
    + 'packages/shared/src/recordingFunnel.ts treats a missing answer as `pending`, which '
    + 'is the same thing it says about a creator who has not been asked.',
  '0105_outcome_log':
    'Self-reported post outcomes. The editor never reads them, and staging has no posts.',
  '0106_clips_and_reference_requirements':
    'Requires `gallery_items`, which staging does not have. The clip columns it adds '
    + 'are covered by 0107/0108 being unnecessary here — staging never captures a clip.',
  '0194_the_backfill_wrote_a_column_that_did_not_exist':
    'Adds `gallery_items.evidence`. Requires `gallery_items`, which staging does not '
    + 'have — the SAME reason as 0106 above, and 0008_gallery (which creates the table) '
    + 'is not in the applied set either. ⚠️ THIS WAS NOT A JUDGEMENT CALL: it was put in '
    + 'the APPLIED list first, on the standing rule that a new migration always goes '
    + 'there, and the matrix failed in four minutes with `ERROR: relation '
    + '"public.gallery_items" does not exist` (run 34413095455). The exclusion is the '
    + 'measured answer, not the convenient one. '
    + 'Nothing is lost by excluding it: the gallery is a production surface the editor '
    + 'matrix never touches, so applying it here could only ever pass vacuously — the '
    + 'state 0146 above was rewritten to avoid. The column IS applied to production and '
    + 'carries 264 rows, which is where it is actually exercised.',
  '0213_the_misses_named_their_own_taxonomy':
    'Widens the `gallery_items.caption_shape` and `caption_shape_reason` CHECKs to '
    + 'carry the four model-only shapes and the four model refusals. Requires '
    + '`gallery_items`, which staging does not have — the SAME reason as 0106, 0194, '
    + '0196 and 0201, and 0008_gallery (which creates the table) is not in the applied '
    + 'set either. '
    + '⚠️⚠️ AND I RE-LEARNED IT THE EXPENSIVE WAY, WHICH 0196\'S ENTRY DIRECTLY WARNS '
    + 'AGAINST. That entry says, in these words, that it was "DECLARED UP FRONT THIS '
    + 'TIME, from 0194\'s measurement rather than by repeating it" and that "spending '
    + 'another lane hour to re-learn the same fact would be the waste, not the '
    + 'shortcut". I put 0213 in the APPLIED list on the standing rule that a new '
    + 'migration always goes there, WITHOUT READING THIS LIST FIRST, and the matrix '
    + 'failed in four minutes with `ERROR: relation "public.gallery_items" does not '
    + 'exist` at 0213 line 83 (run 34892155974) — the third time that identical error '
    + 'has been paid for. THE RULE IS NOW: before adding a migration to the APPLIED '
    + 'list, check whether the table it touches is created by a migration in that list. '
    + 'Nothing is lost by excluding it: the gallery is a production surface the editor '
    + 'matrix never touches, so applying it here could only ever pass vacuously, and '
    + 'the constraint is exercised on production where the table holds 6,276 rows.',
  '0196_the_shapes_had_nowhere_to_land':
    'Adds the caption-shape columns to `gallery_items`. Requires `gallery_items`, '
    + 'which staging does not have — the SAME reason as 0106 and 0194 above, and '
    + '0008_gallery (which creates the table) is not in the applied set either. '
    + '⚠️ DECLARED UP FRONT THIS TIME, from 0194\'s measurement rather than by '
    + 'repeating it: 0194 was put in the APPLIED list first on the standing rule that '
    + 'a new migration always goes there, and the matrix failed in four minutes with '
    + '`ERROR: relation "public.gallery_items" does not exist` (run 34413095455). '
    + 'Spending another lane hour to re-learn the same fact would be the waste, not '
    + 'the shortcut. '
    + 'Nothing is lost: the gallery is a production surface the editor matrix never '
    + 'touches, so applying this here could only ever pass vacuously. The columns are '
    + 'exercised on production, where the table holds 16,343 rows.',
  '0201_a_view_count_without_its_creator_is_not_a_signal':
    'Adds the reference-performance columns to `transcripts`. Requires `transcripts`, '
    + 'which staging does not have — 0004_job_claim (which creates the table) is not in '
    + 'the applied set, the same shape as 0106, 0194 and 0196 above. ⚠️ THIS WAS NOT A '
    + 'JUDGEMENT CALL EITHER: it went in the APPLIED list first, on the standing rule '
    + 'that a new migration always goes there, and the matrix failed with `ERROR: '
    + 'relation "public.transcripts" does not exist` (run 34723026018). The exclusion is '
    + 'the measured answer. '
    + '⚠️ AND THE ABSENCE IS ITSELF THE PROOF THAT APPLYING IT HERE IS VACUOUS: the '
    + 'editor matrix has never transcribed a reference, so a table it does not have is a '
    + 'table it does not exercise. '
    + '⚠️ THIS IS A DEBT: 0201 must be applied to production by hand, and the columns are '
    + 'only exercised there — the worker is the sole writer and production is the only '
    + 'place it runs. The columns are nullable and no existing row can violate either '
    + 'CHECK, so applying it ahead of the code is safe and is the correct order: the '
    + 'schema must exist before the first ingest that writes to it.',
  '0107_clip_capture':
    'Clip capture RPCs. Staging exercises the source path only; no clip is ever captured.',
  '0108_clip_scene_number':
    'Same as 0107 — no clip exists on staging to carry a scene number.',
  '0112_post_output_binding_coherent':
    'A trigger ON `public.posts`, which staging does not have (verified: '
    + "`to_regclass('public.posts')` is null there). Staging is an editor test bed "
    + 'and never publishes, so it cannot exercise the rule and cannot even host it — '
    + 'the migration would fail outright rather than pass vacuously.',
  '0115_owner_may_set_own_approval':
    'Replaces `set_generation_approval` and re-grants it. Staging DOES host that '
    + 'function (0111 is in the matrix list), so this is a candidate for applying — '
    + 'but the matrix never exercises the OWNER toggle, only the review path, so '
    + 'applying it there would prove nothing the review path does not already prove. '
    + 'Applied to production and exercised there instead: approve, un-approve, '
    + 're-approve, and an unknown id refused.',
  '0116_trigger_functions_are_not_rpcs':
    'Two REVOKEs. One targets `posts_binding_coherent`, whose trigger is on '
    + '`public.posts` — a table staging does not have, so the function is not there '
    + 'either. The other targets `enqueue_media_purge`, which staging DOES have; '
    + 'applying half a migration is worse than applying none, and the half that '
    + 'matters is the one attached to publishing. Applied to production and verified '
    + 'by exercising BOTH triggers after the revoke.',
  '0113_post_attribution':
    'Creates a table referencing `public.posts` and adds columns to '
    + '`post_outcome_observations` and `dna_claims` — none of which staging has. '
    + 'Same reason as 0112: staging is an editor test bed that never publishes, so '
    + 'the migration would fail outright rather than pass vacuously.',
  '0117_no_trigger_function_is_an_rpc':
    'Eleven REVOKEs, and staging has only TWO of the eleven functions (verified by '
    + 'querying its catalog: `editor_capture_no_mutate` and `editor_capture_ready_guard` '
    + 'exist; the other nine do not). A REVOKE on a function that does not exist is an '
    + 'error, so the migration would fail on its first statement rather than pass '
    + 'vacuously — staging is an editor test bed and has no credits, profiles, ops or '
    + 'subscriptions tables to hang the rest on. Applied to production and verified by '
    + 'exercising BOTH classes after the revoke: `reject_new_autoedit_job` still refuses '
    + 'an autoedit insert, and the SECURITY DEFINER `notify_admins_on_ops_alert` still '
    + 'wrote one notification per admin.',
  '0334_typed_cta_into_her_endings':
    'A data backfill that UPDATEs `brand_voices` and reads its `pre_script_brief` and '
    + '`profile` columns. On staging `brand_voices` is a fixture without `pre_script_brief` '
    + '(see 0109), so the statement fails at apply time. It is exercised against the real '
    + 'schema, every migration from zero, by the full-loop-check.',
  '0109_pre_script_brief':
    'Adds a column to `brand_voices`, which on staging is a fixture rather than the '
    + 'real table. The editor reads the brief through the blueprint, not directly.',
  '0120_product_entities':
    'Creates a table with a foreign key to `public.brand_voices`, which on staging is '
    + 'a FIXTURE APPLIED AFTER the migration loop — so the FK target does not exist at '
    + 'apply time and the migration fails on its first statement rather than passing '
    + 'vacuously. Verified by reading the workflow order: the `for f in …` loop runs, '
    + 'then `staging-brand-schema.sql`. Weakening the production FK to suit that '
    + 'ordering would be the tail wagging the dog. The editor never reads '
    + '`product_entities` either — entities reach it through the blueprint prompt, the '
    + 'same route the brief takes in 0109 above. ⚠️ MANUAL APPLY: excluding it here means nothing applies it anywhere, so it was applied to production BY HAND on 2026-08-11 (verified: the table exists with RLS on). Any future migration excluded here carries the same debt.',
  '0170_a_community_is_a_set_of_surfaces':
    'Adds `community_map` to `product_entities`, which is itself excluded above for the '
    + 'staging FK-ordering reason -- staging has no such table, so this would fail on its '
    + 'first statement rather than pass vacuously. THE EXCLUSION IS INHERITED, not a new '
    + 'judgement, and it is the third migration to inherit it (0169 was the second). The '
    + 'editor never reads `product_entities`; entities reach the blueprint through the '
    + 'prompt. ⚠️ MANUAL APPLY, NOT YET DONE. Excluding it means nothing applies it '
    + 'anywhere, so it must be applied to production BY HAND before anything READS the '
    + 'column. ⚖️ THE BLAST RADIUS IS SMALLER THAN 0169 ON PURPOSE: nothing in this pull '
    + 'request writes or reads community_map -- it ships the SHAPE (the surface catalog, '
    + 'the privacy rule, the usable-map test) and no caller. So merging before the apply '
    + 'is SAFE here, where merging 0169 early would have made every successful extraction '
    + 'store nothing. The capture flow and the writer integration are the units that must '
    + 'wait for the column to exist, and they are not in this change.',
  '0189_asked_was_never_an_allowed_source':
    'Adds \'asked\' to `creator_knowledge_source_check`, the CHECK constraint that has been '
    + 'silently destroying every answer a creator types. '
    + '\u26a0\ufe0f EXCLUDED for the staging table-availability reason the loop has used since '
    + '0121: `creator_knowledge` is created by 0121, which is excluded, so staging has no such '
    + 'table and this would fail on its first statement. The exclusion is INHERITED, not a new '
    + 'judgement -- and the coverage guard said so before this ever reached CI, which is the '
    + 'third time this trap has been laid (0186 and 0188 both hit it in the matrix instead).\n\n'
    + '\u26a0\ufe0f MANUAL APPLY REQUIRED. Measured 2026-09-07: creator_knowledge holds 1,088 '
    + 'rows across 26 creators, ALL from caption or transcript, and ZERO with source=\'asked\'. '
    + 'Meanwhile creator_questions_put records TWELVE questions marked `answered` by FOUR '
    + 'creators. Proven by execution against production, not by reading: an insert of '
    + 'source=\'asked\' returns SQLSTATE 23514 on this constraint. Until this is applied by '
    + 'hand, every answer a creator types is still discarded.\n\n'
    + '\u2696\ufe0f AND 0187 IS NAMED "a creator could never store their own answer". It fixed '
    + 'the GRANT and the RLS POLICY and stopped there; nobody then ran an insert to see whether '
    + 'one succeeded. Half a bug fixed reads exactly like a bug fixed.',
  '0188_a_balance_no_event_explains':
    'Reconciles the credit ledger: backfills an opening-balance event per profile and '
    + 'makes handle_new_user write the signup grant as an event. '
    + '\u26a0\ufe0f AND IT WAS APPLIED HERE FIRST, WHICH WAS WRONG, AND THE MATRIX SAID SO IN '
    + '2m00s: "relation \\"public.profiles\\" does not exist". The reasoning for applying it '
    + 'was that `profiles` and `credit_events` are both created in 0001_init -- true, and '
    + 'IRRELEVANT, because staging applies only the migrations in THIS list and 0001_init is '
    + 'not one of them. That was an inference stated as a check. It is the SECOND migration '
    + 'to make this exact mistake (0186 was the first, with the same error shape on '
    + 'product_entities), which is why the reason is written out rather than summarised: '
    + '"the table is in an early migration" says nothing about whether staging has it.\n\n'
    + 'EXCLUDED for the staging table-availability reason the loop has used since 0121. '
    + 'Staging has no `profiles` table, so this fails on its first statement rather than '
    + 'passing vacuously -- which is the honest outcome: a reconciliation of a table that is '
    + 'not there would prove nothing even if it ran.\n\n'
    + '\u26a0\ufe0f MANUAL APPLY REQUIRED, and it is the one on this list that touches MONEY. '
    + 'Like 0120/0121/0186/0187 it must be applied to production by hand. Nobody\'s balance '
    + 'changes -- 49 of 50 profiles are short by exactly the 30-credit signup grant and none '
    + 'is short by a spend -- but until it is applied, `balance = sum(credit_events.delta)` '
    + 'remains false for every account on the platform.',
  '0187_a_creator_could_never_store_their_own_answer':
    'Adds the missing INSERT policy and grant on `creator_knowledge`, which is itself '
    + 'excluded above (0121) because staging applies the brand-voice fixture AFTER the '
    + 'migration loop, so the FK target does not exist at apply time. Inherits that '
    + 'exclusion for the same reason: the table is not there to hold a policy. '
    + '⚠️ AND THIS IS THE EXCLUSION COMING DUE. 0121\'s own reason said the absent INSERT '
    + 'policy was unexercised on staging and that "nothing proves before production that '
    + 'a creator cannot insert claims about themselves". Production has now proved the '
    + 'opposite of what that sentence assumed was safe: 12 answers from 4 creators were '
    + 'accepted, logged as answered, and refused at the grant and policy layers, so '
    + '`creator_knowledge` holds 0 rows sourced `asked` or `user` against 1,088 total. '
    + 'The absence read as a protection; it was blocking the product\'s own intake path. '
    + '⚠️ MANUAL APPLY REQUIRED: like 0120/0121/0186 this must be applied to production '
    + 'by hand, and until it is, every typed answer is still lost.',
  '0186_three_places_agreed_on_one_wrong_thing':
    'Narrows the owned-entity uniqueness index on `product_entities`, which is itself '
    + 'excluded above for the staging FK-ordering reason -- staging has no such table, so '
    + 'this fails on its first statement rather than passing vacuously. THE EXCLUSION IS '
    + 'INHERITED, not a new judgement, and it is the FOURTH migration to inherit it (0169, '
    + '0170, 0177 were the first three).\n\n'
    + '\u26a0\ufe0f AND IT WAS APPLIED HERE FIRST, WHICH WAS WRONG, AND THE MATRIX SAID SO '
    + 'IN 2m57s: "relation \\"public.product_entities\\" does not exist". The rule that a '
    + 'new migration belongs in the APPLIED list is right and has a documented exception '
    + 'for exactly this table; applying the general rule without reading the exception is '
    + 'how a run dies before a single test executes. `check_staging_migration_coverage` '
    + 'could not catch it: it asks whether every migration is applied or excluded, never '
    + 'whether an APPLIED migration\'s table is created by one that is.\n\n'
    + '\u26a0\ufe0f MANUAL APPLY, NOT YET DONE. Excluding it means nothing applies it '
    + 'anywhere, so it must be applied to production BY HAND before the plural-entity '
    + 'behaviour is real. Until then production still holds the OLD index and still refuses '
    + 'a creator their second owned product -- the code in this PR is correct and inert. '
    + 'This is the debt every exclusion here carries, stated rather than assumed.',
  '0177_the_fallback_nobody_could_write':
    'Adds `creator_summary` to `product_entities`, which is itself excluded above for the '
    + 'staging FK-ordering reason -- staging has no such table, so this would fail on its '
    + 'first statement rather than pass vacuously. THE EXCLUSION IS INHERITED, not a new '
    + 'judgement. The editor never reads `product_entities`; entities reach the blueprint '
    + 'through the prompt. ⚠️ MANUAL APPLY: excluding it here means nothing applies it '
    + 'anywhere, so it was applied to production BY HAND (via the Supabase MCP) before this '
    + 'PR merged -- verified: `product_entities.creator_summary` exists, type text. It had '
    + 'to be applied before merge, not after: `api.ts` unconditionally SELECTs and INSERTs '
    + 'this column, so shipping the code first would have broken every Product Library read '
    + 'and write in production, not just the new fallback field.',
  '0178_a_lesson_without_its_price_is_biography':
    'Adds `cost` and `consensus` to `creator_knowledge`, and replaces '
    + '`merge_creator_knowledge` so the primary write path carries them. '
    + '`0121_creator_knowledge` is itself EXCLUDED, so staging has no such table and '
    + 'both statements would fail on their first line rather than pass vacuously. THE '
    + 'EXCLUSION IS INHERITED, not a new judgement. ⚠️ MANUAL APPLY, DONE: applied to '
    + 'production via the Supabase MCP before this merged -- verified both columns '
    + 'exist, `merge_creator_knowledge` is present, and all 930 existing rows were '
    + 'left NULL (nothing backfilled, because inventing a price is worse than '
    + 'recording none). Applying it before merge was prudent rather than forced: an '
    + 'unmigrated database degrades gracefully -- the old merge function ignores the '
    + 'two extra jsonb keys and `knowledgeInsert` catches PGRST204 -- so the fields '
    + 'would have been dropped silently rather than erroring. Applied anyway, because '
    + 'a feature that silently stores nothing is indistinguishable from one that does '
    + 'not work.',
  '0169_a_failed_read_leaves_a_trace':
    'Adds `knowledge_failed_at` and `knowledge_error` to `product_entities`, which is '
    + 'itself excluded above for the staging FK-ordering reason -- staging has no such '
    + 'table, so this would fail on its first statement rather than pass vacuously. THE '
    + 'EXCLUSION IS INHERITED, not a new judgement: the coverage guard names this case '
    + 'itself and refuses to let the migration in while its creator is out. The editor '
    + 'never reads `product_entities`; entities reach the blueprint through the prompt. '
    + '⚠️ MANUAL APPLY, NOT YET DONE, AND IT BLOCKS THE MERGE. Excluding it means nothing '
    + 'applies it anywhere. VERIFIED against production on 2026-08-24: product_entities '
    + 'has knowledge, knowledge_extracted_at and knowledge_source_url and NEITHER new '
    + 'column. So the worker update names columns that do not exist -- and the success '
    + 'path treats an update error as FATAL (`if (error) throw`), which would mean every '
    + 'successful extraction stores nothing. An earlier draft of this note said the write '
    + 'would silently no-op; that was an assumption and it was wrong. The code must not '
    + 'merge before the migration is applied, the same way #316 waited on 0120 and 0121.',
  '0138_generation_choices_product_fk':
    'Adds the `generation_choices.selected_product_id` FK to `product_entities`, '
    + 'which is itself excluded above for the staging FK-ordering reason. It is a '
    + 'SEPARATE FILE precisely so the exclusion stops at the constraint instead of '
    + 'swallowing the table: 0137 declared the reference inline, failed on staging, '
    + 'and took `generation_choices` down with it — leaving the insert path with no '
    + 'automated exercise anywhere, which is the uncollected cost this guard exists '
    + 'to name. Split out, staging applies 0137 and really inserts rows; only the '
    + 'constraint is skipped. \u26a0\ufe0f MANUAL APPLY: the constraint is already present in '
    + 'production, because the table was applied there by hand on 2026-08-17 with the '
    + 'reference inline (verified: table exists, RLS on, `authenticated` holds SELECT '
    + 'only after the default write grants were revoked). The file guards on '
    + '`pg_constraint`, so it is a no-op against that state rather than an error.',
  '0124_product_entity_archive':
    'Adds `archived_at` to `product_entities`, which is itself excluded above for the '
    + 'staging FK-ordering reason — a column cannot be applied to a table staging does '
    + 'not have, so this inherits that exclusion rather than introducing a new one. '
    + '⚠️ MANUAL APPLY: applied to production BY HAND on 2026-08-12 (verified: '
    + '`information_schema.columns` reports archived_at, timestamptz, nullable). The '
    + 'READERS shipped in the same change — `loadProductEntities` hides archived rows '
    + 'by default and both `generate-blueprint` product reads filter them — so an '
    + 'unapplied column would surface as a PostgREST error on the filter rather than '
    + 'as an archived entity silently keeping its permissions, which is the failure '
    + 'that mattered.',
  '0125_commercial_entity_types':
    'Replaces the `type` CHECK on `product_entities`, which is itself excluded '
    + 'above for the staging FK-ordering reason — a constraint cannot be altered on '
    + 'a table staging does not have. ⚠️ MANUAL APPLY: applied to production BY HAND '
    + 'on 2026-08-12. Verified SAFE FIRST rather than after: the table held 0 rows '
    + 'and 0 rows of the renamed values, so the rename could not orphan anything. '
    + 'That check is the whole reason to do this now — after a creator registers a '
    + 'product it becomes a backfill with a window where the CHECK and the code '
    + 'disagree. The migration deliberately carries NO backfill statement, so if it '
    + 'ever runs against a database holding old values it fails loudly on the '
    + 'constraint rather than silently no-opping.',
  '0126_product_entity_knowledge':
    'Adds `knowledge`, `knowledge_extracted_at` and `knowledge_source_url` to '
    + '`product_entities`, which is itself excluded above for the staging '
    + 'FK-ordering reason. ⚠️ MANUAL APPLY: applied to production BY HAND on '
    + '2026-08-12. The WRITER ships in the same change (`extract_product`, a worker '
    + 'job) and the grade it stores is what decides whether an extracted claim may '
    + 'be spoken — so an unapplied column would surface as a PostgREST error on the '
    + 'update, loudly, rather than as ungraded marketing copy reaching a script.',
  '0217_nobody_could_see_which_creators_had_nothing_to_say':
    'Creates the `creator_knowledge_coverage` view over `brand_voices`, '
    + '`creator_knowledge` and `transcripts`. ⚠️ EXCLUDED FOR THE TABLE-'
    + 'AVAILABILITY REASON 0121 SETS, AND CHECKED FIRST: `creator_knowledge` is '
    + 'created by 0121, which is excluded, and `brand_voices` on staging is a '
    + 'FIXTURE applied AFTER the migration loop — so CREATE VIEW would fail on a '
    + 'missing relation inside the loop, the four-minute failure 0194, 0196, 0201 '
    + 'and 0213 each paid for. '
    + '⚠️ MANUAL APPLY REQUIRED. The cost of an unapplied 0217 is exactly one '
    + 'admin panel: `admin-metrics` reports `knowledge_coverage: null` and logs '
    + '`knowledge_coverage_unavailable`, and every other metric on that call is '
    + 'unaffected. Nothing in the product reads it — it is a worklist for deciding '
    + 'which creators to re-mine.',
  '0216_the_conclusion_arrived_without_the_sentence_that_earned_it':
    'Adds `evidence` and `question_id` to `creator_knowledge`, a CHECK naming the '
    + 'ten targeted question ids, and re-creates `merge_creator_knowledge` to '
    + 'carry both. ⚠️ EXCLUDED FOR THE SAME REASON AS 0121, 0123, 0214 AND 0215, '
    + 'AND CHECKED AGAINST THIS FILE\'S RULE FIRST: `creator_knowledge` is created '
    + 'by 0121, which is excluded, so staging has no table to alter. '
    + '⚠️ MANUAL APPLY REQUIRED. The cost of an unapplied 0216 is bounded and '
    + 'stated in code: `insertKnowledge` catches PGRST204 and retries WITHOUT '
    + '`evidence`/`question_id`, so the targeted answers are still stored and only '
    + 'the evidence sentence is lost; `generate-blueprint` asks for `evidence` in '
    + 'the FULL column list only and falls back to the base list, logging '
    + '`knowledge_rotation_columns_absent`. ⚠️ AND THE CHECK IS THE PART THAT MUST '
    + 'BE APPLIED BEFORE A WORKER DEPLOY CARRIES A NEW QUESTION ID: a '
    + '`question_id` the constraint refuses fails the WHOLE batch, exactly as an '
    + 'unlisted `kind` does, which is why `theSevenQuestionsNobodyAsked` compares '
    + 'the bank against this migration in CI.',
  '0218_two_rows_that_normalised_the_same_lost_the_whole_batch':
    'Re-creates `merge_creator_knowledge` so the INCOMING batch is deduped '
    + 'against itself on the 0121 conflict key. ⚠️ EXCLUDED FOR THE SAME REASON '
    + 'AS 0121, 0123, 0214, 0215 AND 0216: `creator_knowledge` is created by '
    + '0121, which is excluded, so staging has no table to define the function '
    + 'against. ⚠️ MANUAL APPLY REQUIRED, AND THIS ONE IS A LIVE BUG FIX rather '
    + 'than a new capability: until it is applied, any extraction batch whose '
    + 'items normalise to the same (owner, voice, kind, text) fails ENTIRELY '
    + 'with "ON CONFLICT DO UPDATE command cannot affect row a second time", '
    + 'losing every row that creator would have gained. Measured in production '
    + 'on 2026-09-19: 1 of 11 re-mine jobs dead-lettered this way.',
  '0215_the_store_never_recorded_what_it_had_already_spent':
    'Adds `last_used_at`/`used_count` to `creator_knowledge`, the insert-only '
    + '`creator_knowledge_uses` ledger (FK to `creator_knowledge`) and '
    + '`record_knowledge_use`. ⚠️ EXCLUDED FOR THE SAME REASON AS 0121, 0123 AND '
    + '0214, AND CHECKED AGAINST THIS FILE\'S RULE FIRST: `creator_knowledge` is '
    + 'created by 0121, which is excluded, so staging has neither the table to '
    + 'alter nor the FK target. The editor matrix never generates a blueprint, so '
    + 'it could only ever exercise this vacuously. '
    + '⚠️ MANUAL APPLY REQUIRED. The cost of an unapplied 0215 is stated in code '
    + 'rather than left to be discovered: `generate-blueprint` asks for the two '
    + 'columns, and on failure logs `knowledge_rotation_columns_absent` and '
    + 're-reads WITHOUT them, so the knowledge still reaches the writer and only '
    + 'the rotation is lost. `record_knowledge_use` is absent, logged once per '
    + 'generation as `knowledge_spend_not_recorded`, and the ranking behaves '
    + 'exactly as it did before this change.',
  '0214_nothing_recorded_which_extractor_said_it':
    'Adds `extractor_version` to `creator_knowledge`, re-creates '
    + '`merge_creator_knowledge` to carry it, and adds '
    + '`enqueue_stale_knowledge_remine`. ⚠️ EXCLUDED FOR THE SAME REASON AS 0121 '
    + 'AND 0123, AND CHECKED AGAINST THIS FILE\'S OWN RULE BEFORE BEING WRITTEN: '
    + '`creator_knowledge` is created by 0121, which is excluded, so staging has no '
    + 'such table and `alter table` would fail in the loop — the four-minute '
    + 'failure 0194, 0196, 0201 and 0213 each paid for. The function also reads '
    + '`public.transcripts`, whose `subject` column comes from 0135, excluded '
    + 'below for the same table-availability reason. '
    + '⚠️ MANUAL APPLY REQUIRED, like 0120/0121/0123/0178. Until it is applied the '
    + 'worker keeps storing knowledge: `insertKnowledge` catches PGRST204 and '
    + 'retries WITHOUT the stamp, logging '
    + '`creator_knowledge_source_column_absent`. The cost of an unapplied 0214 is '
    + 'therefore that the re-mine cohort cannot be computed at all — '
    + '`remine_knowledge` fails its version read and refuses rather than re-mining '
    + 'every voice blind, which is the intended direction of that failure.',
  '0121_creator_knowledge':
    'Creates `creator_knowledge` and `audience_questions`, both with foreign keys to '
    + '`public.brand_voices` — the same staging FIXTURE-APPLIED-AFTER-THE-LOOP ordering '
    + 'that excludes 0120 above, and the same verification: the `for f in …` loop runs, '
    + 'then `staging-brand-schema.sql`, so the FK target does not exist at apply time. '
    + 'The editor never reads either table; knowledge reaches the writer through the '
    + 'blueprint prompt, the route 0109 and 0120 already take. ⚠️ The RLS policies and '
    + 'the deliberate ABSENCE of an INSERT policy are therefore unexercised on staging, '
    + 'which is the real cost of this exclusion and is worth saying out loud: nothing '
    + 'proves before production that a creator cannot insert claims about themselves. ⚠️ MANUAL APPLY: applied to production BY HAND on 2026-08-11, together with 0120 and in one transaction (verified: both tables exist with RLS on). The RLS policies still have no automated exercise anywhere — that cost stands.',
  '0123_merge_creator_knowledge':
    'Creates a function over `creator_knowledge`, the table 0121 above excludes — staging '
    + 'does not have it, so CREATE FUNCTION would succeed and then reference a missing '
    + 'table at first call, which is worse than failing outright. ⚠️ MANUAL APPLY '
    + 'OUTSTANDING: until it is applied, insertKnowledge logs '
    + '`creator_knowledge_merge_absent` and falls back to the plain insert that loses a '
    + 'batch on the first duplicate — the defect this migration exists to fix.',
  '0135_transcript_subject':
    'Adds `subject` to `public.transcripts`, which 0004 creates — a migration far '
    + 'below this list\'s floor and never applied to staging, which starts at 0090 and '
    + 'is an editor test bed that never scans a handle or ingests a reference. '
    + '⚠️ THE INHERITED-EXCLUSION CHECK CANNOT DECIDE THIS ONE, and that is by design: '
    + 'staging was bootstrapped with its own stubs (its `generations` is an 11-column '
    + 'table though 0001 was never applied), so "the creating migration is not in the '
    + 'list" does not imply the table is missing. Only a human can say which it is, '
    + 'which is what this reason is. ⚠️ MANUAL APPLY: applied to production BY HAND on '
    + '2026-08-15 — verified `subject` text nullable, the CHECK present, and the '
    + 'reference backfill matched 50 of 58 rows. The READER ships in the same change '
    + '(`generate-blueprint` filters `subject = \'own\'` before compiling a voice), so '
    + 'an unapplied column would surface as a PostgREST error on the filter — loudly, '
    + 'rather than as a stranger\'s cadence being compiled into a creator\'s voice, '
    + 'which is the failure that matters.',
  '0133_knowledge_surface_forms':
    'Adds `surface_forms` to `creator_knowledge` — the table 0121 above excludes for the '
    + 'staging fixture-ordering reason, so the ALTER fails on its first statement rather '
    + 'than passing vacuously. ⚠️ AND IT DID: this migration was added to the applied '
    + 'list first and the matrix died with `relation "public.creator_knowledge" does not '
    + 'exist`, which is the one failure mode this guard exists to make impossible to '
    + 'reach by accident — the guard only demands a decision, it cannot check that the '
    + 'decision is applicable. The editor never reads the column; surface forms are read '
    + "by the next scan's matcher in the worker, which staging does not run. "
    + '⚠️ MANUAL APPLY: applied to production BY HAND on 2026-08-15 (verified: '
    + '`surface_forms` jsonb NOT NULL default \'[]\', 552 rows, 0 carrying forms — correct, '
    + 'since nothing has re-scanned yet).',
  '0122_creator_knowledge_source':
    'Adds a nullable `source` column plus a CHECK constraint and an index to '
    + '`creator_knowledge` — a table 0121 above excludes, so staging does not have it '
    + 'and the ALTER would fail on its first statement rather than pass vacuously. It '
    + 'cannot be applied without first un-excluding 0121, which the fixture ordering '
    + 'forbids. The editor never reads the column; provenance reaches the writer '
    + 'through the blueprint prompt, the same route 0109/0120/0121 take. ⚠️ MANUAL '
    + 'APPLY OUTSTANDING: nothing applies this anywhere, and the worker writes '
    + '`source` on every knowledge insert. `insertKnowledge` retries without the '
    + 'column on PGRST204 and logs `creator_knowledge_source_column_absent`, so the '
    + 'pipeline degrades rather than breaks — but until the owner applies 0122 to '
    + 'production, every row is written with no provenance and that log line is the '
    + 'only thing saying so.',
}

// `excluded` is a PARAMETER rather than a direct read of the constant so the
// selftest can drive the logic with fixture names. The first version closed over
// EXCLUDED and validated it against whatever migration list it was handed, so
// every fixture case reported all five real exclusions as "no longer exists" —
// three failures that said nothing about the rule being tested.
export function parse(workflowText, migrationNames, excluded = EXCLUDED) {
  // The applied list is the `for f in … ; do` line in the migration step.
  // The final name is followed directly by `;`, not by whitespace — the first
  // version of this pattern required a space after EVERY name and therefore
  // matched nothing at all, which the selftest caught immediately.
  const m = /for\s+f\s+in\s+([0-9A-Za-z_][0-9A-Za-z_\s]*?)\s*;\s*do/.exec(workflowText)
  const applied = m ? m[1].trim().split(/\s+/) : []
  const problems = []

  if (applied.length === 0) {
    problems.push('could not find the `for f in … ; do` migration list in the workflow')
    return { applied, problems }
  }

  const known = new Set(migrationNames)
  for (const a of applied) {
    if (!known.has(a)) problems.push(`the workflow applies '${a}', which is not a migration file`)
  }
  for (const e of Object.keys(excluded)) {
    if (!known.has(e)) {
      problems.push(
        `EXCLUDED names '${e}', which no longer exists — remove it, or the list stops meaning anything`)
    }
  }

  // Only migrations NEWER than the newest applied one are in scope. Everything
  // older predates the rule and is settled; re-litigating it would produce a
  // wall of findings nobody acts on.
  const newestApplied = applied.slice().sort().pop()
  for (const name of migrationNames) {
    if (name <= newestApplied) continue
    if (applied.includes(name)) continue
    if (name in excluded) continue
    problems.push(
      `${name} is newer than the matrix's newest applied migration (${newestApplied}) and is `
      + `neither applied nor excluded. Apply it, or add it to EXCLUDED with the reason — `
      + `staging cannot exercise what it has not got, and the gate goes green anyway.`)
  }
  return { applied, problems }
}

// ── ⚠️ AN EXCLUSION IS INHERITED, AND NOTHING WAS CHECKING THAT ───────────
//
// The rule above demands a DECISION, and a decision can be wrong: `0133` was
// decided into the applied list, and the matrix died with
//   ERROR: relation "public.creator_knowledge" does not exist
// because 0133 alters a table 0121 creates and 0121 is excluded. The guard was
// satisfied — the migration was classified — and staging still could not host it.
//
// ⚖️ THIS PART IS DECIDABLE FROM THE FILES, so it is checked rather than
// described. A migration that ALTERs a table whose only `create table` lives in
// an EXCLUDED migration inherits that exclusion, and saying otherwise is a
// statement the SQL contradicts.
//
// It is deliberately narrow: `alter table` against a table this repo creates.
// Functions that merely REFERENCE a missing table (0123's case) still need the
// human reason above, because CREATE FUNCTION succeeds and only fails at call
// time — no file says so.
export function inheritedExclusions(applied, sqlFor, migrationNames, excluded = EXCLUDED) {
  const createdBy = new Map()
  for (const name of migrationNames) {
    const sql = sqlFor(name) ?? ''
    for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)/gi)) {
      if (!createdBy.has(m[1])) createdBy.set(m[1], name)
    }
  }
  const problems = []
  for (const name of applied) {
    const sql = sqlFor(name) ?? ''
    const seen = new Set()
    for (const m of sql.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?public\.(\w+)/gi)) {
      const table = m[1]
      if (seen.has(table)) continue
      seen.add(table)
      const owner = createdBy.get(table)
      if (owner && owner !== name && owner in excluded) {
        problems.push(
          `${name} alters public.${table}, which only ${owner} creates — and ${owner} is `
          + `EXCLUDED, so staging has no such table and the migration fails on its first `
          + `statement. Exclude ${name} too (the exclusion is inherited), or un-exclude ${owner}.`)
      }
    }
  }
  return problems
}

function migrationNames() {
  return readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).map((f) => f.replace(/\.sql$/, ''))
}

function selftest() {
  const names = ['0100_a', '0104_b', '0110_c', '0111_d']
  const wf = (list) => `          for f in ${list}; do\n            echo hi\n          done`
  const cases = [
    ['everything applied passes', wf('0100_a 0104_b 0110_c 0111_d'), names, {}, 0],
    ['a newer unapplied migration FAILS', wf('0100_a 0104_b'), names, {}, 2],
    ['an unknown name in the workflow FAILS', wf('0100_a 0999_ghost'), names, {}, 1],
    ['a missing list FAILS loudly', 'no list here', names, {}, 1],
    // The escape hatch works …
    ['a newer migration that is EXCLUDED passes', wf('0100_a 0104_b'), names,
      { '0110_c': 'staging has no such table', '0111_d': 'the editor never reads it' }, 0],
    // … and cannot rot into names that excuse nothing.
    ['an EXCLUDED name that no longer exists FAILS', wf('0100_a 0104_b 0110_c 0111_d'), names,
      { '0999_deleted': 'a reason for a file that is gone' }, 1],
    // Only ONE of two is excused — the other must still be reported, so the
    // hatch cannot be read as "any exclusion silences the whole check".
    ['one excluded, one not, still FAILS once', wf('0100_a 0104_b'), names,
      { '0110_c': 'staging has no such table' }, 1],
  ]
  let failed = 0
  for (const [name, wfText, mig, exc, expected] of cases) {
    const { problems } = parse(wfText, mig, exc)
    if (problems.length !== expected) {
      console.error(`SELFTEST FAIL: ${name} => ${problems.length} problems, expected ${expected}`)
      for (const p of problems) console.error(`    ${p}`)
      failed++
    } else console.log(`  ok: ${name}`)
  }
  // ⚠️ THE INHERITED EXCLUSION — the rule the 0133 failure bought.
  const sql = {
    '0121_creator_knowledge': 'create table if not exists public.creator_knowledge (id uuid);',
    '0133_surface_forms': 'alter table public.creator_knowledge add column if not exists surface_forms jsonb;',
    '0131_beat_audit': 'alter table public.generations add column if not exists beat_audit jsonb;',
    '0001_generations': 'create table public.generations (id uuid);',
  }
  const sqlFor = (n) => sql[n]
  const allNames = Object.keys(sql)
  const inherited = [
    ['altering an EXCLUDED table FAILS',
      ['0133_surface_forms'], { '0121_creator_knowledge': 'staging has no brand_voices FK target' }, 1],
    ['altering a table whose creator is APPLIED passes',
      ['0131_beat_audit'], { '0121_creator_knowledge': 'reason' }, 0],
    ['un-excluding the creator clears it',
      ['0121_creator_knowledge', '0133_surface_forms'], {}, 0],
  ]
  for (const [name, applied, exc, expected] of inherited) {
    const problems = inheritedExclusions(applied, sqlFor, allNames, exc)
    if (problems.length !== expected) {
      console.error(`SELFTEST FAIL: ${name} => ${problems.length} problems, expected ${expected}`)
      for (const p of problems) console.error(`    ${p}`)
      failed++
    } else console.log(`  ok: ${name}`)
  }

  // ⚖️ AND AGAINST THE REAL FILES: putting 0133 back in the list must fail.
  {
    const real = migrationNames()
    const realSql = (n) => { try { return readFileSync(join(MIGRATIONS, `${n}.sql`), 'utf8') } catch { return '' } }
    const p = inheritedExclusions(['0133_knowledge_surface_forms'], realSql, real)
    if (p.length !== 1) {
      console.error(`SELFTEST FAIL: re-applying 0133 should be caught, got ${p.length} problems`); failed++
    } else console.log('  ok: re-adding 0133 to the applied list is caught against the real files')
  }

  // The exclusion mechanism, against the REAL files, so a stale name is caught.
  const real = migrationNames()
  for (const e of Object.keys(EXCLUDED)) {
    if (!real.includes(e)) { console.error(`SELFTEST FAIL: EXCLUDED names missing migration ${e}`); failed++ }
  }
  if (failed) { console.error(`staging-migration-coverage selftest: ${failed} failed`); process.exit(1) }
  console.log('staging-migration-coverage selftest: all cases passed'); process.exit(0)
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  if (process.argv.includes('--selftest')) selftest()
  else {
    const names = migrationNames()
    const { applied, problems } = parse(readFileSync(WORKFLOW, 'utf8'), names)
    const sqlFor = (n) => readFileSync(join(MIGRATIONS, `${n}.sql`), 'utf8')
    problems.push(...inheritedExclusions(applied, sqlFor, names))
    console.log(`  matrix applies ${applied.length} migrations, newest ${applied.slice().sort().pop()}`)
    console.log(`  ${Object.keys(EXCLUDED).length} excluded with a stated reason`)
    if (problems.length) { for (const p of problems) console.error(`::error::${p}`); process.exit(1) }
    console.log('staging-migration-coverage guard: OK')
  }
}
