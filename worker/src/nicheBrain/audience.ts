// TEST VIEWERS — runs every new script past ~10 pretend viewers from her
// audience (crowd.ts: they critique, the writer revises, they pick blind), then
// grades the script she has and saves what they said for the app.
//
// ⚖️ ON TOP OF THE SYSTEM. Kicked, never awaited; one script at a time; any
// failure is stamped 'failed' so the script is not retried forever. The script
// is changed only when the viewers prefer the writer's revision, blind.

import { db } from '../db.js'
import { syncShotListSpokenText } from '../generated/shotListSync.js'
import { rewriteIsSafe, isPrivate } from '../generated/privacyGuard.js'
import { geminiJson, geminiEmbed } from '../gemini.js'
import { modelForTask } from '../modelRouting.js'
import { insertKnowledge } from '../knowledgeInsert.js'
import { runMentionFinder, fileConfirmedMentions } from './mentions.js'
import { runCommentMiner, fileConfirmedComments, postQuestionsToCandidates } from './commentMining.js'
import { runFactPurposeLabeler } from './factPurposeLabeler.js'
import { runPrivacyByMeaning } from './privacyByMeaning.js'
import { runShiftFinder, fileConfirmedShifts } from './shifts.js'
import { runNicheQuestions } from './nicheQuestions.js'
import {
  AUDIENCE_SCHEMA, AUDIENCE_SYSTEM, PANEL_SCHEMA, PANEL_SIZE, PANEL_SYSTEM,
  audiencePrompt, normalizeAudience, normalizePanel, scriptFromBlueprint, type Persona,
  applyLineRewrites, SCRIPT_REWRITE_SCHEMA, PANEL_VERSION, ANSWER_REWRITE_SYSTEM, answerRewritePrompt,
} from './audienceParse.js'
import { FAMILY_SHAPE } from '../generated/scriptFamily.js'
import { createEmptyProbeGate } from '../idleBackoff.js'
import { runCrowd } from './crowd.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void
export const AUDIENCE_INTERVAL_MS = 15 * 1000
let last = 0
let inFlight = false

export function kickAudienceTests(log: Log): void {
  const now = Date.now()
  if (inFlight || now - last < AUDIENCE_INTERVAL_MS) return
  last = now
  inFlight = true
  void runPanelBuilder(log).then(() => runAudienceTests(log)).then(() => runPanelAnswers(log)).then(() => postQuestionsToCandidates(log)).then(() => fileHerReplies(log))
    .then(() => runMentionFinder(log)).then(() => fileConfirmedMentions(log))
    .then(() => runCommentMiner(log)).then(() => fileConfirmedComments(log))
    .then(() => runFactPurposeLabeler(log))
    .then(() => runPrivacyByMeaning(log))
    .then(() => runShiftFinder(log)).then(() => fileConfirmedShifts(log))
    .then(() => runNicheQuestions(log))
    .catch((err) => log('error', 'audience_threw', { error: err instanceof Error ? err.message : String(err) }))
    .finally(() => { inFlight = false })
}

async function productFacts(owner: string, name: string | null): Promise<string | null> {
  if (!name) return null
  const { data } = await db.from('product_entities')
    .select('name, offer, creator_summary').eq('owner_id', owner).ilike('name', name.slice(0, 120)).limit(1).maybeSingle()
  return data ? JSON.stringify(data) : null
}

