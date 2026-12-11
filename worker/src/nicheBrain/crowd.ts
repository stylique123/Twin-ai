// TEST VIEWERS v2 ("Crowd"): the viewers critique and pick; they never write.
// See crowdParse.ts for why. One script, after its check has settled:
//   notes (viewers) → revision (the writer, from her material) → the writer's own
//   final check (runFinalChain) → blind pick, both orders → keep only if preferred.
// ⚖️ ON FOR EVERYONE (one flow). Kicked from runAudienceTests, never awaited by
// a creator's job. Any failure leaves the checked script as it was, and says so
// on the blueprint (crowd.why) and in the log. Nothing is written once she has
// edited, rated or started recording the script.

import { db } from '../db.js'
import { geminiJson } from '../gemini.js'
import { modelForTask } from '../modelRouting.js'
import { renderBeatPlan } from '../generated/finalWriter.js'
import { renderFactsOnlyBlock } from '../generated/factsOnly.js'
import { resyncShotListToScript } from '../generated/shotListSync.js'
import { finalCheckContext, recheckInputs, runFinalChain, liveRecheckDeps, type RecheckGeneration } from '../jobs/inventionRecheck.js'
import { nicheKey } from './nicheResearchParse.js'
import {
  CROWD_VERSION, KEEP_AT, NOTES_SYSTEM, NOTES_SCHEMA, notesPrompt, normalizeNotes,
  REVISE_SYSTEM, REVISE_SCHEMA, revisePrompt, PICK_SYSTEM, PICK_SCHEMA, pickPrompt, tallyPick, repeatedLine, brainSays, spokenWords, MIN_WORDS_SHARE, type CrowdBrain,
} from './crowdParse.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const spoken = (script: unknown): string[] => (Array.isArray(script) ? script : [])
  .map((b) => (typeof (b as { line?: unknown })?.line === 'string' ? String((b as { line: string }).line).trim() : '')).filter(Boolean)

export interface CrowdRecord {
  v: number
  why: 'kept' | 'viewers_prefer_original' | 'no_notes' | 'not_final_writer' | 'no_job' | 'revise_failed' | 'empty_after_checks' | 'repeat' | 'same' | 'shorter' | 'too_long' | 'her_work' | 'failed'
  notes?: string[]
  votes?: { original: number; revision: number }
  repeat?: string
  words?: { before: number; after: number }
  lines_before?: number
  lines_after?: number
  at: string
}

/** Runs the viewers on one generation. Returns the record it wrote on the
 *  blueprint (and the new blueprint when the revision was kept). */
