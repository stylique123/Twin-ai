// THE DEEP-READ RUNNER: the next top-100 corpus videos, read from free
// transcripts, under the learning spend cap. See deepReadParse.ts for what a
// read is, and migration 0315 for how the top 100 per niche is chosen.
//
// Order per video, cheapest first, so money is spent only on real candidates:
//   1. Free transcript (this box's whisper for TikTok, YouTube's own captions).
//      No transcript → `no_free_transcript`; nothing said → `no_speech`. $0.
//   2. Two frames → the talking-head look on the cheapest model. Someone not
//      talking to camera, or animation → `not_talking_head`. ~$0.002.
//   3. The deep read on the cheapest model, thinking off. ~$0.005.
//
// ⚖️ ON TOP OF THE SYSTEM, NEVER IN ITS WAY: it yields whenever a creator's job
// is queued or running, reads a couple of videos per tick, and swallows every
// failure. ⚠️ The transcript is used and dropped; only moves and timings are kept.

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { db } from '../db.js'
import { geminiJson, type GeminiUsage } from '../gemini.js'
import { modelForTask } from '../modelRouting.js'
import { transcribeFreeOnly, downloadReference, type Transcript } from '../media.js'
import { parseRoute } from '../downloadRoute.js'
import { readCachedTranscript } from '../transcriptCache.js'
import { sampleFrames } from '../frameSample.js'
import { readEarlyAnswer, EARLY_LOOK_FRAMES, type EarlyLookResult } from '../earlyLookRules.js'
import { SET_PROMPT, SET_SYSTEM, readSet, type SetLook } from './setRead.js'
import { canSpend, recordSpend, underDailyCalls } from './spend.js'
import { pickByNeed } from './goalNeed.js'
import {
  DEEP_READ_SCHEMA, DEEP_READ_SYSTEM, DEEP_READ_VERSION, deepReadPrompt, measuredWpm, normalizeDeepRead, spokenEnglish,
} from './deepReadParse.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void

export const DEEP_READ_CHECK_MS = 2 * 60 * 1000
export const DEEP_READ_PER_TICK = 2
export const TOP_PER_NICHE = 100
let lastCheck = 0
let capLogged = false

/** On unless CORPUS_DEEP_READ is exactly 'false'. The spend cap still binds. */
export function deepReadEnabled(v: string | undefined = process.env.CORPUS_DEEP_READ): boolean {
  return String(v ?? '').trim().toLowerCase() !== 'false'
}

/** A look that says nobody is talking to the camera, or that it is drawn. Unsure passes. */
export function lookRulesOut(l: EarlyLookResult | null): boolean {
  if (!l) return false
  return l.someoneTalkingToCamera === false || l.looksAnimated === true
}

/** Characters actually said. */
export function spokenChars(t: Pick<Transcript, 'text' | 'segments'>): number {
  if (typeof t.text === 'string' && t.text.trim()) return t.text.trim().length
  return (t.segments ?? []).reduce((n, s) => n + String(s.text ?? '').trim().length, 0)
}

/** A queued job counts only once it is due: a retry parked for later (run_after
 *  in the future) is not a creator waiting. Link (11 Dec): 4 remine_knowledge
 *  retries backing off for 30+ min stopped every deep read on prod. */
export function busyFilter(nowIso: string): string {
  return `status.eq.running,and(status.eq.queued,run_after.is.null),and(status.eq.queued,run_after.lte.${nowIso})`
}

/** True when a job a creator is WAITING ON is due or running: the learning
 *  loop yields. ⚠️ 11 Dec (prod): counting every job starved the deep read for
 *  5 h (0 reads 01:31Z–06:00Z) behind background work: monthly re-scans and
 *  remine_knowledge. 0254 gives creator jobs priority 50 and background -10. */
async function creatorsBusy(): Promise<boolean> {
  const { count, error } = await db.from('jobs').select('id', { count: 'exact', head: true }).or(busyFilter(new Date().toISOString())).gt('priority', 0)
  return error ? true : (count ?? 0) > 0
}

interface Candidate { gallery_item_id: string; niche_key: string; niche: string; platform: string; url: string; title: string | null; rnk: number }