// ── HER PANEL: one voice per kick, only when due (missing, a week old, or her
// post count moved). A failed build leaves the old panel, or none — the test
// then invents viewers as before.
export const PANEL_INTERVAL_MS = 60 * 1000
let lastPanel = 0
export async function runPanelBuilder(log: Log): Promise<void> {
  if (Date.now() - lastPanel < PANEL_INTERVAL_MS) return
  lastPanel = Date.now()
  const { data, error } = await db.rpc('panels_due', { p_limit: 1 })
  if (error) { log('error', 'panels_due_failed', { error: error.message }); return }
  const v = (Array.isArray(data) ? data[0] : null) as { voice_id: string; owner_id: string; profile: Record<string, unknown> | null; posts: number } | null
  if (!v) return
  try {
    const p = v.profile ?? {}
    const { data: evidence } = await db.rpc('panel_evidence', { p_voice: v.voice_id })
    const dna = { niche: p.niche, sub_niche: p.sub_niche, audience: p.audience, tone: p.voice ?? p.tone, goal: p.goal }
    // ⚠️ AUDIT 2026-10-01: personas came from her own posts only. Her niche's real
    // high-reach videos and the objections real viewers raise there now inform
    // the cold viewers and sceptics too (the same brain the writer reads).
    const emb = await geminiEmbed([p.sub_niche, p.niche, p.audience].filter(Boolean).join(' | ')).catch(() => null)
    const niche = emb
      ? await db.rpc('brain_brief_scoped', { p_embedding: `[${emb.join(',')}]`, p_owner: v.owner_id, p_k: 20 }).then((r) => r.data, () => null)
      : null
    const nicheLines = (Array.isArray(niche) ? niche : []).slice(0, 20)
      .map((n: { kind?: string; title?: string; body?: string }) => `${n.kind ?? 'note'}: ${n.title ?? ''}${n.body ? ` — ${String(n.body).slice(0, 120)}` : ''}`)
    const prompt = `CREATOR DNA: ${JSON.stringify(dna).slice(0, 1200)}\n\nHER REAL POSTS (plays, likes, what the reader learned): ${JSON.stringify(evidence ?? {}).slice(0, 5000)}${nicheLines.length ? `\n\nNICHE EVIDENCE (real high-reach videos and viewer objections in her niche):\n${nicheLines.join('\n')}` : ''}`
    const model = modelForTask('read')
    const personas = normalizePanel(await geminiJson(PANEL_SYSTEM, prompt, PANEL_SCHEMA, 45_000, 0, model))
    if (personas.length < 5) { log('info', 'panel_build', { event: 'panel_build', voice: v.voice_id, personas: personas.length, kept: false }); return }
    await db.from('audience_panels').upsert({
      voice_id: v.voice_id, owner_id: v.owner_id, personas, model, posts_seen: v.posts,
      built_from: { v: PANEL_VERSION, posts: (evidence as { n?: number } | null)?.n ?? 0, dna: true, niche_notes: nicheLines.length }, built_at: new Date().toISOString(),
    }, { onConflict: 'voice_id' })
    log('info', 'panel_build', { event: 'panel_build', voice: v.voice_id, personas: personas.length, kept: true })
  } catch (err) {
    log('error', 'panel_build_failed', { voice: v.voice_id, error: err instanceof Error ? err.message.slice(0, 200) : String(err) })
  }
}

// ⚖️ NOTHING UNTESTED IS THE COMMON ANSWER. Asking every 15s regardless was
// tens of thousands of `audience_untested` scans returning nothing; an empty
// answer now pushes the next ask out (15s → 5min), and a hit makes it due again.
export const untestedGate = createEmptyProbeGate(AUDIENCE_INTERVAL_MS, 5 * 60 * 1000)

/** Final check states. A blueprint with no check_status was never sent to the
 *  check, so nothing is pending; 'unchecked' means it is still running. */
export const FINAL_CHECK = ['checked', 'general', 'needs_answers', 'not_fully_checked'] as const
export function checkSettled(bp: unknown): boolean {
  const cs = (bp && typeof bp === 'object' ? (bp as { check_status?: unknown }).check_status : undefined)
  return cs === undefined || cs === null || (FINAL_CHECK as readonly unknown[]).includes(cs)
}

