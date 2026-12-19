// DEAD JOBS THAT DIED ON A QUOTA WALL GET ANOTHER GO AFTER THE WALL MOVES.
//
// ⚠️ 19 Dec: `assess_reference` and `remine_knowledge` jobs that failed on a
// Gemini 429 / spending cap settled `failed` for good, and nothing ever asked
// again once the quota reset. A quota refusal is a fact about the clock, not
// about the job, so it is worth one more try later.
//
// ⚖️ BOUNDED: only these two background types, only a quota-shaped error, only
// jobs whose day's quota has since reset (08:00 UTC), and at most MAX_QUOTA_REQUEUES goes per
// job (counted in payload.quota_requeues), so a wall that never lifts cannot
// loop. Creator jobs (scrape_dna etc.) have their own path (account rescan).
import { db } from '../db.js'
import { isQuotaError, nextQuotaPayload, quotaResetPassed } from './requeueQuotaDeadParse.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void

export const QUOTA_REQUEUE_TYPES = ['assess_reference', 'remine_knowledge'] as const
export const QUOTA_REQUEUE_CHECK_MS = 6 * 60 * 60 * 1000
export const QUOTA_REQUEUE_AFTER_MS = 6 * 60 * 60 * 1000
export const QUOTA_REQUEUE_LIMIT = 50
let lastCheck = 0

export async function runRequeueQuotaDead(log: Log): Promise<void> {
  if (Date.now() - lastCheck < QUOTA_REQUEUE_CHECK_MS) return
  lastCheck = Date.now()
  const cutoff = new Date(Date.now() - QUOTA_REQUEUE_AFTER_MS).toISOString()
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()
  const { data, error } = await db.from('jobs')
    .select('id, type, error, payload, updated_at')
    .in('type', [...QUOTA_REQUEUE_TYPES])
    .eq('status', 'failed')
    .lt('updated_at', cutoff)
    .gt('updated_at', since)
    .limit(QUOTA_REQUEUE_LIMIT)
  if (error) { log('error', 'requeue_quota_dead_read_failed', { error: error.message }); return }
  let queued = 0
  const now = new Date().toISOString()
  for (const j of data ?? []) {
    if (!isQuotaError(j.error)) continue
    // Only after the daily quota has reset since it failed, or the retry hits the same wall.
    if (!quotaResetPassed(String(j.updated_at), new Date())) continue
    const payload = nextQuotaPayload(j.payload, now)
    if (!payload) continue
    const { error: upErr } = await db.from('jobs')
      .update({ status: 'queued', attempts: 0, error: null, run_after: now, payload, locked_at: null, locked_by: null })
      .eq('id', j.id).eq('status', 'failed')
    if (upErr) { log('error', 'requeue_quota_dead_failed', { job: j.id, error: upErr.message }); continue }
    queued += 1
  }
  log('info', 'requeue_quota_dead', { event: 'requeue_quota_dead', seen: data?.length ?? 0, queued })
}
