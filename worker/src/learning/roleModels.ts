// ROLE MODELS (owner, 11 Dec): the creators she wants to be like.
//
// She names up to 2 at onboarding (brand_voices.pre_script_brief.roleModels,
// 0323). This step keeps creator_role_models (0327) in step with her brief and
// reads one role model per tick: their best ~15 videos by views → one cheap call
// for how close their niche is to hers → the SAME deep read the corpus uses
// (deepRead.ts readOneDeep, with an in-memory sink) on up to 12 of them, skipping
// anything not talking-head → the SAME playbook builder (buildPlaybook +
// summariseSet). The writer folds it into her niche playbook (roleModelMerge.ts).
//
// ⚖️ STRUCTURE AND STYLE ONLY. Transcripts and captions are used and dropped; the
// row keeps moves, timings and shares. ⚖️ ON TOP OF THE SYSTEM: yields to creator
// jobs, stays under the learning spend cap and $0.05 per creator, swallows failures.

import { db } from '../db.js'
import { geminiJson, type GeminiUsage } from '../gemini.js'
import { modelForTask } from '../modelRouting.js'
import { scrapeProfile } from '../media.js'
import { apifyOwnerScope } from '../apifyGuard.js'
import { canSpend, recordSpend } from './spend.js'
import { creatorsBusy, readOneDeep, type Candidate } from './deepRead.js'
import {
  briefRoleModels, targetOf, bestPosts, matchPrompt, MATCH_SYSTEM, MATCH_SCHEMA, readMatch, finishRead,
  ROLE_MODEL_READS, ROLE_MODEL_CAP_USD, ROLE_MODEL_REREAD_DAYS, ROLE_MODEL_POSTS,
} from './roleModelsParse.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void
export const ROLE_MODEL_CHECK_MS = 5 * 60 * 1000
let lastCheck = 0

/** On unless ROLE_MODEL_READ is exactly 'false'. The learning spend cap still binds. */
export function roleModelReadEnabled(v: string | undefined = process.env.ROLE_MODEL_READ): boolean {
  return String(v ?? '').trim().toLowerCase() !== 'false'
}

interface VoiceRow { id: string; owner_id: string; platform: string | null; profile: Record<string, unknown> | null; pre_script_brief: unknown }
export interface RoleRow { id: string; owner_id: string; brand_voice_id: string; raw: string; status: string; read_at: string | null }

/** Rows to add and to delete so the table matches every brief. Pure, so it is tested. */
export function syncPlan(voices: readonly Pick<VoiceRow, 'id' | 'owner_id' | 'pre_script_brief'>[], rows: readonly Pick<RoleRow, 'id' | 'brand_voice_id' | 'raw'>[]) {
  const want = new Map<string, { owner_id: string; brand_voice_id: string; raw: string }>()
  for (const v of voices) for (const raw of briefRoleModels(v.pre_script_brief)) want.set(`${v.id}|${raw}`, { owner_id: v.owner_id, brand_voice_id: v.id, raw })
  const have = new Set(rows.map((r) => `${r.brand_voice_id}|${r.raw}`))
  return {
    add: [...want].filter(([k]) => !have.has(k)).map(([, v]) => v),
    remove: rows.filter((r) => !want.has(`${r.brand_voice_id}|${r.raw}`)).map((r) => r.id),
  }
}

/** The next row to read: new or failed first, then any older than the re-read window. */
export function nextDue(rows: readonly RoleRow[], now = Date.now()): RoleRow | null {
  const age = (r: RoleRow) => (r.read_at ? now - Date.parse(r.read_at) : Infinity)
  const day = 24 * 3600 * 1000
  const due = rows.filter((r) =>
    r.status === 'queued' || (r.status === 'failed' && age(r) > day)
    || (['ready', 'not_enough', 'not_found'].includes(r.status) && age(r) > ROLE_MODEL_REREAD_DAYS * day))
  return due.sort((a, b) => (a.status === 'queued' ? 0 : 1) - (b.status === 'queued' ? 0 : 1) || age(b) - age(a))[0] ?? null
}

async function sync(log: Log): Promise<RoleRow[]> {
  const { data: vs, error: ve } = await db.from('brand_voices').select('id, owner_id, pre_script_brief').not('pre_script_brief->roleModels', 'is', null)
  const { data: rs, error: re } = await db.from('creator_role_models').select('id, owner_id, brand_voice_id, raw, status, read_at')
  if (ve || re) { log('error', 'role_model_sync_failed', { error: (ve ?? re)?.message }); return [] }
  const rows = (rs ?? []) as RoleRow[]
  const plan = syncPlan((vs ?? []) as VoiceRow[], rows)
  if (plan.add.length) await db.from('creator_role_models').upsert(plan.add, { onConflict: 'brand_voice_id,raw', ignoreDuplicates: true })
  if (plan.remove.length) await db.from('creator_role_models').delete().in('id', plan.remove)
  if (plan.add.length || plan.remove.length) {
    const { data } = await db.from('creator_role_models').select('id, owner_id, brand_voice_id, raw, status, read_at')
    return (data ?? []) as RoleRow[]
  }
  return rows
}