export async function runAudienceTests(log: Log): Promise<void> {
  if (!untestedGate.due()) return
  // ⚠️ THE HONESTY CHECK RUNS AFTER THE SAVE, IN THE BACKGROUND (advisor,
  // panel 13). Viewers that read and write the blueprint while it is still
  // 'unchecked' race the check and can overwrite its repairs. So a script is
  // taken only once its check has settled; the rest wait for a later poll.
  const { data, error } = await db.rpc('audience_untested', { p_limit: 10 })
  if (error) { untestedGate.empty(); log('error', 'audience_untested_failed', { error: error.message }); return }
  const rows = Array.isArray(data) ? data as Array<{ blueprint: unknown }> : []
  const waiting = rows.filter((x) => !checkSettled(x.blueprint)).length
  if (waiting) log('info', 'audience_waits_for_check', { event: 'audience_waits_for_check', waiting })
  type Untested = { id: string; user_id: string; blueprint: unknown; reference_note: string | null; profile: Record<string, unknown> | null; voice_id: string | null }
  // Up to CROWD_PARALLEL scripts at once: a live-38 run saves many in a row,
  // and each one's viewers take about a minute.
  const ready = rows.filter((x) => checkSettled(x.blueprint)).slice(0, CROWD_PARALLEL) as unknown as Untested[]
  if (!ready.length) { untestedGate.empty(); return }
  untestedGate.found()
  await Promise.all(ready.map((g) => testOne(g, log)))
}

/** Scripts the viewers take at once. */
export const CROWD_PARALLEL = 3

async function testOne(g: { id: string; user_id: string; blueprint: unknown; reference_note: string | null; profile: Record<string, unknown> | null; voice_id: string | null }, log: Log): Promise<void> {
  const model = modelForTask('read')
  const stamp = (row: Record<string, unknown>) =>
    db.from('audience_tests').upsert({ generation_id: g.id, owner_id: g.user_id, model, created_at: new Date().toISOString(), ...row }, { onConflict: 'generation_id' })
  try {
    // ⚖️ TEST VIEWERS v2 (owner 10 Dec, one flow, on for everyone): the viewers
    // critique and pick; the writer revises; the writer's own check runs; the
    // revision ships only if the viewers prefer it blind. See crowd.ts. The old
    // loop that rewrote lines and swapped line 1 for a tested hook is gone: it
    // took the offline score from 6.62 to 5.22.
    const c = await runCrowd(g, log)
    if (c.blueprint) g = { ...g, blueprint: c.blueprint }
    const s = scriptFromBlueprint(g.blueprint)
    if (!s) { await stamp({ status: 'failed', failure: 'no hooks or script lines' }); return }
    // The grade the app shows (Result → Test viewers), on the script she now has.
    const p = g.profile ?? {}
    const emb = await geminiEmbed([s.concept, p.sub_niche, p.niche, p.audience].filter(Boolean).join(' | '))
    const [notes, lessons, product, panelRow] = await Promise.all([
      emb ? db.rpc('brain_brief_scoped', { p_embedding: `[${emb.join(',')}]`, p_owner: g.user_id, p_k: 30 }).then((r) => r.data) : null,
      db.rpc('creator_audience_lessons', { p_owner: g.user_id }).then((r) => r.data),
      productFacts(g.user_id, g.reference_note),
      g.voice_id
        ? db.from('audience_panels').select('personas').eq('voice_id', g.voice_id).maybeSingle().then((r) => r.data)
        : null,
    ])
    const panel = (Array.isArray(panelRow?.personas) ? panelRow.personas : []) as Persona[]
    const facts: string[] = await db.from('creator_knowledge').select('id, text')
      .eq('owner_id', g.user_id).eq('sensitive', false).is('creator_excluded_at', null).is('superseded_at', null)
      .is('product_entity_id', null)
      .in('basis', ['stated', 'demonstrated']).order('times_seen', { ascending: false }).limit(40)
      .then((r) => (r.data ?? []).map((k: { text?: string | null }) => String(k.text ?? '')).filter(Boolean), () => [])
    const bpIn = (g.blueprint && typeof g.blueprint === 'object' ? g.blueprint : {}) as Record<string, unknown>
    const family = typeof bpIn.script_family === 'string' ? bpIn.script_family : null
    const shape = family ? FAMILY_SHAPE[family as keyof typeof FAMILY_SHAPE] ?? null : null
    const objections = (Array.isArray(notes) ? notes : [])
      // Only her own questions or her exact sub-niche's, and never a question a test viewer asked (not a real person).
      .filter((n: { kind: string; is_hers?: boolean; sub_niche?: string | null; body?: string | null }) => n.kind === 'objection' && !/asked by a test viewer/i.test(String(n.body ?? ''))
        && (n.is_hers || (typeof p.sub_niche === 'string' && (n.sub_niche ?? '').toLowerCase() === p.sub_niche.toLowerCase())))
      .map((n: { title: string }) => n.title)
    const dna = { niche: p.niche, sub_niche: p.sub_niche, audience: p.audience, tone: p.voice ?? p.tone, goal: p.goal }
    const r = normalizeAudience(await geminiJson(AUDIENCE_SYSTEM, audiencePrompt(s, { dna, product, objections, lessons, panel, family, shape, facts }), AUDIENCE_SCHEMA, 45_000, 0, model), s)
    if (!r) { await stamp({ status: 'failed', failure: 'panel too small' }); return }
    await stamp({
      status: 'done', panel_size: r.viewers.length, hooks: r.hooks, best_hook: r.best_hook,
      viewers: r.viewers, fixes: r.fixes, summary: r.summary,
      panel_voice_id: panel.length ? g.voice_id : null,
      working: r.working, needs_her: r.needs_her, unverified: r.unverified, out_of_scope: r.out_of_scope,
      improved: { crowd: c.record },
    })
    // ⚖️ A TEST VIEWER IS NOT A REAL PERSON (owner rule: never invent a fact).
    // Their questions used to be filed as her objection notes, and came back to
    // the writer as "what her audience asks". They are kept on the test row only.
    log('info', 'audience_test', { event: 'audience_test', generation: g.id, panel: r.viewers.length, of: PANEL_SIZE, best_hook: r.best_hook, crowd: c.record.why, fixes: r.fixes.length, her_panel: panel.length > 0, promise_kept: r.promise_kept, needs_her: r.needs_her.length })
  } catch (err) {
    const failure = err instanceof Error ? err.message.slice(0, 300) : 'unknown'
    // A quota wall says nothing about the script: leave it untested so the next tick retries.
    if (/quota|429|API key|GEMINI_API_KEY/i.test(failure)) { log('error', 'audience_stopped', { error: failure }); return }
    await stamp({ status: 'failed', failure })
    log('error', 'audience_failed', { generation: g.id, error: failure })
  }
}

