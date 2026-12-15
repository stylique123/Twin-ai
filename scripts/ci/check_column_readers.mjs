#!/usr/bin/env node
// A COLUMN NOBODY READS IS A DECISION NOBODY MADE.
//
// ── WHY THIS EXISTS ───────────────────────────────────────────────────────
//
// The recurring defect in this codebase is not a wrong value -- it is a value
// with no consumer. `visual_hook`, `beat_plan.proof`, `messageForOwnAccount`,
// the whole BrandTruth lineage: each was built, stored, and read by nothing,
// and each looked finished from the writer's side. `check_counter_durability`
// closed this for EVENTS. This closes it for COLUMNS, with the same mechanism
// and for the same reason: it cannot decide whether a column deserves to exist,
// but it can refuse to let the question go unasked.
//
// ── THE INSTRUMENT, AND WHY THE OBVIOUS ONE IS WRONG ──────────────────────
//
// ⚠️ THE FIRST VERSION OF THIS CHECK GREPPED ONLY TS/TSX/MJS AND REPORTED 29
// ORPHANS OF 482. TWENTY-TWO OF THOSE TWENTY-NINE WERE FALSE. They are read
// from SQL -- `jobs.run_after` inside `claim_job`, `referrals.referrer_id`
// inside its redemption RPC, `reference_content_profiles.last_success_at`
// inside a recovery query. A guard shipped on that instrument would have
// accused twenty-two correct columns on its first run, which is how a guard
// teaches people to ignore it.
//
// So a READER is either:
//   * the column name appearing in TS/TSX/MJS outside supabase/migrations, or
//   * a NON-DEFINITIONAL mention in a migration -- anything that is not the
//     column's own `create table` line, an `add column`, an index, a
//     constraint, or a comment.
//
// With that instrument the real number is 7 of 482 (1.5%), and all seven were
// verified by hand: each appears exactly once in the entire tree, in the
// statement that creates it.
//
// ── WHAT IT DELIBERATELY DOES NOT DO ──────────────────────────────────────
//
// ⚠️ IT CANNOT SEE A `select('*')` READER. A caller that selects the whole row
// and passes it around consumes the column without naming it, so this guard
// reports a column as unread when it is not. That direction is the safe one --
// it asks a question that has an easy answer -- but it means a registry entry
// saying "read via select('*') in X" is a legitimate resolution, not a dodge.
//
// ⚠️ A WRITER COUNTS AS A READER, AND THAT IS THE BIGGEST HOLE. The instrument
// asks whether the column NAME appears in code, not what the code does with it.
// So a column that one file writes and nothing ever reads passes, because the
// writing line names it. MEASURED: `generations.script_report` is written at
// generate-blueprint/index.ts:5954 and read by nothing at all -- not by the web
// app, not by the worker -- and this guard reports it as fine.
//
// That is the exact case the guard exists to catch, so it is worth being blunt
// about: a green run here means "every column is MENTIONED somewhere", not
// "every column is CONSUMED somewhere". Closing it properly needs the writer
// and reader sides told apart (an insert/update payload key versus a select
// list or a property read), which is a real parser rather than a grep. Until
// then this catches the columns nothing mentions at all, which is a strictly
// smaller class than the one the title claims.
//
// ⚠️ IT PROVES NOTHING ABOUT VALUES. A column with a reader may still be
// written null forever. That is `check_counter_durability`'s territory and the
// mutation tests', not this one's.
//
//   node scripts/ci/check_column_readers.mjs            # the real tree
//   node scripts/ci/check_column_readers.mjs --selftest # fixtures
import { readdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const REPO = join(fileURLToPath(import.meta.url), '..', '..', '..')
const MIG = join(REPO, 'supabase', 'migrations')

// ⚠️ EVERY ENTRY IS A DECISION SOMEBODY MADE, WITH A DATE. An unregistered
// unread column fails the build; a registered one is a debt that was named.
export const REGISTRY = {
  'fact_purpose_votes.generation_key': {
    why: 'The table had 0 rows ever and its only writer (generate-blueprint, on_by_her_ids) was removed 2026-12-12 as dead code (no screen sends it). '
      + 'The table is not dropped: a drop is a migration and needs a staging slot.',
  },
  'visual_pilot_claims.canonical_values': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'visual_pilot_claims.cited_frames': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'visual_pilot_claims.claim_path': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'visual_pilot_claims.claim_value': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'visual_pilot_references.failure_stage': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'visual_pilot_references.terminal_state': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'visual_pilot_references.turned_out_to_have_speech': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'visual_pilot_runs.expected_max_downloads': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'visual_pilot_runs.frozen_size': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'visual_pilot_runs.requested_size': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'visual_pilot_runs.sample_digest': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'visual_pilot_runs.selection_version': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'watched_sessions.finished_at': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'watched_sessions.observer_user_id': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'watched_sessions.subject_user_id': {
    why: 'Kept data from the retired visual pilot / watched-session (D1) tools (pages and functions removed in #1457, '
      + 'CLI and edge copies removed 2026-12-10, one flow). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_replications.schema_digest': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_replications.system_digest': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_replications.transcript_sha256': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_replications.vocab_digest': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_trials.error_a': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_trials.error_b': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_trials.fields_accepted_a': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_trials.fields_accepted_b': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_trials.profile_a': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_trials.profile_b': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_trials.rejections_a': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_trials.rejections_b': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_trials.thinking_budget_a': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_trials.thinking_budget_b': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'extraction_parity_trials.transcript_sha256': {
    why: 'Kept data from the retired model-trial jobs extraction_parity / extraction_replication (code removed 2026-12-10, '
      + 'clean-up: 0 runs since Sep, nothing enqueued them). The table is not dropped: dropping data is the owner\'s call.',
  },
  'release_flags.killed_at': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'release_flags.killed_reason': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'release_flags.rollout_pct': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'shadow_runs.error_code': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'shadow_runs.live_invented': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'shadow_runs.live_latency_ms': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'shadow_runs.live_output': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'shadow_runs.live_postable': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'shadow_runs.registry_version': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'shadow_runs.shadow_cost_usd': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'shadow_runs.shadow_invented': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'shadow_runs.shadow_latency_ms': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'shadow_runs.shadow_output': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'shadow_runs.shadow_postable': {
    why: 'Kept data from the retired shadow-run system (code removed 2026-12-10, clean-up: one flow, '
      + 'every component is served new since #1460). The table is not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'creator_mentions.outlet': {
    why: 'Kept data from the mentions sweep (worker nicheBrain/mentions, 0 mentions ever on prod) and its "Is this you?" card, removed 11 Dec (clean-up, one flow). '
      + 'Table not dropped: dropping data is the owner\'s call. DECIDE with the owner: keep as history or drop the table.',
  },
  'creator_shifts.earlier_at': {
    why: 'Kept data from the shifts sweep (worker nicheBrain/shifts) and its "Did your view change?" card, removed 11 Dec (clean-up, one flow). '
      + 'Table not dropped: dropping data is the owner\'s call. DECIDE with the owner: keep as history or drop the table.',
  },
  'creator_shifts.earlier_id': {
    why: 'Kept data from the shifts sweep (worker nicheBrain/shifts) and its "Did your view change?" card, removed 11 Dec (clean-up, one flow). '
      + 'Table not dropped: dropping data is the owner\'s call. DECIDE with the owner: keep as history or drop the table.',
  },
  'creator_shifts.earlier_text': {
    why: 'Kept data from the shifts sweep (worker nicheBrain/shifts) and its "Did your view change?" card, removed 11 Dec (clean-up, one flow). '
      + 'Table not dropped: dropping data is the owner\'s call. DECIDE with the owner: keep as history or drop the table.',
  },
  'creator_shifts.later_id': {
    why: 'Kept data from the shifts sweep (worker nicheBrain/shifts) and its "Did your view change?" card, removed 11 Dec (clean-up, one flow). '
      + 'Table not dropped: dropping data is the owner\'s call. DECIDE with the owner: keep as history or drop the table.',
  },
  'talking_head_overrides.frames_looked_at': {
    why: 'Kept data from the talking-head override log written by the v2 reference picker, removed 11 Dec (clean-up, one flow). '
      + 'Table not dropped: dropping data is the owner\'s call. DECIDE with the owner: keep as history or drop the table.',
  },
  'visual_pilot_labels.corrected_value': {
    why: 'Kept data from the retired visual pilot (pages and edge functions removed 10 Dec, '
      + 'clean-up PR 1, one flow). Tables are not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'visual_pilot_runs.claims_digest': {
    why: 'Kept data from the retired visual pilot (pages and edge functions removed 10 Dec, '
      + 'clean-up PR 1, one flow). Tables are not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'visual_pilot_runs.evidence_digest': {
    why: 'Kept data from the retired visual pilot (pages and edge functions removed 10 Dec, '
      + 'clean-up PR 1, one flow). Tables are not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'watched_session_observations.creator_reason': {
    why: 'Kept data from the retired watched session (pages and edge functions removed 10 Dec, '
      + 'clean-up PR 1, one flow). Tables are not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'watched_session_observations.recorded_by': {
    why: 'Kept data from the retired watched session (pages and edge functions removed 10 Dec, '
      + 'clean-up PR 1, one flow). Tables are not dropped: dropping data is the owner\'s call. '
      + 'DECIDE with the owner: keep as history or drop the table.',
  },
  'brain_links.from_id': {
    why: 'Kept data: the niche brain sweep wrote topic-to-note links (44,499 rows on prod) that '
      + 'nothing ever read; the writer stopped in PR 1576 (deep audit N19). Table and rows stay '
      + 'because dropping data is the owner\'s call. DECIDE with the owner: drop the table or keep.',
  },
  'brain_links.to_id': {
    why: 'Kept data: the niche brain sweep wrote topic-to-note links (44,499 rows on prod) that '
      + 'nothing ever read; the writer stopped in PR 1576 (deep audit N19). Table and rows stay '
      + 'because dropping data is the owner\'s call. DECIDE with the owner: drop the table or keep.',
  },
  'creator_knowledge.superseded_reason': {
    why: 'Audit trail for 0282: why a fact was retired (duplicate, or a claim held until she confirms '
      + 'a softer wording). Read by hand when a decision is undone. WIRE with the My Twin "Left out" list.',
  },
  'creator_knowledge.superseded_by': {
    why: 'Audit trail for 0282: which row replaces a duplicate, so the decision '
      + 'can be undone by hand. The writer reads superseded_at through the view. '
      + 'WIRE when the plan screen shows "replaced by" on a hidden fact.',
  },
  'profiles.free_export_used': {
    why: 'Added by 0034 for a free-export allowance that was never built. No code '
      + 'has ever read it and no feature depends on it. Kept rather than dropped '
      + 'because dropping a column on a live table is a migration with a rollback '
      + 'story, and this one costs a boolean per row. DECIDE when export pricing '
      + 'is next opened: wire it or drop it.',
  },
  'subscriptions.cancel_at_period_end': {
    why: 'Standard billing-provider field stored by 0009 against the day the '
      + 'billing UI shows a pending cancellation. Nothing reads it yet because '
      + 'that screen does not exist.',
  },
  'subscriptions.customer_ref': {
    why: 'The provider-side customer id, stored by 0009 so a subscription row can '
      + 'be reconciled against the provider by hand. Deliberately write-only: it '
      + 'is for an operator with a support ticket, not for a code path.',
  },
  'watched_sessions.taxonomy_version': {
    why: 'Pins which blocker taxonomy a watched session was coded against, so '
      + 'sessions coded under different versions are never pooled. Unread because '
      + 'only one version exists; the first taxonomy change is what makes it '
      + 'load-bearing, and by then the old rows must already carry it.',
  },
  'reference_frames.sampled_at': {
    why: 'Table kept, writer removed 13 Dec (deep audit U3): its only readers were the '
      + 'removed visual pilot. The 22k rows stay until the owner decides on the table.',
  },
  'reference_frames.frame_index': {
    why: 'Same as reference_frames.sampled_at: writer removed 13 Dec, rows kept for the owner.',
  },
  'creative_transfer_plans.model_identity': {
    why: 'Part of the CreativeTransferPlan lineage, which is measured dead: 0 rows '
      + 'in production and no caller for any of its four exported functions '
      + '(2026-08-26). Registered rather than fixed because the whole lineage is '
      + 'one decision -- wire it or drop it -- and that decision is not this '
      + 'column\'s to make.',
  },
  'creative_transfer_plans.prompt_version': {
    why: 'Same dead lineage as model_identity, same single decision. See that entry.',
  },
  'eval_consents.artifact_location': {
    why: 'Dead table (0 rows ever). Its only reader, evalConsent.ts and the '
      + 'eval-consent CLI, was removed 2026-12-13 (full audit). The table drop '
      + 'is the owner\'s call (dead-tables list); delete this entry with it.',
  },
  'reference_evidence_sets.evidence_sha256': {
    why: 'Dead table (0 rows ever). Its only reader, the transfer-plan validator, '
      + 'was removed 2026-12-13 (full audit). The table drop is the owner\'s '
      + 'call (dead-tables list); delete this entry with it.',
  },
}

const SKIP = new Set(['id', 'created_at', 'updated_at', 'user_id', 'owner_id'])
const TYPE = '(uuid|text|jsonb|boolean|integer|bigint|numeric|timestamptz|int|smallint|real|double)'

export function columnsFrom(files) {
  const cols = new Set()
  for (const [, body] of files) {
    for (const m of body.matchAll(/create table if not exists public\.(\w+)\s*\(([\s\S]*?)\n\);/g)) {
      for (const line of m[2].split('\n')) {
        const mm = line.trim().match(new RegExp(`^(\\w+)\\s+${TYPE}`))
        if (mm && !SKIP.has(mm[1])) cols.add(`${m[1]}.${mm[1]}`)
      }
    }
    for (const m of body.matchAll(/alter table (?:if exists )?public\.(\w+)\s+add column if not exists (\w+)/g)) {
      if (!SKIP.has(m[2])) cols.add(`${m[1]}.${m[2]}`)
    }
  }
  return [...cols].sort()
}

/** ⚠️ A DEFINITIONAL MENTION IS NOT A READ. This predicate is the guard. */
export function isDefinitional(line, col) {
  const t = line.trim()
  return t.startsWith('--')
    || new RegExp(`add column if not exists\\s+${col}\\b`).test(t)
    || /^create (unique )?index/.test(t)
    || new RegExp(`^${col}\\s+${TYPE}`).test(t)
    || /^(constraint|check|primary key|unique)\b/.test(t)
}

export function sqlReads(files, col) {
  let n = 0
  for (const [, body] of files) {
    for (const line of body.split('\n')) {
      if (line.includes(col) && !isDefinitional(line, col)) n++
    }
  }
  return n
}

// ⚠️ THE GUARD EXCLUDES ITSELF, AND THAT IS NOT A DETAIL. The registry below
// names all seven columns, this grep covers *.mjs, and scripts/ci is not
// excluded -- so on its first real run the guard read its own documentation as
// a reader and declared all seven debts paid. A guard that is exonerated by
// explaining itself measures nothing.
const SELF = 'scripts/ci/check_column_readers.mjs'
function codeReads(col) {
  try {
    const hits = execSync(
      `grep -rlF "${col}" --include=*.ts --include=*.tsx --include=*.mjs . `
      + `--exclude-dir=node_modules --exclude-dir=.git --exclude-dir=migrations 2>/dev/null || true`,
      { cwd: REPO, encoding: 'utf8' })
      .split('\n').map((l) => l.replace(/^\.\//, '')).filter((l) => l !== '' && l !== SELF)
    return hits.length
  } catch { return 0 }
}

export function check(files, registry, reads) {
  const problems = []
  const unread = []
  for (const qualified of columnsFrom(files)) {
    const col = qualified.split('.')[1]
    if (reads(col, files) > 0) continue
    unread.push(qualified)
    if (!registry[qualified]) {
      problems.push(`${qualified} is written and read by nothing — say why it exists, or drop it. `
        + `A column nobody reads is a decision nobody made.`)
    } else if ((registry[qualified].why ?? '').length < 40) {
      problems.push(`${qualified}: registered with no real reason.`)
    }
  }
  for (const k of Object.keys(registry)) {
    if (!unread.includes(k)) {
      problems.push(`${k} is registered as unread and now HAS a reader — remove the entry, `
        + `the debt is paid.`)
    }
  }
  return { problems, unread }
}

// ── SELFTEST ──────────────────────────────────────────────────────────────
// ⚠️ THE INSTRUMENT IS TESTED, NOT JUST THE BOOKKEEPING. The false-positive
// case below is the one that killed the first version of this guard.
if (process.argv.includes('--selftest')) {
  const mk = (body) => [['f.sql', body]]
  const table = 'create table if not exists public.t (\n  id uuid primary key,\n  a text,\n  b text\n);\n'
  const none = () => 0
  let failures = 0
  const expect = (name, got, want) => {
    if (got !== want) { console.error(`selftest: ${name} — got ${got}, want ${want}`); failures++ }
  }
  expect('an unregistered unread column fails',
    check(mk(table), {}, none).problems.length, 2)
  expect('registered with a real reason passes',
    check(mk(table), { 't.a': { why: 'x'.repeat(50) }, 't.b': { why: 'y'.repeat(50) } }, none).problems.length, 0)
  expect('registered with a stub reason fails',
    check(mk(table), { 't.a': { why: 'meh' }, 't.b': { why: 'y'.repeat(50) } }, none).problems.length, 1)
  expect('a stale entry whose column now has a reader fails',
    check(mk(table), { 't.a': { why: 'x'.repeat(50) }, 't.b': { why: 'y'.repeat(50) } },
      (c) => (c === 'a' ? 1 : 0)).problems.length, 1)

  // ⚠️ THE FALSE-POSITIVE CASE. A column read ONLY from a SQL function body is
  // NOT an orphan. The first version of this guard called 22 such columns dead.
  const withFn = `${table}\ncreate function f() returns void as $$ begin update public.t set a = now() where b is null; end $$ language plpgsql;\n`
  expect('a column read only from SQL is not reported',
    check(mk(withFn), {}, (c, f) => sqlReads(f, c)).problems.length, 0)
  expect('isDefinitional ignores the creating line', isDefinitional('  a text,', 'a'), true)
  expect('isDefinitional ignores an index', isDefinitional('create index x on t (a);', 'a'), true)
  expect('isDefinitional does NOT ignore a real read', isDefinitional('  where a is null', 'a'), false)

  if (failures > 0) { console.error(`column-readers guard selftest: ${failures} FAILED`); process.exit(1) }
  console.log('column-readers guard selftest: OK (8 cases, incl. the SQL false-positive)')
  process.exit(0)
}

const files = readdirSync(MIG).filter((f) => f.endsWith('.sql'))
  .map((f) => [f, readFileSync(join(MIG, f), 'utf8')])
const { problems, unread } = check(files, REGISTRY,
  (col, fs) => codeReads(col) + sqlReads(fs, col))
console.log(`  ${columnsFrom(files).length} columns · ${unread.length} read by nothing · ${Object.keys(REGISTRY).length} registered`)
if (problems.length > 0) {
  for (const p of problems) console.log(`::error::column readers: ${p}`)
  process.exit(1)
}
console.log('column-readers guard: OK')