/** The early look plus how the set looks (setRead.ts), from the same call. */
export type CorpusLook = EarlyLookResult & { set?: SetLook | null }

async function look(url: string, model: string, ref: string): Promise<{ look: CorpusLook | null; usd: number }> {
  const dir = await mkdtemp(join(tmpdir(), 'twinai-deepread-'))
  try {
    const out = join(dir, 'triage.mp4')
    try {
      await downloadReference(url, parseRoute(undefined), { medium: 'triage', outPath: out, timeoutMs: 45_000 })
    } catch { return { look: null, usd: 0 } }
    let sample
    try { sample = await sampleFrames(out, { count: EARLY_LOOK_FRAMES }) } catch { return { look: null, usd: 0 } }
    if (sample.framesSampled === 0) return { look: null, usd: 0 }
    let usage: GeminiUsage | null = null
    let raw: unknown
    try {
      raw = await geminiJson(SET_SYSTEM, SET_PROMPT, undefined, 20_000, 0, model, [...sample.frames], 0.4, (u) => { usage = u })
    } catch { return { look: null, usd: 0 } }
    const usd = usage ? await recordSpend('corpus_look', model, usage, ref).catch(() => 0) : 0
    return { look: { ...readEarlyAnswer(raw, sample.framesSampled), set: readSet(raw) }, usd }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

async function save(c: Candidate, row: Record<string, unknown>, priorFailed: boolean): Promise<void> {
  const base = {
    gallery_item_id: c.gallery_item_id, version: DEEP_READ_VERSION, niche_key: c.niche_key,
    read_at: new Date().toISOString(), attempts: priorFailed ? 2 : 1,
  }
  const { error } = await db.from('corpus_deep_reads').upsert({ ...base, ...row }, { onConflict: 'gallery_item_id' })
  if (!error) return
  // ⚠️ AN UNSAVED READ IS PICKED AGAIN NEXT TICK, AND PAID FOR AGAIN. If the row
  // is refused (e.g. a status the live database does not know yet, such as
  // not_english before 0320 is applied), park the video as failed twice so the
  // ranking skips it, rather than re-reading it every two minutes.
  await db.from('corpus_deep_reads').upsert({
    ...base, status: 'failed', attempts: 2, cost_usd: row.cost_usd ?? 0,
    failure: `save refused: ${error.message}`.slice(0, 200),
  }, { onConflict: 'gallery_item_id' })
}

/** The transcript for a top video: the one Twin already holds first, then the
 *  free route. Link (11 Dec): prod had 6,096 of the 8,543 ranked top videos
 *  already transcribed in reference_transcripts, yet every YouTube deep read
 *  re-fetched captions and died on "RequestBlocked" (60 of 60), so 0 deep reads
 *  finished and niche_playbooks stayed empty. Reuse costs $0 and no download. */
export async function transcriptFor(url: string): Promise<Transcript> {
  const hit = await readCachedTranscript(url)
  if (hit && Array.isArray(hit.transcript.segments) && hit.transcript.segments.length > 0) return hit.transcript
  return transcribeFreeOnly(url)
}

export async function readOneDeep(c: Candidate, model: string, priorFailed: boolean): Promise<string> {
  let t: Transcript
  try {
    t = await transcriptFor(c.url)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const status = /NO_FREE_TRANSCRIPT|NO_CAPTIONS/.test(msg) ? 'no_free_transcript' : 'failed'
    await save(c, { status, failure: msg.slice(0, 200) }, priorFailed)
    return status
  }
  const base = { transcript_source: t.source ?? null, duration_sec: t.duration_sec ?? null, words_per_min: measuredWpm(t.words) }
  if (spokenChars(t) < 40) { await save(c, { ...base, status: 'no_speech' }, priorFailed); return 'no_speech' }

  if (!(await canSpend())) return 'cap'
  const seen = await look(c.url, model, c.gallery_item_id)
  if (lookRulesOut(seen.look)) {
    await save(c, { ...base, status: 'not_talking_head', look: seen.look, cost_usd: seen.usd, model }, priorFailed)
    return 'not_talking_head'
  }

  if (!(await canSpend())) return 'cap'
  let usage: GeminiUsage | null = null
  let raw: unknown
  try {
    raw = await geminiJson(DEEP_READ_SYSTEM, deepReadPrompt(c.title, t.duration_sec ?? null, base.words_per_min, t.segments ?? []),
      DEEP_READ_SCHEMA, 60_000, 0, model, [], 0.2, (u) => { usage = u })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    // A quota wall says nothing about the video: leave it unread for next time.
    if (/quota|429|API key|GEMINI_API_KEY/i.test(msg)) return 'quota'
    await save(c, { ...base, status: 'failed', look: seen.look, failure: msg.slice(0, 200), cost_usd: seen.usd }, priorFailed)
    return 'failed'
  }
  const usd = seen.usd + (usage ? await recordSpend('corpus_deep_read', model, usage, c.gallery_item_id).catch(() => 0) : 0)
  const r = normalizeDeepRead(raw, t.duration_sec ?? null)
  if (!r) {
    await save(c, { ...base, status: 'failed', look: seen.look, failure: 'unreadable model answer', cost_usd: usd, model }, priorFailed)
    return 'failed'
  }
  const status = r.format !== 'talking_head' ? 'not_talking_head' : !spokenEnglish(raw) ? 'not_english' : 'done'
  await save(c, { ...base, ...r, status, look: seen.look, cost_usd: usd, model, failure: null }, priorFailed)
  return status
}

export async function runCorpusDeepRead(log: Log): Promise<void> {
  if (!deepReadEnabled()) return
  if (Date.now() - lastCheck < DEEP_READ_CHECK_MS) return
  lastCheck = Date.now()
  if (!(await canSpend())) {
    if (!capLogged) { log('info', 'learning_cap_reached', { event: 'learning_cap_reached', feature: 'corpus_deep_read' }); capLogged = true }
    return
  }
  capLogged = false
  // The prod Gemini key is free-tier for now (~20 calls/model/day, shared with live
  // writes): the deep read takes only a small daily slice (spend.ts DAILY CALL BUDGET).
  if (!(await underDailyCalls(['corpus_look', 'corpus_deep_read']))) return
  if (await creatorsBusy()) return
  // Ask for the database's top 20 and read the DEEP_READ_PER_TICK of them whose goal
  // is still short of a playbook (goalNeed.ts); with no short goal that is the top 2.
  const { data, error } = await db.rpc('corpus_deep_read_next', { p_limit: 20, p_per_niche: TOP_PER_NICHE })
  if (error) { log('error', 'corpus_deep_read_next_failed', { error: error.message }); return }
  const ranked = (Array.isArray(data) ? data : []) as Candidate[]
  if (ranked.length === 0) return
  const doneByGoal: Record<string, number> = {}
  const { data: doneRows } = await db.from('corpus_deep_reads').select('goal').eq('status', 'done').range(0, 4999)
  for (const r of (doneRows ?? []) as Array<{ goal: string | null }>) if (r.goal) doneByGoal[r.goal] = (doneByGoal[r.goal] ?? 0) + 1
  const todo = pickByNeed(ranked, doneByGoal, DEEP_READ_PER_TICK)
  const { data: prior } = await db.from('corpus_deep_reads').select('gallery_item_id').in('gallery_item_id', todo.map((c) => c.gallery_item_id)).eq('status', 'failed')
  const failedBefore = new Set(((prior ?? []) as Array<{ gallery_item_id: string }>).map((r) => r.gallery_item_id))
  const model = modelForTask('read')
  const tally: Record<string, number> = {}
  for (const c of todo) {
    let outcome: string
    try { outcome = await readOneDeep(c, model, failedBefore.has(c.gallery_item_id)) } catch (err) {
      outcome = 'threw'
      log('error', 'corpus_deep_read_threw', { id: c.gallery_item_id, error: err instanceof Error ? err.message.slice(0, 200) : String(err) })
    }
    tally[outcome] = (tally[outcome] ?? 0) + 1
    if (outcome === 'cap' || outcome === 'quota') break
  }
  log('info', 'corpus_deep_read', { event: 'corpus_deep_read', ...tally })
}
