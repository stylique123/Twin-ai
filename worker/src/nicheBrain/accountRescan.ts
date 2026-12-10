// LEARNING LOOPS L3 (owner, 10 Dec) — READ EACH REAL CREATOR'S ACCOUNT AGAIN.
//
// ⚖️ WHO: `account_rescan_due` (0311) picks real voices only (never a fictional
// panel account), at most once a month, plus scans Gemini refused for quota
// (once a day, 3 times a month at most). The first read on join is already
// queued by start-dna; this only re-reads.
//
// ⚖️ WHAT: an ordinary `scrape_dna` job with `keep_profile: true`, so her posts,
// knowledge and stats refresh but her voice profile and brand colours stay.
// A failed re-scan keeps a built voice ready (scrape_dna's own rule).
//
// ⚖️ HOW MUCH: 3 scans per 6 hours at most (12 a day), so 49 voices spread over
// several days instead of one burst. ACCOUNT_RESCAN=false stops it.

import { db } from '../db.js'
import { accountRescanEnabled, rescanJob, type RescanDue } from './accountRescanParse.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void

export const RESCAN_CHECK_MS = 6 * 60 * 60 * 1000
export const RESCANS_PER_CHECK = 3
let lastCheck = 0

export async function runAccountRescan(log: Log): Promise<void> {
  if (!accountRescanEnabled() || Date.now() - lastCheck < RESCAN_CHECK_MS) return
  lastCheck = Date.now()
  const { data, error } = await db.rpc('account_rescan_due', { p_limit: RESCANS_PER_CHECK })
  // Before 0311 is applied the function is missing: logged, nothing queued.
  if (error) { log('error', 'account_rescan_due_failed', { error: error.message }); return }
  const due = (Array.isArray(data) ? data : []) as RescanDue[]
  let queued = 0
  for (const d of due) {
    const { error: insErr } = await db.from('jobs').insert(rescanJob(d))
    if (insErr) { log('error', 'account_rescan_queue_failed', { reason: d.reason, error: insErr.message }); continue }
    queued += 1
  }
  log('info', 'account_rescan', {
    event: 'account_rescan', due: due.length, queued,
    monthly: due.filter((d) => d.reason === 'monthly').length,
    quota_retry: due.filter((d) => d.reason === 'quota_retry').length,
  })
}
