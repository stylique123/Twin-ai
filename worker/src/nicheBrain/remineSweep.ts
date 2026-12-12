// MINE HER OWN VIDEOS AGAIN WHEN THE EXTRACTOR CHANGES (owner, 11 Dec: "mine her
// own past videos more deeply"; the re-read of the ~700 stored transcripts was
// approved at about $1-3).
//
// ⚖️ WHO: ready voices with their own stored transcripts whose knowledge
// predates EXTRACTOR_VERSION, skipping any voice already tried at this version
// in the last 7 days (pickRemineVoices; the 0214 RPC re-picked the same stuck
// voices every 30 minutes, 12 Dec). No scrape, no
// Apify: model calls over text already on disk.
//
// ⚖️ HOW MUCH: 5 voices per 30 minutes, so 37 voices take about 4 hours and
// never compete with a creator's own scan for Gemini quota. Under the learning
// spend cap: nothing is queued once `canSpend` says no (and before the spend
// ledger exists, it says no). REMINE_SWEEP=false stops it.

import { db } from '../db.js'
import { EXTRACTOR_VERSION } from '../extractorVersion.js'
import { canSpend } from '../learning/spend.js'
import { remineSweepEnabled, pickRemineVoices, remineJob, type RemineCandidate } from './remineSweepParse.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void

export const REMINE_CHECK_MS = 30 * 60 * 1000
export const REMINES_PER_CHECK = 5
let lastCheck = 0

export async function runRemineSweep(log: Log): Promise<void> {
  if (!remineSweepEnabled() || Date.now() - lastCheck < REMINE_CHECK_MS) return
  lastCheck = Date.now()
  if (!(await canSpend())) { log('info', 'remine_sweep', { event: 'remine_sweep', queued: 0, reason: 'spend_cap' }); return }
  try {
    const queued = await enqueueRemines()
    log('info', 'remine_sweep', { event: 'remine_sweep', queued, below_version: EXTRACTOR_VERSION })
  } catch (err) {
    log('error', 'remine_sweep_failed', { error: err instanceof Error ? err.message : String(err) })
  }
}

/** Days before a voice whose re-read found nothing is tried again. */
export const REMINE_RETRY_DAYS = 7

async function enqueueRemines(): Promise<number> {
  const { data: vs, error } = await db.from('brand_voices').select('id, owner_id, handle, platform')
    .eq('status', 'ready').order('created_at', { ascending: true }).limit(2000)
  if (error) throw new Error(error.message)
  const voices = (vs ?? []) as RemineCandidate[]
  if (!voices.length) return 0
  const ids = voices.map((v) => v.id)
  const owners = [...new Set(voices.map((v) => v.owner_id))]
  const since = new Date(Date.now() - REMINE_RETRY_DAYS * 86_400_000).toISOString()
  const [fresh, own, tried] = await Promise.all([
    db.from('creator_knowledge').select('voice_id').in('voice_id', ids).gte('extractor_version', EXTRACTOR_VERSION).limit(20000),
    db.from('transcripts').select('owner_id').eq('subject', 'own').in('owner_id', owners).limit(20000),
    // Any re-read at this version in the window (done, queued, running, or
    // failed out of retries) counts as tried: the job's own retries handle
    // transient failures; the next week's sweep handles the rest.
    db.from('jobs').select('payload').eq('type', 'remine_knowledge').gte('created_at', since).limit(5000),
  ])
  for (const r of [fresh, own, tried]) if (r.error) throw new Error(r.error.message)
  const triedIds = new Set(((tried.data ?? []) as Array<{ payload?: Record<string, unknown> }>)
    .filter((j) => Number(j.payload?.below_version ?? 0) >= EXTRACTOR_VERSION)
    .map((j) => String(j.payload?.brand_voice_id ?? '')))
  const pick = pickRemineVoices(voices, {
    fresh: new Set(((fresh.data ?? []) as Array<{ voice_id: string }>).map((r) => r.voice_id)),
    ownersWithTranscripts: new Set(((own.data ?? []) as Array<{ owner_id: string }>).map((r) => r.owner_id)),
    recentlyTried: triedIds,
    limit: REMINES_PER_CHECK,
  })
  if (!pick.length) return 0
  const { error: insErr } = await db.from('jobs').insert(pick.map((v) => remineJob(v, EXTRACTOR_VERSION)))
  if (insErr) throw new Error(insErr.message)
  return pick.length
}
