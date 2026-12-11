// MINE HER OWN VIDEOS AGAIN WHEN THE EXTRACTOR CHANGES (owner, 11 Dec: "mine her
// own past videos more deeply"; the re-read of the ~700 stored transcripts was
// approved at about $1-3).
//
// ⚖️ WHO: `enqueue_stale_knowledge_remine` (0214, on prod) picks ready voices
// with their own stored transcripts whose knowledge predates EXTRACTOR_VERSION,
// skipping any voice with a re-mine already queued or running. No scrape, no
// Apify: model calls over text already on disk.
//
// ⚖️ HOW MUCH: 5 voices per 30 minutes, so 37 voices take about 4 hours and
// never compete with a creator's own scan for Gemini quota. Under the learning
// spend cap: nothing is queued once `canSpend` says no (and before the spend
// ledger exists, it says no). REMINE_SWEEP=false stops it.

import { db } from '../db.js'
import { EXTRACTOR_VERSION } from '../extractorVersion.js'
import { canSpend } from '../learning/spend.js'
import { remineSweepEnabled } from './remineSweepParse.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void

export const REMINE_CHECK_MS = 30 * 60 * 1000
export const REMINES_PER_CHECK = 5
let lastCheck = 0

export async function runRemineSweep(log: Log): Promise<void> {
  if (!remineSweepEnabled() || Date.now() - lastCheck < REMINE_CHECK_MS) return
  lastCheck = Date.now()
  if (!(await canSpend())) { log('info', 'remine_sweep', { event: 'remine_sweep', queued: 0, reason: 'spend_cap' }); return }
  const { data, error } = await db.rpc('enqueue_stale_knowledge_remine', { p_below_version: EXTRACTOR_VERSION, p_limit: REMINES_PER_CHECK })
  if (error) { log('error', 'remine_sweep_failed', { error: error.message }); return }
  log('info', 'remine_sweep', { event: 'remine_sweep', queued: typeof data === 'number' ? data : 0, below_version: EXTRACTOR_VERSION })
}
