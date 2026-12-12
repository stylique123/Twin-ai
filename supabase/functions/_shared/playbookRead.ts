// GENERATED FROM packages/shared/src/script/playbookRead.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// THE ONE NICHE PLAYBOOK READER (owner, 12 Dec, writer-inputs plan step 4). The questions, directions and write steps
// all read niche_playbooks through this, with the same keys (her sub-niche, her niche, her bucket; goal first) and the
// same pick, so a playbook found for one step is found for all three. `wrap` is the one place a later layer (Idol's
// role-model creators) adjusts the playbook. Fail-open: no table, no row, a slow read or an error → null.
import { pickPlaybook, playbookKeys, type PlaybookRow } from './createFlowV1.ts'
import { nicheKeyOf } from './nicheLabels.ts'

export type PlaybookStep = 'questions' | 'directions' | 'plan'
export type NichePlaybook = PlaybookRow & { label?: string | null }
export interface PlaybookLabels { lookupKey: string; lookupNiche: string; lookupBucket: string | null }
/** The slice of a Supabase client this needs (so tests and the edge pass their own). */
export interface PlaybookClient {
  from(table: string): { select(cols: string): { in(col: string, vals: string[]): { abortSignal(s: AbortSignal): PromiseLike<{ data: unknown[] | null; error?: unknown }> } } }
}
export interface ReadOpts {
  step: PlaybookStep
  timeoutMs?: number
  wrap?: (pb: NichePlaybook | null, step: PlaybookStep) => Promise<NichePlaybook | null>
}

/** Lookup order: sub-niche#goal, sub-niche, niche#goal, niche, bucket:<b>#goal, bucket:<b>. */
export function nichePlaybookKeys(labels: PlaybookLabels, goal: string | null | undefined): string[] {
  const g = goal ? String(goal) : null
  return [...new Set([...playbookKeys(labels.lookupKey, g, null), ...playbookKeys(nicheKeyOf(labels.lookupNiche), g, labels.lookupBucket)])].filter(Boolean)
}

export async function readNichePlaybook(client: PlaybookClient, keys: readonly string[], opts: ReadOpts): Promise<NichePlaybook | null> {
  let pb: NichePlaybook | null = null
  if (keys.length) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 1500)
    try {
      const { data } = await client.from('niche_playbooks').select('key, videos, playbook, label').in('key', [...keys]).abortSignal(ctrl.signal)
      pb = pickPlaybook((data ?? []) as PlaybookRow[], keys) as NichePlaybook | null
    } catch { pb = null } finally { clearTimeout(timer) }
  }
  if (!opts.wrap) return pb
  try { return await opts.wrap(pb, opts.step) } catch { return pb }
}