// ── HER REAL AUDIENCE'S QUESTIONS moved to commentMining.ts (owner brief
// 2026-10-01): they become CANDIDATES she confirms, never notes filed unseen.

// ── HER OWN REPLIES (24-ideas #9): when she answered a question under her post,
// her reply is her own first-person words. Filed into `creator_knowledge` as a
// stated example, source 'reply', with the question as its evidence and the
// post as its trace. Never paraphrased: the row IS her reply.
export async function fileHerReplies(log: Log): Promise<void> {
  const { data } = await db.from('post_questions')
    .select('id, owner_id, post_id, question, her_reply').not('her_reply', 'is', null).is('reply_filed_at', null)
    .order('created_at').limit(10)
  let filed = 0
  for (const q of (data ?? []) as Array<{ id: string; owner_id: string; post_id: string; question: string; her_reply: string }>) {
    const { data: voice } = await db.from('brand_voices').select('id').eq('owner_id', q.owner_id).eq('status', 'ready')
      .order('updated_at', { ascending: false }).limit(1).maybeSingle()
    const { error } = await insertKnowledge(db as never, [{
      owner_id: q.owner_id, voice_id: voice?.id ?? null, kind: 'example',
      text: q.her_reply.slice(0, 240), basis: 'stated', source: 'reply', confidence: 0.9, times_seen: 1,
      evidence: `Asked under her post: ${q.question}`.slice(0, 240),
      source_ref: `post:${q.post_id}`, last_observed_at: new Date().toISOString(),
      // Her own words, but the same sensitivity gate as every other fact.
      sensitive: isPrivate(`${q.question} ${q.her_reply}`),
    }] as never)
    if (!error) filed += 1
    else log('error', 'her_reply_file_failed', { error: String(error.message ?? '').slice(0, 200) })
    await db.from('post_questions').update({ reply_filed_at: new Date().toISOString() }).eq('id', q.id)
  }
  if (filed) log('info', 'her_replies_filed', { event: 'her_replies_filed', filed })
}

