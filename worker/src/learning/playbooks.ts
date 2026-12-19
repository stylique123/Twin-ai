// THE PLAYBOOK REFRESH: what each niche's current top-100 deep reads add up to,
// one row per niche plus one per coarse bucket (the fallback for a thin niche).
// Free: SQL and arithmetic, no model call. Every hour (owner wants playbooks as soon as reads land).

import { db } from '../db.js'
import { nicheBucketOf } from '../generated/nicheBucket.js'
import { buildPlaybook, type PlaybookInput } from './deepReadParse.js'
import { PURPOSE_GOALS } from '../generated/factPurpose.js'
import { TOP_PER_NICHE } from './deepRead.js'
import { setFromLook, summariseSet, type SetLook, type SetSummary } from './setRead.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void
export const PLAYBOOK_CHECK_MS = 60 * 60 * 1000
const PAGE = 1000
let lastCheck = 0

export interface TopDoneRow extends PlaybookInput { niche_key: string; niche: string | null }

/** Group rows into per-niche and per-bucket playbooks. Pure, so it is tested. */
export function playbookRows(rows: readonly TopDoneRow[], now = new Date().toISOString()) {
  const byNiche = new Map<string, { label: string | null; rows: TopDoneRow[] }>()
  const byBucket = new Map<string, TopDoneRow[]>()
  for (const r of rows) {
    const n = byNiche.get(r.niche_key) ?? { label: r.niche, rows: [] }
    n.rows.push(r); byNiche.set(r.niche_key, n)
    const b = nicheBucketOf(r.niche)
    if (b) { const l = byBucket.get(b) ?? []; l.push(r); byBucket.set(b, l) }
  }
  const out: Array<{ key: string; scope: 'niche' | 'bucket'; scope_key: string; goal: string | null; label: string | null; bucket: string | null; videos: number; playbook: unknown; computed_at: string }> = []
  // Each scope gets an all-goals playbook plus one per goal that has enough
  // videos. Key: '<scope key>' or '<scope key>#<goal>'; the writer picks
  // niche+goal, then niche, then bucket+goal, then bucket.
  const emit = (scope: 'niche' | 'bucket', scopeKey: string, label: string | null, bucket: string | null, rs: readonly TopDoneRow[]) => {
    for (const goal of [null, ...PURPOSE_GOALS]) {
      const p = buildPlaybook(rs, goal)
      if (p) out.push({ key: goal ? `${scopeKey}#${goal}` : scopeKey, scope, scope_key: scopeKey, goal, label, bucket, videos: p.videos, playbook: p, computed_at: now })
    }
  }
  for (const [key, { label, rows: rs }] of byNiche) emit('niche', key, label, nicheBucketOf(label), rs)
  for (const [bucket, rs] of byBucket) emit('bucket', `bucket:${bucket}`, bucket, bucket, rs)
  return out
}

export async function runPlaybookRefresh(log: Log): Promise<void> {
  if (Date.now() - lastCheck < PLAYBOOK_CHECK_MS) return
  lastCheck = Date.now()
  // Her posted videos' views back onto their scripts (0315 §6): free, SQL only.
  const linked = await db.rpc('post_views_from_scrapes')
  if (linked.error) log('error', 'post_views_link_failed', { error: linked.error.message })
  else if (Number(linked.data) > 0) log('info', 'post_views_linked', { event: 'post_views_linked', posts: Number(linked.data) })
  const rows: TopDoneRow[] = []
  for (let page = 0; page < 30; page++) {
    const { data, error } = await db.rpc('corpus_top_done', { p_per_niche: TOP_PER_NICHE }).range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) { log('error', 'playbook_read_failed', { error: error.message }); return }
    const got = (Array.isArray(data) ? data : []) as TopDoneRow[]
    rows.push(...got)
    if (got.length < PAGE) break
  }
  const writes = withSets(playbookRows(rows), await readSets(log))
  if (writes.length === 0) return
  const { error } = await db.from('niche_playbooks').upsert(writes, { onConflict: 'key' })
  if (error) { log('error', 'playbook_write_failed', { error: error.message }); return }
  log('info', 'niche_playbooks', { event: 'niche_playbooks', playbooks: writes.length, reads: rows.length })
}

/** niche_key → the set of each done talking-head read (deepRead stores it in `look`). */
async function readSets(log: Log): Promise<Map<string, SetLook[]>> {
  const by = new Map<string, SetLook[]>()
  for (let page = 0; page < 30; page++) {
    const { data, error } = await db.from('corpus_deep_reads').select('niche_key, look')
      .eq('status', 'done').not('look', 'is', null).order('gallery_item_id').range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) { log('error', 'playbook_set_read_failed', { error: error.message }); break }
    const got = (Array.isArray(data) ? data : []) as Array<{ niche_key: string | null; look: unknown }>
    for (const r of got) {
      const set = setFromLook(r.look)
      if (!set || !r.niche_key) continue
      const l = by.get(r.niche_key) ?? []; l.push(set); by.set(r.niche_key, l)
    }
    if (got.length < PAGE) break
  }
  return by
}

/** Adds `set` (how the top videos look) to each playbook. Pure, so it is tested.
 *  A niche row uses its own reads; a bucket row pools its niches' reads. */
export function withSets<T extends { scope: 'niche' | 'bucket'; scope_key: string; bucket: string | null; playbook: unknown }>(
  rows: readonly T[], sets: ReadonlyMap<string, readonly SetLook[]>,
): T[] {
  const byBucket = new Map<string, SetLook[]>()
  for (const r of rows) {
    if (r.scope !== 'niche' || !r.bucket || (r.playbook as { goal?: unknown })?.goal) continue
    const l = byBucket.get(r.bucket) ?? []; l.push(...(sets.get(r.scope_key) ?? [])); byBucket.set(r.bucket, l)
  }
  return rows.map((r) => {
    const looks = r.scope === 'niche' ? sets.get(r.scope_key) ?? [] : byBucket.get(r.bucket ?? '') ?? []
    const set: SetSummary | null = summariseSet(looks)
    return set ? { ...r, playbook: { ...(r.playbook as object), set } } : r
  })
}