export async function runCrowd(g: { id: string; user_id: string; blueprint: unknown; reference_note: string | null; profile: Record<string, unknown> | null }, log: Log): Promise<{ record: CrowdRecord; blueprint: Record<string, unknown> | null }> {
  const at = () => new Date().toISOString()
  const bp0 = rec(g.blueprint)
  const finish = async (record: CrowdRecord, next: Record<string, unknown> | null) => {
    const bp = { ...(next ?? bp0), crowd: record }
    await db.from('generations').update({ blueprint: bp }).eq('id', g.id)
    log('info', 'crowd', { event: 'crowd', generation_id: g.id, why: record.why, notes: record.notes?.length ?? 0, original: record.votes?.original ?? null, revision: record.votes?.revision ?? null, lines_before: record.lines_before ?? null, lines_after: record.lines_after ?? null })
    return { record, blueprint: next ? bp : null }
  }
  if (rec(bp0.crowd).v === CROWD_VERSION) return { record: rec(bp0.crowd) as unknown as CrowdRecord, blueprint: null }
  // The job the edge wrote for this script carries what the writer saw: the plan, her answers, the outside items.
  const { data: job } = await db.from('jobs').select('payload').eq('owner_id', g.user_id).eq('type', 'invention_recheck')
    .eq('payload->>generation_id', g.id).order('created_at', { ascending: false }).limit(1).maybeSingle()
  const extra = rec(rec(job?.payload).ledger)
  if (!job) return finish({ v: CROWD_VERSION, why: 'no_job', at: at() }, null)
  if (extra.final_writer !== true || extra.facts_only !== true) return finish({ v: CROWD_VERSION, why: 'not_final_writer', at: at() }, null)
  const model = modelForTask('read')
  try {
    const deps = await liveRecheckDeps(model)
    const gen: RecheckGeneration = { id: g.id, user_id: g.user_id, blueprint: bp0, reference_note: g.reference_note } as RecheckGeneration
    const { ledger, products, target } = await recheckInputs(gen, bp0, extra, deps)
    const fc = finalCheckContext(extra, ledger, products, target)
    if (!fc) return finish({ v: CROWD_VERSION, why: 'not_final_writer', at: at() }, null)
    const lines = spoken(bp0.script)
    if (!lines.length) return finish({ v: CROWD_VERSION, why: 'failed', at: at() }, null)
    const p = g.profile ?? {}
    const request = String(g.reference_note ?? extra.request_note ?? '')
    const goal = typeof extra.goal === 'string' ? extra.goal : typeof bp0.goal === 'string' ? bp0.goal : null
    // THE REDDIT BRAIN: real people of her niche, in their own words.
    const key = nicheKey(p.sub_niche) || nicheKey(p.niche)
    const reddit = key ? await db.from('niche_reddit').select('items').eq('niche_key', key).maybeSingle().then((r) => rec(r.data).items, () => null) : null
    const brain: CrowdBrain = {
      niche: typeof p.niche === 'string' ? p.niche : null,
      subNiche: typeof p.sub_niche === 'string' ? p.sub_niche : null,
      audience: typeof p.audience === 'string' ? p.audience : null,
      says: brainSays({ planAudience: (fc.plan as unknown as { audience?: unknown }).audience, outside: extra.outside, reddit, request }),
    }
    const notes = normalizeNotes(await geminiJson(NOTES_SYSTEM, notesPrompt(brain, request, goal, lines), NOTES_SCHEMA, 60_000, undefined, model, [], 0))
    if (!notes || !notes.notes.length) return finish({ v: CROWD_VERSION, why: 'no_notes', notes: [], lines_before: lines.length, at: at() }, null)
    const material = renderFactsOnlyBlock(fc.items, [], [], { planned: true })
    const draft = (Array.isArray(bp0.script) ? bp0.script : []) as Array<Record<string, unknown>>
    const raw = rec(await geminiJson(REVISE_SYSTEM, revisePrompt({ request, goal, voice: [p.voice, p.tone].filter((x) => typeof x === 'string' && x.trim()).join('; ') || null, material, plan: renderBeatPlan(fc.plan), draft, checked: lines, notes: notes.notes, maxWords: fc.plan.budget?.max ?? null }),
      REVISE_SCHEMA, 90_000, undefined, model, [], 0.4))
    const base = { v: CROWD_VERSION, notes: notes.notes, lines_before: lines.length }
    if (!Array.isArray(raw.script) || !raw.script.length) return finish({ ...base, why: 'revise_failed', at: at() }, null)
    // The writer's own final check, the same steps the gate ran on her script.
    const hooksIn = (Array.isArray(raw.hook_options) ? raw.hook_options : Array.isArray(bp0.hook_options) ? bp0.hook_options : []).filter((h): h is string => typeof h === 'string' && !!h.trim())
    const chain = runFinalChain(raw.script as Array<Record<string, unknown>>, hooksIn, fc, products.map((x) => x.name))
    const after = spoken(chain.script)
    if (!after.length) return finish({ ...base, why: 'empty_after_checks', at: at() }, null)
    const rep = repeatedLine(after)
    if (rep) return finish({ ...base, why: 'repeat', repeat: rep, lines_after: after.length, at: at() }, null)
    if (after.join('\n') === lines.join('\n')) return finish({ ...base, why: 'same', at: at() }, null)
    if (spokenWords(after) < MIN_WORDS_SHARE * spokenWords(lines)) return finish({ ...base, why: 'shorter', words: { before: spokenWords(lines), after: spokenWords(after) }, lines_after: after.length, at: at() }, null)
    // The writer's length rule is a ceiling: a revision past it is never offered.
    const maxW = fc.plan.budget?.max ?? null
    if (maxW && spokenWords(after) > maxW && spokenWords(after) > spokenWords(lines)) return finish({ ...base, why: 'too_long', words: { before: spokenWords(lines), after: spokenWords(after) }, lines_after: after.length, at: at() }, null)
    const [r1, r2] = await Promise.all([
      geminiJson(PICK_SYSTEM, pickPrompt(brain, request, goal, lines, after), PICK_SCHEMA, 60_000, undefined, model, [], 0),
      geminiJson(PICK_SYSTEM, pickPrompt(brain, request, goal, after, lines), PICK_SCHEMA, 60_000, undefined, model, [], 0),
    ])
    const t = tallyPick(r1, r2)
    const votes = { original: t.original, revision: t.revision }
    if (t.revision < KEEP_AT) return finish({ ...base, why: 'viewers_prefer_original', votes, lines_after: after.length, at: at() }, null)
    // ⚖️ SHE IS ALREADY WORKING ON IT: the words she has seen stay the words she works from.
    const herWork = await Promise.all(['script_edits', 'script_ratings', 'source_capture_intents'].map((tb) =>
      db.from(tb).select('generation_id', { count: 'exact', head: true }).eq('generation_id', g.id).then((x) => x.count ?? 0, () => 0)))
    if (herWork.some((n) => n > 0)) return finish({ ...base, why: 'her_work', votes, lines_after: after.length, at: at() }, null)
    const next: Record<string, unknown> = { ...bp0, script: chain.script, hook_options: chain.hooks, hook_moves: chain.hooks.map(() => 'other'), crowd_original: draft }
    resyncShotListToScript(next)
    return finish({ ...base, why: 'kept', votes, lines_after: after.length, at: at() }, next)
  } catch (err) {
    const failure = err instanceof Error ? err.message.slice(0, 200) : String(err)
    // A quota wall says nothing about the script: rethrow so the caller leaves it for the next tick.
    if (/quota|429|API key|GEMINI_API_KEY/i.test(failure)) throw err
    log('error', 'crowd_failed', { generation_id: g.id, error: failure })
    return finish({ v: CROWD_VERSION, why: 'failed', at: at() }, null)
  }
}