// ── HER ANSWERS GO INTO THE SCRIPT (owner audit 2026-10-01, Option C). The
// panel names a fact only she can give; she answers it on the page
// (answer_panel_question); this writes her answer into the line it belongs in.
// ⚖️ Only her answer's words may enter: the rewrite is checked so no other new
// number, name or private matter rides in with it.
export async function runPanelAnswers(log: Log): Promise<void> {
  const { data, error } = await db.rpc('panel_answers_pending', { p_limit: 1 })
  if (error) { log('error', 'panel_answers_failed', { error: error.message }); return }
  const t = (Array.isArray(data) ? data[0] : null) as { generation_id: string; owner_id: string; blueprint: unknown; needs_her: unknown } | null
  if (!t) return
  const qs = (Array.isArray(t.needs_her) ? t.needs_her : []) as Array<Record<string, unknown>>
  const pending = qs.map((q, i) => ({ q, i })).filter(({ q }) => typeof q.answer === 'string' && !q.applied_at)
  const now = new Date().toISOString()
  const markAll = (applied: boolean) => qs.map((q, i) => (pending.some((p) => p.i === i) ? { ...q, applied_at: now, applied } : q))
  const s = scriptFromBlueprint(t.blueprint)
  if (!s || pending.length === 0) { await db.from('audience_tests').update({ needs_her: markAll(false) }).eq('generation_id', t.generation_id); return }
  try {
    const answers = pending.map(({ q }) => ({ question: String(q.question ?? ''), answer: String(q.answer), beat: Number(q.beat ?? -1) }))
    const herWords = answers.map((a) => a.answer).join(' ')
    const privateFacts: string[] = await db.from('creator_knowledge').select('text, evidence')
      .eq('owner_id', t.owner_id).or('sensitive.eq.true,creator_excluded_at.not.is.null,superseded_at.not.is.null').limit(200)
      .then((r) => (r.data ?? []).map((k: { text?: string | null; evidence?: string | null }) => `${k.text ?? ''}. ${k.evidence ?? ''}`), () => [])
    const model = modelForTask('read')
    const drafted = applyLineRewrites(s.lines, await geminiJson(ANSWER_REWRITE_SYSTEM, answerRewritePrompt(s, answers), SCRIPT_REWRITE_SCHEMA, 30_000, 0, model), herWords)
    const allowedText = [...s.hooks, ...s.lines, herWords].join('\n')
    const ok = drafted ? drafted.changed.filter((i) => rewriteIsSafe(drafted.lines[i], { allowedText, excludedTexts: privateFacts })) : []
    if (drafted && ok.length) {
      const bp = { ...(t.blueprint as Record<string, unknown>) }
      const script = [...(bp.script as Array<Record<string, unknown>>)]
      for (const i of ok) { const at = s.at?.[i]; if (at !== undefined && script[at]) script[at] = { ...script[at], line: drafted.lines[i] } }
      bp.script = script
      if (Array.isArray(bp.shot_list)) bp.shot_list = syncShotListSpokenText(bp.shot_list as Array<Record<string, unknown>>, script).shots
      await db.from('generations').update({ blueprint: bp }).eq('id', t.generation_id)
    }
    await db.from('audience_tests').update({ needs_her: markAll(ok.length > 0) }).eq('generation_id', t.generation_id)
    log('info', 'panel_answer_applied', { event: 'panel_answer_applied', generation: t.generation_id, answers: answers.length, lines: ok.length })
  } catch (err) {
    const failure = err instanceof Error ? err.message.slice(0, 200) : 'unknown'
    if (/quota|429|API key|GEMINI_API_KEY/i.test(failure)) { log('error', 'panel_answers_stopped', { error: failure }); return }
    await db.from('audience_tests').update({ needs_her: markAll(false) }).eq('generation_id', t.generation_id)
    log('error', 'panel_answer_failed', { generation: t.generation_id, error: failure })
  }
}