async function update(id: string, patch: Record<string, unknown>): Promise<void> {
  await db.from('creator_role_models').update({ ...patch, read_at: new Date().toISOString() }).eq('id', id)
}

/** Read one role model end to end. Returns the status it ended in. */
export async function readRoleModel(row: RoleRow, log: Log): Promise<string> {
  const { data: v } = await db.from('brand_voices').select('id, owner_id, platform, profile, pre_script_brief').eq('id', row.brand_voice_id).maybeSingle()
  const voice = v as VoiceRow | null
  if (!voice) return 'gone'
  const target = targetOf(row.raw, voice.platform)
  if (!target) { await update(row.id, { status: 'unsupported', failure: 'not a TikTok, Instagram or YouTube handle or profile link' }); return 'unsupported' }

  let posts
  try {
    posts = (await apifyOwnerScope.run({ ownerId: row.owner_id, testOwner: false }, () => scrapeProfile(target.handle, target.platform, ROLE_MODEL_POSTS))).posts
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const status = /not.?found|no such|doesn.?t exist|ProfileReadFailed|private/i.test(msg) ? 'not_found' : 'failed'
    await update(row.id, { status, platform: target.platform, handle: target.handle, failure: msg.slice(0, 200) })
    return status
  }
  const best = bestPosts(posts)
  if (best.length === 0) { await update(row.id, { status: 'not_found', platform: target.platform, handle: target.handle, failure: 'no videos' }); return 'not_found' }

  const model = modelForTask('read')
  let spent = 0
  // How close their niche is to hers decides what may carry over (roleModelMerge.ts).
  const herNiche = String(voice.profile?.sub_niche ?? voice.profile?.niche ?? '').trim()
  let niche: string | null = null
  let match: 'same' | 'near' | 'far' = 'far'
  if (herNiche) {
    let usage: GeminiUsage | null = null
    try {
      const raw = await geminiJson(MATCH_SYSTEM, matchPrompt(herNiche, best.map((p) => p.text)), MATCH_SCHEMA, 20_000, 0, model, [], 0, (u) => { usage = u })
      ;({ niche, match } = readMatch(raw))
      if (usage) spent += await recordSpend('role_model_match', model, usage, `rm:${row.id}`).catch(() => 0)
    } catch { /* unsure → far: only pace and set carry over */ }
  }

  const reads: Array<Record<string, unknown>> = []
  for (let i = 0; i < best.length; i++) {
    if (reads.filter((r) => r.status === 'done').length >= ROLE_MODEL_READS) break
    if (spent >= ROLE_MODEL_CAP_USD || !(await canSpend())) break
    const c: Candidate = { gallery_item_id: `rm:${row.id}:${i}`, niche_key: '', niche: '', platform: target.platform, url: best[i].url, title: best[i].text || null, rnk: i + 1 }
    const kept: Array<Record<string, unknown>> = []
    const outcome = await readOneDeep(c, model, false, async (r) => { kept.push(r) }).catch(() => 'threw')
    for (const r of kept) { reads.push(r); spent += Number(r.cost_usd) || 0 }
    if (outcome === 'cap' || outcome === 'quota') break
  }
  const done = finishRead(reads)
  await update(row.id, {
    status: done.status, platform: target.platform, handle: target.handle, niche, match,
    videos_seen: best.length, videos_read: done.videos_read, playbook: done.playbook, summary: done.summary,
    cost_usd: Math.round(spent * 10000) / 10000, failure: done.status === 'ready' ? null : `${done.videos_read} talking-head videos read, 10 needed`,
  })
  log('info', 'role_model_read', { event: 'role_model_read', status: done.status, match, seen: best.length, read: done.videos_read, usd: spent })
  return done.status
}

export async function runRoleModelRead(log: Log): Promise<void> {
  if (!roleModelReadEnabled()) return
  if (Date.now() - lastCheck < ROLE_MODEL_CHECK_MS) return
  lastCheck = Date.now()
  const rows = await sync(log)
  const row = nextDue(rows)
  if (!row) return
  if (!(await canSpend()) || (await creatorsBusy())) return
  try { await readRoleModel(row, log) } catch (err) {
    await update(row.id, { status: 'failed', failure: (err instanceof Error ? err.message : String(err)).slice(0, 200) }).catch(() => {})
    log('error', 'role_model_read_threw', { error: err instanceof Error ? err.message.slice(0, 200) : String(err) })
  }
}
