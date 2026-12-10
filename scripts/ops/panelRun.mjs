// THE FICTIONAL CREATOR PANEL RUN (owner, 13 Oct): `scriptBatch.mjs --group=panel`.
//
// 40 requests (scripts/ops/fixtures/fictional-panel.json), each run AS its own
// fictional creator account — not the heartbeat — so each script sees only that
// creator's voice, stories and products. The accounts and their owner ids live
// in one PRIVATE `test_run_files` row (kind 'other', written by
// seedFictionalPanel.mjs); only that row's id travels through the workflow.
//
// ⚖️ CURRENT PIPELINE, GATE IN MEASURE MODE. The edge treats these accounts as
// test accounts by identity (app_metadata), so the invention gate classifies
// and records (blueprint.invention_gate, gate_ledger, writer_supply) and never
// repairs. Nothing here asks for repair.
//
// ⚖️ A CREATOR WHO IS ASKED, SKIPS. When the writer asks first (409
// READINESS_INCOMPLETE), the stand-in answers "Nothing specific, keep it
// general." and picks the request's own product (or none), so the only material
// is what is on file. Answers are marked simulated in the results.
//
// ⚖️ ANSWERING MODE (PANEL_ANSWER_MODE=fixture). To measure whether questions
// fill gaps, the stand-in answers each 409 question with the creator's own
// fictional fixture answer (creators[].answers, keyed story / product_slot /
// niche / profile); a field with no answer still gets the skip text. Default
// is `skip`, so existing runs are unchanged. Each row records questions asked,
// fields asked, question_necessity (from the blueprint) and question_use
// (whether the answer words reach the script). Logs carry counts only.
//
// ⚖️ BUDGET. After every script the estimated spend so far (ai_cost_by_stage_script,
// UNCONFIRMED prices) is read; past PANEL_BUDGET_USD (default 2.5) the run stops.
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { templateOf } from './templateOf.mjs'
import { loadPanelFixture } from './panelFixture.mjs'
import { awaitChecked, backgroundPending, blueprintLoader, checkUnsettled } from './awaitChecked.mjs'
import { realisticPlan, planSummary, realisticBody, realisticCostReport } from './realisticPanelPlan.mjs'

export const PANEL_SKIP_ANSWER = 'Nothing specific, keep it general.'
// A request's duration profile (templateData.ts DURATION_PROFILES) sets its target length.
export const PROFILE_SECONDS = { sprint: 30, standard: 60, deep: 90 }

// ⚖️ MODES (modes harness). A request's mode is its explicit `mode` field:
// 'reference' (remix a MADE-UP reference stored in the fixture) or 'idea' (the
// creator's own idea text, door=idea, no product). Requests written before
// modes existed carry no `mode` and read as 'panel', so PANEL_MODES=reference,idea
// selects exactly the mode requests and nothing older.
export const PANEL_MODE_NAMES = ['panel', 'reference', 'idea']
export const modeOf = (r) => (r?.mode === 'reference' || r?.mode === 'idea' ? r.mode : 'panel')

/** Which requests run. `modes`: list from PANEL_MODES or `--group=panel:reference,panel:idea`
 * (empty = all). `range`: PANEL_RANGE "48-63" or "48,50,60-63", the 1-based request NUMBER as
 * in its id panel-NN (empty = all). Returns the 0-based fixture indexes, in fixture order,
 * so `n` (and the idempotency key `${batch}-${n}`) never moves when a subset runs. */
export function panelSelection(fixture, { modes = [], range = '' } = {}) {
  const want = new Set(modes.map((m) => String(m).trim().toLowerCase()).filter(Boolean))
  for (const m of want) if (!PANEL_MODE_NAMES.includes(m)) throw new Error(`panel: unknown mode ${m} (use ${PANEL_MODE_NAMES.join(', ')})`)
  let inRange = () => true
  const spec = String(range ?? '').trim()
  if (spec) {
    // Panel 14: '+' and ';' separate parts too, so a list fits in the comma-split group field.
    const parts = spec.split(/[,+;]/).map((p) => p.trim()).filter(Boolean).map((p) => {
      const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(p)
      if (!m) throw new Error(`panel: bad PANEL_RANGE part "${p}" (use e.g. 48-63)`)
      const a = Number(m[1]), b = Number(m[2] ?? m[1])
      if (a < 1 || b < a) throw new Error(`panel: bad PANEL_RANGE part "${p}"`)
      return [a, b]
    })
    inRange = (num) => parts.some(([a, b]) => num >= a && num <= b)
  }
  return fixture.requests.map((r, n) => n).filter((n) => inRange(n + 1) && (!want.size || want.has(modeOf(fixture.requests[n]))))
}

/** Modes and range from the environment and a `--group=` value. `panel:reference` tokens in the
 * group (the script-batch workflow's free-text `group` input) add to PANEL_MODES. */
export function panelFilterFromEnv(env = process.env, group = '') {
  const tokens = String(group ?? '').split(',').map((x) => x.trim())
  const fromGroup = tokens.filter((x) => x.startsWith('panel:')).map((x) => x.slice(6))
  const fromEnv = String(env.PANEL_MODES ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  // Panel 13: the workflow's free-text group carries the range and the viewer arms
  // (`panel-range:64-87`, `panel-viewer-arms`), so no workflow input is needed. Env wins.
  const rangeTok = tokens.find((x) => x.startsWith('panel-range:'))?.slice('panel-range:'.length) ?? ''
  const out = { modes: [...new Set([...fromEnv, ...fromGroup])], range: String(env.PANEL_RANGE ?? '').trim() || rangeTok.trim() }
  if (tokens.includes('panel-viewer-arms')) out.viewerArms = true
  // compare-3 proofs: `panel-repeat:7+29` runs those requests (1-based, like the
  // range) a second time at the end, for the same creator, so the second
  // question can be checked against the first.
  const repTok = tokens.find((x) => x.startsWith('panel-repeat:'))?.slice('panel-repeat:'.length) ?? ''
  const repeat = repTok.split(/[+;]/).map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x >= 1)
  if (repeat.length) out.repeat = repeat
  // The 12: `panel-no-skip:30+95` keeps those requests (1-based) off the skip path, so a creator with
  // no material is asked her questions. A bare `panel-no-skip` turns the skip path off for the run.
  if (tokens.includes('panel-no-skip')) out.noSkip = 'all'
  if (tokens.includes('panel-old-flow')) out.oldFlow = true
  const nsTok = tokens.find((x) => x.startsWith('panel-no-skip:'))?.slice('panel-no-skip:'.length) ?? ''
  const noSkip = nsTok.split(/[+;]/).map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x >= 1)
  if (noSkip.length) out.noSkip = noSkip
  return out
}
/** Is this request (0-based fixture index) on the skip path ("Skip and write now")? Every 5th, unless the run says not. */
export const panelSkipPath = (n, filter = {}) => n % 5 === 4 && filter.noSkip !== 'all' && !(Array.isArray(filter.noSkip) && filter.noSkip.includes(n + 1))

/**
 * FULL FLOW (owner, 10 Dec): the panel goes through Create like a real user,
 * Questions → Pick a direction → Write, answering every question from her own
 * material, and never takes the "skip and write now" path. Default for every run;
 * `panel-old-flow` restores the old direct write (for a before/after only).
 */
export const panelFullFlowOn = (filter = {}) => filter.oldFlow !== true
/** The direction a real user would tap: the first card that needs nothing more, else the first card. */
export function pickDirection(directions) {
  const ds = Array.isArray(directions) ? directions.filter((d) => d && (d.kind || d.gist)) : []
  const d = ds.find((x) => !(Array.isArray(x.needs) && x.needs.length)) ?? ds[0] ?? null
  return d ? { kind: String(d.kind ?? ''), gist: String(d.gist ?? '') } : null
}

/**
 * FULL FLOW: what the new Create screens send (spec create-flow-final.md): a start
 * (idea / reference / product), one of the v1 goals, and a length of 30/60/90 or
 * "same" (reference only). Spread over the run: every 6th request without a product
 * lets Twin decide the goal, every 2nd reference keeps the reference's length.
 * Gallery is not covered (the panel has no gallery media).
 */
export function v1Body(r, body, n) {
  const hasProduct = !!body.selected_product_id
  const old = String(r.goal ?? '')
  let goal = old === 'sell' ? 'sell' : old === 'leads' ? (hasProduct ? 'leads' : 'teach')
    : ['personal_brand', 'entertain'].includes(old) ? 'story' : old === 'conversations' ? 'conversation' : 'teach'
  if (!hasProduct && n % 6 === 3) goal = 'decide'
  const start = body.door === 'reference' ? 'reference' : hasProduct ? 'product' : 'idea'
  const secs = Number(body.target_seconds)
  const snapped = secs <= 40 ? 30 : secs <= 75 ? 60 : 90
  const target_seconds = start === 'reference' && n % 2 === 0 ? 'same' : snapped
  return { start, goal, target_seconds }
}

/** Does a `--group=` value ask for the panel (`panel` or any `panel:<mode>` token)? */
export const isPanelGroup = (group) => String(group ?? '').split(',').map((x) => x.trim()).some((x) => x === 'panel' || x.startsWith('panel:'))

/** The panel scenarios (40 in the fixture), in fixture order, with the account and product resolved.
 * `limit` is applied BEFORE resolving accounts (and after any mode/range filter), so a limited run
 * only needs its own creators seeded. `n` is always the request's fixture index. */
export function panelScenarios(fixture, accountsDoc, limit = Infinity, filter = {}) {
  const byKey = new Map((accountsDoc?.accounts ?? []).map((a) => [a.key, a]))
  return panelSelection(fixture, filter).slice(0, limit).map((n) => {
    const r = fixture.requests[n]
    const acct = byKey.get(r.creator)
    if (!acct) throw new Error(`panel: no seeded account for creator ${r.creator}`)
    const productId = r.product ? acct.products?.[r.product] : null
    if (r.product && !productId) throw new Error(`panel: creator ${r.creator} has no seeded product ${r.product}`)
    const mode = modeOf(r)
    if (mode === 'reference' && !r.reference?.fictional) throw new Error(`panel: ${r.id} is reference mode without a fictional stored reference`)
    const body = { goal: r.goal, door: mode === 'reference' ? 'reference' : productId ? 'product' : 'idea', reference_note: r.note, target_seconds: PROFILE_SECONDS[r.profile] ?? [30, 45, 60][n % 3],
      ...(productId ? { selected_product_id: productId } : {}),
      // Reference mode: the made-up reference's example.com url plus the transcript row the run
      // stores for it (transcript_id is filled in at run time by storeFictionalReference).
      ...(mode === 'reference' ? { reference_url: r.reference.url, ...(r.reference_use ? { reference_use: r.reference_use } : {}) } : {}),
      // Coverage requests (plan v5.1 item I) name the idea angle the template choice ranks by.
      ...(r.angle ? { angle: { kind: r.angle, gist: r.note } } : {}) }
    if (panelFullFlowOn(filter)) Object.assign(body, v1Body(r, body, n))
    return { n, group: 'panel', mode, label: `${r.creator} ${r.kind}`, id: r.id ?? null, template: r.template ?? null, profile: r.profile ?? null, lacks: r.lacks ?? [], creator: r.creator, kind: r.kind, product: r.product ?? null, owner_id: acct.owner_id, email: acct.email, reference: mode === 'reference' ? r.reference : null, body }
  })
}

/** Repeat scenarios: request k (1-based) again, last, as n = REPEAT_BASE + fixture index (request_n keeps the index). */
export const REPEAT_BASE = 1000
export function withRepeats(list, fixture, accountsDoc, repeat = []) {
  const extra = repeat.map((k) => {
    const base = panelScenarios(fixture, accountsDoc, Infinity, { range: String(k) })[0]
    return base ? { ...base, n: REPEAT_BASE + base.n, request_n: base.n, repeat_of: base.n } : null
  }).filter(Boolean)
  return [...list, ...extra]
}

/** The `transcripts` row a fictional reference is stored as: the creator's own row (the edge reads
 * transcript_id only for owner_id = the caller), subject 'reference' so it is never read as her voice. */
export function fictionalTranscriptRow(ownerId, ref) {
  if (!ref?.fictional) throw new Error('panel: refusing to store a reference not marked fictional')
  if (!/^https:\/\/example\.com\//.test(String(ref.url))) throw new Error('panel: a fictional reference url must be at example.com')
  return { owner_id: ownerId, source_url: ref.url, platform: ref.platform ?? null, duration_sec: ref.duration_sec ?? null, text: ref.text, structure: ref.structure ?? null, subject: 'reference' }
}

/** Store (or reuse) the fictional reference as a transcripts row; returns its id. Nothing is fetched. */
export async function storeFictionalReference(admin, ownerId, ref) {
  const row = fictionalTranscriptRow(ownerId, ref)
  const { data: prior } = await admin.from('transcripts').select('id').eq('owner_id', ownerId).eq('source_url', row.source_url).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (prior?.id) return prior.id
  const { data, error } = await admin.from('transcripts').insert(row).select('id').single()
  if (error || !data?.id) throw new Error(`panel: could not store the fictional reference: ${error?.message ?? 'no id'}`)
  return data.id
}

/** Requests × estimated USD per request (owner's planning figure, not a measured price). */
export const PANEL_EST_USD_PER_REQUEST = 0.05
export const panelEstimate = (count, perRequest = PANEL_EST_USD_PER_REQUEST) => Math.round(count * perRequest * 100) / 100

/** The 409 readiness field → the fixture answer key (Need Check / questionUsefulness kinds). */
export const ANSWER_KEY_FOR_FIELD = {
  story: 'story', product_slot: 'product_slot', claims: 'product_slot', origin: 'product_slot', offer: 'product_slot',
  niche: 'niche', angle: 'niche', profile: 'profile', audience: 'profile',
}

/** Plan B panel (owner decision 5): PANEL_PLAN_B=on sends `plan_b: true`, so the
 * edge assembles the Product-mode body by code (still off when PLAN_B_ASSEMBLY=off). */
export function panelPlanB(env = process.env) {
  return env.PANEL_PLAN_B === 'on' || env.PANEL_PLAN_B === 'true'
}

/** THE SECOND ARM (plan v5.4 §20): the per-request arm from the PRIVATE panel row.
 * The row may carry `arms: {"plan_b": [n, ...]}` (request indexes, fixture order)
 * or `ab_split: "alternate"` (odd n → plan_b, even n → writer). When `arms` is
 * present it wins. No field and PANEL_PLAN_B unset → every request is 'writer'.
 * PANEL_PLAN_B=on still forces every request to plan_b. Returns 'writer'|'plan_b'. */
export function panelArm(accountsDoc, n, env = process.env) {
  if (panelPlanB(env)) return 'plan_b'
  const list = accountsDoc?.arms?.plan_b
  if (Array.isArray(list)) return list.map(Number).includes(Number(n)) ? 'plan_b' : 'writer'
  if (accountsDoc?.ab_split === 'alternate') return Number(n) % 2 === 1 ? 'plan_b' : 'writer'
  return 'writer'
}

/** Is any arm assignment configured (row field or env)? */
export function panelArmsOn(accountsDoc, env = process.env) {
  return panelPlanB(env) || Array.isArray(accountsDoc?.arms?.plan_b) || accountsDoc?.ab_split === 'alternate'
}

/** PANEL-12 REFILL ARMS (plan v6.1 §27): the refill arm per request, from the
 * private row's `refill_arm` or env PANEL_REFILL_ARM (env wins).
 * 'baseline_p10' (arm A) = the panel-10 refill (relevance filter and story-hook
 * dedupe off); 'refill_v2' (arm B) = arm A + REFILL_V2, the only difference.
 * 'alternate' = per-request A/B split on the SAME batch of requests: odd n →
 * 'baseline_p10', even n → 'refill_v2' (like ab_split alternate; it does NOT
 * touch the plan_b arm). Anything else = no field (the edge env decides). */
export function refillArm(accountsDoc, env = process.env, n = null) {
  const a = env.PANEL_REFILL_ARM || accountsDoc?.refill_arm
  if (a === 'alternate') return n == null ? 'alternate' : Number(n) % 2 === 1 ? 'baseline_p10' : 'refill_v2'
  return a === 'baseline_p10' || a === 'refill_v2' ? a : null
}

/** The body fields for an arm: plan_b:true only on the plan_b arm; panel_arm recorded when arms are on; refill_arm when set. */
export function armBody(accountsDoc, n, env = process.env) {
  const ra = refillArm(accountsDoc, env, n)
  const refill = ra ? { refill_arm: ra } : {}
  if (!panelArmsOn(accountsDoc, env)) return refill
  const arm = panelArm(accountsDoc, n, env)
  return arm === 'plan_b' ? { plan_b: true, panel_arm: 'plan_b', ...refill } : { panel_arm: 'writer', ...refill }
}

/** THE QUALITY PROFILE ARMS (plan v6.8 §33): `quality_profile` on the private
 * panel row, or env PANEL_QUALITY_PROFILE (env wins). One profile
 * ('full_stack' | 'baseline_p10' | 'ablate:<LEVER>') runs every request on it;
 * a list (array, or comma-separated) runs EVERY request once PER ARM, so the
 * arms are compared on the SAME requests; 'paired' = baseline_p10,full_stack.
 * Unknown names are dropped. No field = no body field (the edge default for
 * test accounts is full_stack). Real creators never honour the field. */
export const QUALITY_LEVER_NAMES = ['REFILL_V2', 'SPINE_COMPLETE', 'POLISH_REORDER', 'BEST_OF_N_JUDGE', 'HOOK_GATE_V2', 'POLISH_CHECK_V2', 'VOICE_BARE_LINES', 'QUALITY_CONTROLLER']
export function qualityProfileName(v) {
  const s = String(v ?? '').trim()
  if (s === 'baseline_p10' || s === 'full_stack') return s
  const m = /^ablate:([A-Za-z0-9_]+)$/.exec(s)
  return m && QUALITY_LEVER_NAMES.includes(m[1].toUpperCase()) ? `ablate:${m[1].toUpperCase()}` : null
}
export function qualityArms(accountsDoc, env = process.env) {
  const raw = env.PANEL_QUALITY_PROFILE || accountsDoc?.quality_profile
  if (!raw) return []
  const list = raw === 'paired' ? ['baseline_p10', 'full_stack'] : Array.isArray(raw) ? raw : String(raw).split(',')
  return [...new Set(list.map(qualityProfileName).filter(Boolean))]
}
/** Request n of arm k is stored as n + k × this stride (script_batch_results.n), so arms never collide. */
export const QUALITY_ARM_STRIDE = 1000
/** One scenario per request per arm. A single arm keeps n; arm k > 0 is n + k × stride. `request_n` is the fixture index. */
export function expandQualityArms(list, arms) {
  if (!arms.length) return list
  return arms.flatMap((arm, k) => list.map((sc) => ({ ...sc, n: sc.n + k * QUALITY_ARM_STRIDE, request_n: sc.n, quality_profile: arm })))
}

export function panelAnswerMode(env = process.env) {
  return env.PANEL_ANSWER_MODE === 'fixture' ? 'fixture' : 'skip'
}

/**
 * Plan v7.1 WP12: the ANGLE LOOP (PANEL_ANGLE_LOOP=on). The question engine's
 * two questions are answered the way a creator would: her fictional fixture
 * answer for the question's kind (story / product_slot / niche / profile),
 * else a skip. Returns the mn_answers the request carries and the per-question
 * outcomes to send back as angle_answer. Default off: existing runs unchanged.
 */
/**
 * Panel 13 (owner 5 Nov): VIEWERS ON vs OFF (PANEL_VIEWER_ARMS=on). Paired on
 * the same generation: the OFF arm is the script as the writer saved it; the ON
 * arm is the same generation after the test viewers have run. The worker
 * applies the viewers' line rewrites only for owners listed in AUDIENCE_REWRITE,
 * so the panel ids must be listed there. Default off: runs are unchanged.
 */
/** Panel 13 per-arm counts: the gate's invented (I) sentences after repair, the
 *  copied hook kept by hygiene, and the final check state. Counts only. */
export function armMetrics(bp) {
  const g = bp?.invention_gate
  const invented = g?.after?.I ?? g?.before?.I ?? null
  return {
    check_status: bp?.check_status ?? null,
    gate_outcome: g?.outcome ?? null,
    invented_after: typeof invented === 'number' ? invented : null,
    hook_copied: Number(bp?.script_hygiene?.hook_copied ?? 0),
    wrong_product: Number(bp?.script_hygiene?.wrong_product ?? 0),
    mixed_products: Number(bp?.script_hygiene?.mixed_products ?? 0),
    beats: Array.isArray(bp?.script) ? bp.script.filter((b) => typeof b?.line === 'string' && b.line.trim()).length : 0,
  }
}

export function panelViewerArmsOn(env = process.env) {
  return env.PANEL_VIEWER_ARMS === 'on'
}

/** Waits for the viewers' result on one generation: 'done' | 'failed' | 'timeout'. */
export async function awaitViewers(load, id, { timeoutMs = 600_000, pollMs = 10_000, now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const start = now()
  for (;;) {
    const status = await load(id).catch(() => null)
    if (status === 'done' || status === 'failed') return { status, waited_ms: now() - start }
    if (now() - start >= timeoutMs) return { status: 'timeout', waited_ms: now() - start }
    await sleep(pollMs)
  }
}

export function panelAngleLoopOn(env = process.env) {
  return env.PANEL_ANGLE_LOOP === 'on'
}
export function angleLoopAnswers(questions, creatorAnswers) {
  const mn = {}
  const sends = []
  for (const q of questions ?? []) {
    if (!q?.key || !/^mn:/.test(q.key)) continue
    const a = creatorAnswers?.[q.kind]
    const answer = typeof a === 'string' && a.trim() ? a.trim() : null
    if (answer) mn[q.key] = answer
    sends.push({ key: q.key, piece: q.piece, ask_id: q.ask_id ?? undefined, ...(answer ? { answer } : { skip: true }) })
  }
  return { mn_answers: mn, sends }
}

/** Answers for a 409 in fixture mode: the creator's fixture answer per field, else the skip text. */
export function fixtureAnswers(questions, body, creatorAnswers, creator = null, request = null) {
  const base = skipAnswers(questions, body)
  for (const q of questions ?? []) {
    if (!q?.field || q.field === 'selected_product') continue
    const a = creatorAnswers?.[ANSWER_KEY_FOR_FIELD[q.field] ?? q.field]
    if (typeof a === 'string' && a.trim()) { base.readiness_answers[q.field] = a; continue }
    // FULL FLOW (owner, 10 Dec): no written answer still gets one from her own material, never the skip.
    if (creator) {
      const used = Object.values(base.readiness_answers).filter((x) => typeof x === 'string' && x !== PANEL_SKIP_ANSWER)
      const own = answerByKind(q, creator, request, used)
      if (own) base.readiness_answers[q.field] = own
    }
  }
  return base
}

/**
 * FULL FLOW (owner, 10 Dec): each question she was asked, the answer she gave
 * (from her own fixture material) and whether that answer reached the final
 * script. Fictional panel text only. For the owner's question-quality check.
 */
export function qaRecord(pairs, lines) {
  return (pairs ?? []).map((p) => {
    const skipped = !p.answer || p.answer === PANEL_SKIP_ANSWER
    const use = skipped ? { used: 0 } : panelQuestionUse({ a: p.answer }, lines)
    return { question: String(p.question ?? '').slice(0, 400), field: p.field ?? null, answer: skipped ? null : String(p.answer).slice(0, 600), skipped, used_in_script: use.used > 0 }
  })
}

const contentWords = (t) => String(t).toLowerCase().match(/[a-z0-9']{4,}/g) ?? []
/** question_use, local mirror of questionUsefulness.questionUse; skip answers are not counted as answered. */
export function panelQuestionUse(answers, lines) {
  const script = new Set(contentWords((lines ?? []).join(' ')))
  const used = []
  let answered = 0
  for (const [k, v] of Object.entries(answers ?? {})) {
    if (typeof v !== 'string' || !v.trim() || v === PANEL_SKIP_ANSWER) continue
    answered++
    const w = [...new Set(contentWords(v))]
    if (!w.length) continue
    if (w.filter((x) => script.has(x)).length >= Math.min(3, w.length)) used.push(k)
  }
  return { answered, used: used.length, used_keys: used }
}

/** The per-script question record (counts and field names only, no answer text). */
export function questionRecord({ mode, fields, answers, lines, bp }) {
  const qn = bp?.question_necessity ?? null
  return {
    answer_mode: mode,
    questions_asked: fields.length,
    fields_asked: [...new Set(fields)],
    question_necessity: qn ? { asked: qn.asked ?? 0, avoided_invented: qn.avoided_invented ?? 0, avoided_general: qn.avoided_general ?? 0 } : null,
    question_use: panelQuestionUse(Object.fromEntries(Object.entries(answers ?? {}).filter(([k]) => fields.includes(k))), lines),
  }
}

/** Batch totals over question records (counts only). */
export function questionSummary(records) {
  const rs = records.filter(Boolean)
  const fields = {}
  for (const r of rs) for (const f of r.fields_asked ?? []) fields[f] = (fields[f] ?? 0) + 1
  const sum = (f) => rs.reduce((t, r) => t + (f(r) ?? 0), 0)
  return {
    scripts: rs.length,
    scripts_asked: rs.filter((r) => r.questions_asked > 0).length,
    questions_asked: sum((r) => r.questions_asked),
    fields_asked: fields,
    necessity_asked: sum((r) => r.question_necessity?.asked),
    necessity_avoided_invented: sum((r) => r.question_necessity?.avoided_invented),
    necessity_avoided_general: sum((r) => r.question_necessity?.avoided_general),
    answered: sum((r) => r.question_use?.answered),
    used: sum((r) => r.question_use?.used),
  }
}

const PANEL14_ANSWERS = new URL('./fixtures/panel14-answers.json', import.meta.url)
let panel14Doc = null
/**
 * Panel 14 (facts-only writer): answers for a NEEDS_STORY stop with facts-only
 * questions. Each question's key (field) is answered from panel14-answers.json
 * for this request; a fixture "skip", or a key the fixture does not hold, is
 * sent as the skip text, which the edge stores as skipped and closes.
 */
export function panel14Answers(questions, body, requestId, doc = null, creator = null, request = null) {
  const d = doc ?? (panel14Doc ??= JSON.parse(readFileSync(PANEL14_ANSWERS, 'utf8')))
  const fixture = d?.requests?.[requestId]?.answers ?? {}
  const out = { ...(body.readiness_answers ?? {}) }
  for (const q of questions ?? []) {
    if (!q?.field) continue
    const v = fixture[q.field]
    // compare-3 (owner): the exact fixture answer when it is real material;
    // otherwise answered BY KIND from her fictional material, so a stopped
    // request can continue. Never her profile or niche text.
    const exact = typeof v === 'string' && v.trim() && v !== 'skip' && !isProfileText(v, creator) ? v : null
    const used = Object.values(out).filter((x) => typeof x === 'string')
    out[q.field] = exact && !used.includes(exact) ? exact : (answerByKind(q, creator, request, used) ?? exact ?? PANEL_SKIP_ANSWER)
  }
  return { readiness_answers: out }
}

const words = (t) => new Set(String(t ?? '').toLowerCase().match(/[a-z]{4,}/g) ?? [])
const shared = (a, b) => { const wb = words(b); let n = 0; for (const w of words(a)) if (wb.has(w)) n++; return n }
const normT = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
/**
 * compare-3 proof fixes (owner, 27 Nov): a story-piece question is answered
 * from THIS creator's fictional fixture (`piece_answers`), for the story the
 * question quotes ("In your story \"<first words>…\"") and the piece it asks
 * for. Never one shared text. Null when the fixture has no answer for it.
 */
export function pieceAnswer(q, creator) {
  const piece = String(q?.field ?? '').split(':')[4] ?? ''
  const quoted = /In your story "([^"…]+)/.exec(String(q?.question ?? ''))?.[1] ?? ''
  if (!piece || !quoted.trim()) return null
  const row = (creator?.piece_answers ?? []).find((r) => r?.fictional === true && normT(r.story).startsWith(normT(quoted)))
  const v = row?.[piece]
  return typeof v === 'string' && v.trim() ? v : null
}
/**
 * Final writer sets (owner, 4 Dec): the creator's own answer to a final-writer
 * question, by the question's key, for this request's note (`sim_answers`),
 * and her story pieces from `piece_answers`. The same table the offline
 * simulator answers from (finalSim.ts fixtureAnswerer). Null means she skips.
 */
export function simAnswer(q, creator, request) {
  const key = String(q?.field ?? q?.key ?? '')
  const mine = creator?.sim_answers?.[String(request?.note ?? '')] ?? {}
  const s = (v) => (typeof v === 'string' && v.trim() ? v : null)
  if (/^mn:fo:request:.*:again$/.test(key)) return s(mine.request_again) ?? s(mine.request)
  if (/^mn:fo:request:/.test(key)) return s(mine.request)
  if (/^mn:fo:piece:[^:]+:more$/.test(key)) return s(mine.more) ?? pieceAnswer(q, creator)
  if (/^mn:fo:piece:/.test(key)) return pieceAnswer(q, creator)
  if (/^mn:fo:product:/.test(key)) return s(mine.moment)
  if (/^mn:fo:story:/.test(key)) return s(mine.story)
  if (/^mn:fo:opinion:/.test(key)) return s(mine.opinion)
  if (/^mn:fo:steps:/.test(key)) return s(mine.steps)
  if (/^mn:fo:product_fact:/.test(key)) return s(mine.product_fact)
  return s(mine[String(q?.kind ?? '')])
}
/**
 * Never a dead end (owner, 4 Dec): how one request ended. `script` (a spoken
 * script came back), `question` (a question is waiting for her) or `none`.
 * With the note of a short script, the fallbacks used and the hook counts.
 */
export function finalOutcome(r, bp, lines) {
  const fo = bp?.facts_only ?? {}
  const result = lines.length > 0 ? 'script' : r?.status === 409 && r?.json?.code === 'NEEDS_STORY' && (r.json.questions ?? []).length > 0 ? 'question' : 'none'
  return {
    result,
    short: bp?.final_note?.short === true,
    under_bar: bp?.final_note?.under_bar === true,
    missing: Array.isArray(bp?.final_note?.missing) ? bp.final_note.missing.length : 0,
    fallbacks: Array.isArray(fo.fallbacks) ? fo.fallbacks.map((f) => String(f?.reason ?? '')) : [],
    from_plan: fo.from_plan === true,
    hooks: fo.hooks ? { options: fo.hooks.options ?? 0, strong: fo.hooks.strong ?? 0 } : null,
    stop_reason: result === 'none' ? String(r?.json?.stop_reason ?? r?.json?.code ?? r?.status ?? '') : null,
  }
}
/** Batch totals of finalOutcome (counts only). */
export function finalOutcomeSummary(outs) {
  const os = outs.filter(Boolean)
  const count = (f) => os.filter(f).length
  const by = {}
  for (const o of os) for (const f of o.fallbacks) by[f] = (by[f] ?? 0) + 1
  return {
    requests: os.length, scripts: count((o) => o.result === 'script'), questions_waiting: count((o) => o.result === 'question'), no_result: count((o) => o.result === 'none'),
    short_with_note: count((o) => o.short), under_bar: count((o) => o.under_bar), from_plan: count((o) => o.from_plan), fallbacks: by,
    hook_options: os.reduce((a, o) => a + (o.hooks?.options ?? 0), 0), strong_hooks: os.reduce((a, o) => a + (o.hooks?.strong ?? 0), 0),
    questions_asked: os.reduce((a, o) => a + (o.questions_asked ?? 0), 0), question_rounds: os.reduce((a, o) => a + (o.rounds ?? 0), 0),
  }
}
/** A creator's profile or niche text (never an answer to a material question). */
export function isProfileText(text, creator) {
  const t = String(text ?? '').trim().toLowerCase()
  if (!t) return false
  if (/^(?:i am|i'm|we are|we're)\s+(?:a|an|the|just a)\b/.test(t)) return true
  return ['profile', 'niche'].some((k) => String(creator?.answers?.[k] ?? '').trim().toLowerCase() === t)
}
/**
 * compare-3: answer a facts-only question by its kind (story, proof, steps,
 * opinion, number, product fact) from the creator's fictional material: the
 * item that best fits the request. Null when nothing of that kind exists.
 */
export function answerByKind(q, creator, request, used = []) {
  if (!creator) return null
  const a = answerByKindStrict(q, creator, request)
  if (a && !used.includes(a)) return a
  return fullFlowAnswer(q, creator, request, used) ?? a
}

/**
 * FULL FLOW (owner, 10 Dec): every question gets the answer this creator would
 * give, from her OWN seeded material (stories, story pieces, products, profile),
 * matched to what the question asks; never "keep it general", never invented,
 * and never the same text twice in one request. Null only when she has no
 * material at all.
 */
export function fullFlowAnswer(q, creator, request, used = []) {
  if (!creator) return null
  const key = String(q?.field ?? q?.key ?? '').toLowerCase()
  const kind = String(q?.kind ?? '').toLowerCase()
  const text = String(q?.question ?? '').toLowerCase()
  const fresh = (xs) => xs.map((x) => String(x ?? '').trim()).filter((x) => x && !used.includes(x) && !isProfileText(x, creator) && x !== PANEL_SKIP_ANSWER)
  const note = `${request?.note ?? ''} ${q?.question ?? ''}`
  const rank = (xs) => [...xs].sort((a, b) => shared(b, note) - shared(a, note))
  const stories = (creator.stories ?? []).filter((s) => s?.text && !s.messy)
  const storyText = (f = () => true) => rank(fresh(stories.filter(f).map((s) => s.text)))
  const pieces = creator.piece_answers ?? []
  const pieceOf = (field) => rank(fresh(pieces.map((r) => r?.[field])))
  const product = (creator.products ?? []).find((p) => p.key === request?.product) ?? (creator.products ?? [])[0] ?? null
  const facts = fresh((product?.facts ?? []).map((f) => f?.value))
  const has = (re) => re.test(key) || re.test(kind) || re.test(text)
  const first = (...lists) => { for (const l of lists) if (l.length) return l[0]; return null }
  // A question about ONE of her stories ("In your story "…", what …") is answered only from THAT story: its
  // piece row when the fixture has one (tried first, in answerByKindStrict), else the sentence of that same
  // story that holds the piece. Never another story's piece (that answers a different event).
  if (/:piece:/.test(key)) return storyPiece(q, creator, used)
  // Who it is for: her own description of who she talks to (the profile IS the answer here).
  if (has(/\bwho[_ ]?(?:for|is this|it'?s for)|audience|viewer/)) {
    const p = String(creator.answers?.profile ?? '').trim()
    if (p && !used.includes(p)) return p
  }
  if (has(/feel|felt/)) { const a = first(pieceOf('feeling')); if (a) return a }
  if (has(/\bwhen\b|what day|which year/)) { const a = first(pieceOf('when')); if (a) return a }
  if (has(/\bwho\b|with you|who was/)) { const a = first(pieceOf('who')); if (a) return a }
  if (has(/number|how many|how much|how long|percent|result|changed|after/)) { const a = first(pieceOf('number'), pieceOf('result'), storyText((s) => /\d|forty|twenty|hundred|percent|half|twice/i.test(s.text))); if (a) return a }
  if (has(/lesson|learn|takeaway|wish i knew/)) { const a = first(pieceOf('lesson')); if (a) return a }
  if (has(/almost[_ ]quit|quit|give up|gave up/)) { const a = first(storyText((s) => /quit|give up|gave up|almost|nearly|close to/i.test(s.text)), pieceOf('story')); if (a) return a }
  if (has(/first[_ ]customer|first (?:paying|sale|order)/)) { const a = first(storyText((s) => /first (?:paying )?customer|first (?:sale|order)/i.test(s.text)), pieceOf('story')); if (a) return a }
  if (has(/launch|started|start|began/)) { const a = first(storyText((s) => /launch|start|began|first version|first batch|garage/i.test(s.text)), pieceOf('story')); if (a) return a }
  if (has(/product_fact|price|cost|include|feature|what is|what does/)) { const a = first(facts); if (a) return a }
  if (has(/product|use it|using/)) { const a = first(storyText((s) => product?.name && s.text.toLowerCase().includes(String(product.name).toLowerCase())), facts); if (a) return a }
  if (has(/opinion|think|believe|wrong|myth|view/)) { const a = first(storyText((s) => s.kind === 'opinion' || s.kind === 'belief')); if (a) return a }
  if (has(/steps|how to|how do|process|framework/)) { const a = first(storyText((s) => s.kind === 'framework')); if (a) return a }
  return first(storyText((s) => s.kind === 'experience' || s.kind === 'story'), pieceOf('story'), storyText(), facts)
}

const PIECE_RE = {
  feeling: /\b(?:felt|feel|feeling|scared|terrified|proud|relieved|embarrass|nervous|angry|cried|laughed|excited|ashamed|happy|sad)\b/i,
  when: /\b(?:19|20)\d\d\b|\b(?:january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|morning|night|evening|winter|summer|spring|autumn|week|month|year|day)\b/i,
  who: /\b(?:my (?:partner|husband|wife|mum|mom|dad|father|mother|sister|brother|friend|boss|client|customer|team|son|daughter)|a (?:customer|client|woman|man|friend)|she|he|they)\b/i,
  number: /\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|hundred|thousand|half|twice|double)\b/i,
  result: /\b(?:sold|grew|doubled|saved|stopped|started|finally|ended|now|since then|after that|by the end|went quiet|worked)\b/i,
  lesson: /\b(?:learn|learned|learnt|lesson|realised|realized|that'?s why|taught me|now i|i know)\b/i,
}
/** FULL FLOW: the sentence of the quoted story that holds the asked piece; null when that story does not say it. */
export function storyPiece(q, creator, used = []) {
  const parts = String(q?.field ?? q?.key ?? '').split(':')
  const piece = parts[4] ?? ''
  const quoted = /In your story "([^"…]+)/.exec(String(q?.question ?? ''))?.[1] ?? ''
  const story = (creator?.stories ?? []).find((s) => s?.text && !s.messy && quoted.trim() && normT(s.text).startsWith(normT(quoted)))
    ?? (creator?.stories ?? []).find((s) => s?.id && s.id === parts[3])
  if (!story) return null
  const sents = String(story.text).split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean)
  const re = PIECE_RE[piece]
  const hits = (re ? sents.filter((x) => re.test(x)) : []).filter((x) => !used.includes(x))
  // The result is how it ended: the last matching sentence (else the last one); the rest, the first that says it.
  const pick = piece === 'result' ? (hits[hits.length - 1] ?? (sents.length > 1 && !used.includes(sents[sents.length - 1]) ? sents[sents.length - 1] : null)) : (hits[0] ?? null)
  return pick
}

function answerByKindStrict(q, creator, request) {
  if (!creator) return null
  // Final writer sets: the answer she would give to THIS question on THIS request, or a skip. Never a guess by kind.
  if (creator.sim_answers) return simAnswer(q, creator, request)
  const parts = String(q?.field ?? '').split(':')
  // compare-3: a question deepening one piece of a story (mn:fo:piece:<story>:<piece>).
  if (parts[2] === 'piece') return pieceAnswer(q, creator)
  const kind = String(q?.kind ?? parts[2] ?? 'story')
  const note = `${request?.note ?? ''} ${q?.question ?? ''}`
  const stories = (creator.stories ?? []).filter((s) => s?.text && !isProfileText(s.text, creator))
  const best = (xs) => [...xs].sort((a, b) => shared(b.text, note) - shared(a.text, note))[0]?.text ?? null
  const product = (creator.products ?? []).find((p) => p.key === request?.product) ?? null
  const facts = (product?.facts ?? []).map((f) => String(f?.value ?? '')).filter(Boolean)
  switch (kind) {
    case 'product_fact': return facts.length ? facts.slice(0, 2).join('. ') : (creator.answers?.product_slot ?? null)
    case 'steps': return best(stories.filter((s) => s.kind === 'framework')) ?? best(stories.filter((s) => s.kind === 'experience'))
    case 'opinion': return best(stories.filter((s) => s.kind === 'opinion' || s.kind === 'belief')) ?? best(stories)
    case 'number': return best(stories.filter((s) => /\d|forty|twenty|hundred|thousand|percent/i.test(s.text))) ?? (facts.find((f) => /\d/.test(f)) ?? null)
    default: {
      const story = best(stories.filter((s) => s.kind === 'experience' || s.kind === 'story'))
      const ans = creator.answers?.story && !isProfileText(creator.answers.story, creator) ? creator.answers.story : null
      return story ?? ans
    }
  }
}
export const isFactsOnlyStop = (r) => r?.status === 409 && r?.json?.code === 'NEEDS_STORY' && r?.json?.facts_only === true && Array.isArray(r?.json?.questions)

/** Answers for a 409: skip every question; the product pick is the request's own product, else the last option (none). */
export function skipAnswers(questions, body) {
  const out = { ...(body.readiness_answers ?? {}) }
  let selected = body.selected_product_id ?? null
  for (const q of questions ?? []) {
    if (q?.field === 'selected_product' && Array.isArray(q.options) && q.options.length) {
      const opts = q.options.map((o) => String(o.value))
      selected = (selected && opts.includes(selected)) ? selected : opts[opts.length - 1]
      continue
    }
    if (q?.field) out[q.field] = PANEL_SKIP_ANSWER
  }
  return { readiness_answers: out, ...(selected ? { selected_product_id: selected } : {}) }
}

async function signInAs(url, anon, admin, email) {
  // One-time admin magic link: no password exists anywhere.
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  if (error || !data?.properties?.hashed_token) throw new Error(`panel: link failed: ${error?.message ?? 'no token'}`)
  const client = createClient(url, anon, { auth: { persistSession: false } })
  const { data: s, error: e2 } = await client.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: 'magiclink' })
  if (e2 || !s?.session) throw new Error(`panel: sign-in failed: ${e2?.message ?? 'no session'}`)
  return client
}

/**
 * PANEL_WRITER: which writer a batch asks for (test accounts only; the edge ignores it for anyone else).
 *  - default: whatever the flags give;  - old: the old writer on every request;
 *  - alternate: EVERY request is run twice, back to back, old writer then the flags' writer, stored as
 *    two batches `<label>-a` (old) and `<label>-b`. A slow model spell then hits both writers equally.
 */
export function writerVariants(env = process.env) {
  const w = String(env.PANEL_WRITER ?? 'default')
  if (w === 'alternate') return [{ suffix: '-a', writer: 'old' }, { suffix: '-b', writer: 'default' }]
  return [{ suffix: '', writer: w === 'old' ? 'old' : 'default' }]
}
/** A gateway timeout or a dropped connection is not a writer failure: reported apart, with its time. */
export const isTimeoutStatus = (status) => status === 504 || status === 502 || status === 408 || status === 0 || status === 546

/**
 * After a gateway timeout the edge function usually still finishes and saves the script. This waits
 * for the generation saved for this creator since the request was sent (newest first), so a slow day
 * still yields a script to compare. Null when none appears in time. The timeout is reported either way.
 */
export async function collectSavedScript(admin, ownerId, sinceMs, { waitMs = 150_000, everyMs = 10_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const since = new Date(sinceMs).toISOString()
  for (let waited = 0; waited <= waitMs; waited += everyMs) {
    const { data } = await admin.from('generations').select('id, blueprint, created_at').eq('user_id', ownerId).gte('created_at', since).order('created_at', { ascending: false }).limit(1)
    const g = (data ?? [])[0]
    if (g?.id && Array.isArray(g.blueprint?.script) && g.blueprint.script.length) return g
    if (waited + everyMs > waitMs) break
    await sleep(everyMs)
  }
  return null
}

export async function runPanel({ url, anon, service, batch: batch0, limit = Infinity, paceMs = 15000, filter = panelFilterFromEnv() }) {
  const variants = writerVariants()
  let batch = `${batch0}${variants[0].suffix}`
  const viewerArmsOn = panelViewerArmsOn() || filter.viewerArms === true
  const admin = createClient(url, service, { auth: { persistSession: false } })
  const fileId = Number(process.env.PANEL_FILE_ID || 0)
  if (!fileId) throw new Error('panel: PANEL_FILE_ID (the private test_run_files row from seedFictionalPanel.mjs) is required')
  const { data: row, error } = await admin.from('test_run_files').select('kind, content').eq('id', fileId).single()
  if (error || !row || row.kind !== 'other') throw new Error(`panel: test_run_files row ${fileId} not found or not kind=other`)
  const accounts = JSON.parse(row.content)
  const fixture = loadPanelFixture()
  const budget = Number(process.env.PANEL_BUDGET_USD || 2.5)
  const qArms = qualityArms(accounts)
  const list = withRepeats(expandQualityArms(panelScenarios(fixture, accounts, limit, filter), qArms), fixture, accounts, filter.repeat ?? [])
  if (qArms.length) console.log(`panel ${batch}: quality arms ${qArms.join(' | ')}${qArms.length > 1 ? ` on the SAME ${list.length / qArms.length} requests (arm k stored at n + ${QUALITY_ARM_STRIDE}k)` : ''}`)
  if (qArms.length && refillArm(accounts)) console.log(`::warning title=panel-arms::refill_arm is also set; an explicit refill_arm wins over the profile's refill on the edge`)
  if (filter.modes.length || filter.range) console.log(`panel ${batch}: subset modes=${filter.modes.join(',') || 'all'} range=${filter.range || 'all'} -> ${list.length} requests, est $${panelEstimate(list.length).toFixed(2)} at $${PANEL_EST_USD_PER_REQUEST}/request`)
  const mode = panelAnswerMode()
  const answersBy = new Map(fixture.creators.map((c) => [c.key, c.answers ?? {}]))
  const recordsBy = new Map()
  const outcomesBy = new Map()
  const doneBy = new Map()
  for (const v of variants) {
    const b = `${batch0}${v.suffix}`
    const { data: doneRows } = await admin.from('script_batch_results').select('n').eq('batch', b).eq('status', 200)
    doneBy.set(b, new Set((doneRows ?? []).map((x) => x.n)))
    recordsBy.set(b, [])
  }
  let records = recordsBy.get(batch)
  let done = doneBy.get(batch)
  const timeouts = []
  let stop = false
  if (variants.length > 1) console.log(`panel ${batch0}: writers alternate per request (${variants.map((v) => `${batch0}${v.suffix}=${v.writer}`).join(', ')}), one request at a time`)
  if (refillArm(accounts)) console.log(`panel ${batch}: refill arm ${refillArm(accounts)}${refillArm(accounts) === 'alternate' ? ' (odd n baseline_p10, even n refill_v2)' : ' on every request'}`)
  if (panelArmsOn(accounts)) console.log(`panel ${batch}: arms plan_b=${list.filter((x) => panelArm(accounts, x.n) === 'plan_b').length} writer=${list.filter((x) => panelArm(accounts, x.n) === 'writer').length}`)
  console.log(`panel ${batch}: ${list.length} scenarios, ${done.size} already done, budget $${budget}`)
  // ⚖️ REALISTIC MODE (plan v6.8 §34): COST_MODE=full turns the secondary stack on for these
  // TEST accounts. The per-panel Apify + AI budget is printed first; over the cap, nothing runs.
  const startedAt = new Date().toISOString()
  const real = realisticPlan({ fixture, list })
  if (real.decision.mode === 'full') {
    console.log(`::notice title=panel-realistic-budget::${JSON.stringify(planSummary(real))}`)
    if (!real.gate.ok) throw new Error(`panel: realistic budget refused (${real.gate.reason}): est $${real.budget.total_usd} vs PANEL_BUDGET_USD`)
  }
  const clients = new Map()
  const spent = async () => {
    const { data: rs } = await admin.from('script_batch_results').select('generation_id').eq('batch', batch).gte('n', 0).not('generation_id', 'is', null)
    const ids = (rs ?? []).map((r) => r.generation_id)
    if (!ids.length) return { usd: 0, scripts: 0 }
    const { data: cost } = await admin.from('ai_cost_by_stage_script').select('est_usd').in('generation_id', ids)
    return { usd: (cost ?? []).reduce((a, r) => a + Number(r.est_usd ?? 0), 0), scripts: ids.length }
  }
  for (const sc of list) {
   if (stop) break
   for (const variant of variants) {
    batch = `${batch0}${variant.suffix}`
    records = recordsBy.get(batch)
    done = doneBy.get(batch)
    if (done.has(sc.n)) continue
    const before = await spent()
    if (before.usd >= budget) { console.log(`::warning title=panel-budget::${batch} stopped at $${before.usd.toFixed(3)} after ${before.scripts} scripts (budget $${budget})`); stop = true; break }
    if (!clients.has(sc.creator)) clients.set(sc.creator, await signInAs(url, anon, admin, sc.email))
    const client = clients.get(sc.creator)
    const token = async () => (await client.auth.getSession()).data?.session?.access_token
    await new Promise((r) => setTimeout(r, paceMs))
    // The model lengthen pass is OFF on panel measure runs unless BATCH_LENGTHEN=on
    // (cost). The deterministic word-budget repair runs either way.
    // Reference mode: the made-up reference is stored as this creator's transcripts row
    // (subject 'reference'); the edge reads it by transcript_id and never fetches the url.
    const refBody = sc.reference ? { transcript_id: await storeFictionalReference(admin, sc.owner_id, sc.reference) } : {}
    // compare-3: the skip path ("Skip and write now") on every 5th request.
    const fullFlow = panelFullFlowOn(filter) && mode === 'fixture'
    const skipPath = !fullFlow && panelSkipPath(sc.request_n ?? sc.n, filter)
    let body = { ...sc.body, ...(variant.writer === 'old' ? { writer: 'old' } : {}), ...(skipPath ? { skip_questions: true } : {}), ...refBody, ...(process.env.BATCH_LENGTHEN === 'on' ? {} : { lengthen: false }), ...armBody(accounts, sc.request_n ?? sc.n), ...realisticBody(real, sc), ...(sc.quality_profile ? { quality_profile: sc.quality_profile } : {}), idempotency_key: `${batch}-${sc.n}` }
    let lastPostAt = Date.now()
    const post = async () => {
      const t0 = Date.now()
      lastPostAt = t0
      const res = await fetch(`${url}/functions/v1/generate-blueprint`, {
        method: 'POST', headers: { authorization: `Bearer ${await token()}`, apikey: anon, 'content-type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(240_000),
      })
      const text = await res.text()
      let json = null
      try { json = JSON.parse(text) } catch { /* not JSON */ }
      return { status: res.status, ok: res.ok, json, text, ms: Date.now() - t0 }
    }
    // Plan v7.1 WP12: the angle loop runs the question engine before the build.
    let angleAsked = 0
    let angleAnswered = 0
    if (panelAngleLoopOn()) {
      try {
        const mode = async (payload) => {
          const res = await fetch(`${url}/functions/v1/generate-blueprint`, {
            method: 'POST', headers: { authorization: `Bearer ${await token()}`, apikey: anon, 'content-type': 'application/json' },
            body: JSON.stringify(payload), signal: AbortSignal.timeout(60_000),
          })
          return res.ok ? await res.json().catch(() => null) : null
        }
        const base = { goal: body.goal, door: body.door, idea: String(body.reference_note ?? '').slice(0, 400), product_id: body.selected_product_id }
        const plan = await mode({ mode: 'angle_plan', ...base })
        const pick = (plan?.cards ?? []).find((c) => c.twins_pick) ?? plan?.cards?.[0]
        if (pick) {
          const withQs = await mode({ mode: 'angle_plan', ...base, angle: pick.angle })
          const { mn_answers, sends } = angleLoopAnswers(withQs?.questions ?? [], answersBy.get(sc.creator))
          for (const x of sends) await mode({ mode: 'angle_answer', product_id: body.selected_product_id, ...x })
          angleAsked = sends.length
          angleAnswered = Object.keys(mn_answers).length
          body = { ...body, mn_answers }
        }
      } catch { /* the loop never stops a panel request */ }
    }
    const asked = []
    const fields = []
    const qaPairs = []
    let rounds = 0
    const fxCreator0 = fixture.creators.find((c) => c.key === sc.creator) ?? null
    const fxRequest0 = fixture.requests[sc.request_n ?? sc.n] ?? null
    // FULL FLOW: Questions (answered from her material) → Directions (the card she would tap) → Write. Both steps are free.
    let flowRec = null
    if (fullFlow) {
      flowRec = { questions_step: null, directions: 0, picked: null }
      try {
        const base = body
        body = { ...base, flow_step: 'questions' }
        const q = await post()
        const qs = q.status === 200 && Array.isArray(q.json?.questions) ? q.json.questions : []
        flowRec.questions_step = q.status === 200 ? qs.length : `status_${q.status}`
        let answered = base
        if (qs.length) {
          asked.push(...qs.map((x) => x.question))
          fields.push(...qs.map((x) => x?.field).filter((f) => f && f !== 'selected_product'))
          answered = { ...base, ...panel14Answers(qs, base, fxRequest0?.id, null, fxCreator0, fxRequest0) }
          if (Number.isFinite(Number(q.json?.asked_so_far))) answered = { ...answered, fo_asked: Number(q.json.asked_so_far) }
          for (const x of qs) if (x?.field && x.field !== 'selected_product') qaPairs.push({ question: x.question, field: x.field, answer: answered.readiness_answers?.[x.field] ?? null, step: 'questions' })
        }
        body = { ...answered, flow_step: 'directions' }
        const dres = await post()
        const dirs = dres.status === 200 && Array.isArray(dres.json?.directions) ? dres.json.directions : []
        flowRec.directions = dirs.length
        flowRec.picked = pickDirection(dirs)
        body = { ...answered, ...(flowRec.picked ? { direction: flowRec.picked } : {}) }
        delete body.flow_step
      } catch (e) {
        body = { ...body }
        delete body.flow_step
        flowRec.error = String(e?.message ?? e).slice(0, 120)
      }
    }
    let r
    try { r = await post() } catch (e) { r = { status: 0, ok: false, json: null, text: `network: ${String(e?.message ?? e).slice(0, 120)}`, ms: 0 } }
    // One loop for both stops, in whatever order the edge returns them (Panel 14:
    // a facts-only answer can be followed by a readiness question, and the reverse).
    // Readiness: answered as before (fixture or skip) and sent again. Facts-only
    // (Panel 14): questions recorded; in fixture mode (pass 2) answered from
    // panel14-answers.json and sent again; in skip mode (pass 1) the stop stands.
    // At most 5 rounds in all.
    for (let round = 0; round < 5; round++) {
      const readiness = r.status === 409 && r.json?.code === 'READINESS_INCOMPLETE' && Array.isArray(r.json.questions)
      const factsOnly = isFactsOnlyStop(r) && r.json.questions.length > 0
      if (!readiness && !factsOnly) break
      asked.push(...r.json.questions.map((q) => q.question))
      fields.push(...r.json.questions.map((q) => q?.field).filter((f) => f && f !== 'selected_product'))
      if (factsOnly && mode !== 'fixture') break
      // Up to 3 questions per request over all rounds: the count the edge returned is sent back with the answers.
      if (factsOnly && Number.isFinite(Number(r.json.asked_so_far))) body = { ...body, fo_asked: Number(r.json.asked_so_far) }
      rounds++
      const fxCreator = fxCreator0
      const fxRequest = fxRequest0
      body = { ...body, ...(factsOnly ? panel14Answers(r.json.questions, body, fxRequest?.id, null, fxCreator, fxRequest)
        : mode === 'fixture' ? fixtureAnswers(r.json.questions, body, answersBy.get(sc.creator), fxCreator, fxRequest) : skipAnswers(r.json.questions, body)) }
      for (const q of r.json.questions) if (q?.field && q.field !== 'selected_product') qaPairs.push({ question: q.question, field: q.field, answer: body.readiness_answers?.[q.field] ?? null })
      await new Promise((res) => setTimeout(res, 6000))
      try { r = await post() } catch (e) { r = { status: 0, ok: false, json: null, text: `network: ${String(e?.message ?? e).slice(0, 120)}`, ms: 0 } }
    }
    // A timeout is recorded with its time, apart from writer failures. The script the function saved
    // after the gateway gave up is collected, so the blind pack can still compare it.
    const timedOut = isTimeoutStatus(r.status) ? r.status : null
    let collected = false
    if (timedOut !== null) {
      const g = await collectSavedScript(admin, sc.owner_id, lastPostAt - 2000, { waitMs: 1000 * Number(process.env.PANEL_COLLECT_WAIT_S ?? 150) })
      collected = !!g
      timeouts.push({ batch, n: sc.n, creator: sc.creator, status: timedOut, at: new Date(lastPostAt).toISOString(), script_collected: collected })
      console.log(JSON.stringify({ event: 'panel_timeout', batch, n: sc.n, status: timedOut, script_collected: collected }))
      if (g) r = { status: 200, ok: true, json: { id: g.id, blueprint: g.blueprint }, text: '', ms: r.ms }
    }
    // Async polish (trial): read the script only after the worker has polished and checked it.
    let bp = r.json?.blueprint ?? null
    // Panel 13 (advisor): with the viewer arms on, the OFF arm is captured only
    // once the honesty check is FINAL; a request that never settles is reported
    // as a failure, not scored.
    let checkTimedOut = false
    if (r.json?.id && viewerArmsOn && checkUnsettled(bp)) {
      const w = await awaitChecked(blueprintLoader(admin), r.json.id, { initial: bp, pending: checkUnsettled, timeoutMs: 1000 * Number(process.env.PANEL_CHECK_WAIT_S ?? 900) })
      bp = w.blueprint
      checkTimedOut = w.timed_out
      if (r.json) r.json.blueprint = bp
      console.log(JSON.stringify({ event: 'await_check_final', waited_ms: w.waited_ms, polls: w.polls, timed_out: w.timed_out, check_status: bp?.check_status ?? null }))
    } else if (r.json?.id && backgroundPending(bp)) {
      const w = await awaitChecked(blueprintLoader(admin), r.json.id, { initial: bp, timeoutMs: 1000 * Number(process.env.POLISH_WAIT_S ?? 240) })
      bp = w.blueprint
      if (r.json) r.json.blueprint = bp
      console.log(JSON.stringify({ event: 'await_checked', waited_ms: w.waited_ms, polls: w.polls, timed_out: w.timed_out }))
    }
    // ⚖️ TEST VIEWERS ON (owner 10 Dec, one flow): a live-38 script is read only
    // after the viewers have run on it (worker nicheBrain/crowd.ts), exactly as a
    // creator gets it. The viewer arms (panel-viewer-arms) still record both.
    if (r.json?.id && !viewerArmsOn && !checkUnsettled(bp)) {
      const v = await awaitViewers(async (id) => (await admin.from('audience_tests').select('status').eq('generation_id', id).maybeSingle()).data?.status ?? null,
        r.json.id, { timeoutMs: 1000 * Number(process.env.PANEL_VIEWER_WAIT_S ?? 600) })
      const after = await blueprintLoader(admin)(r.json.id).catch(() => null)
      if (after) { bp = after; if (r.json) r.json.blueprint = bp }
      console.log(JSON.stringify({ event: 'panel_viewers', n: sc.n, viewers: v.status, waited_ms: v.waited_ms, crowd: bp?.crowd?.why ?? null, votes: bp?.crowd?.votes ?? null }))
    }
    const lines = Array.isArray(bp?.script) ? bp.script.map((b) => String(b?.line ?? '')).filter(Boolean) : []
    const qrec = questionRecord({ mode, fields, answers: body.readiness_answers, lines, bp })
    // Plan v7.1 WP12: the angle loop's counts, and whether her answers reached the script.
    if (panelAngleLoopOn()) Object.assign(qrec, { angle_asked: angleAsked, angle_answered: angleAnswered, angle_use: panelQuestionUse(body.mn_answers ?? {}, lines) })
    records.push(qrec)
    const fout = { ...finalOutcome(r, bp, lines), questions_asked: fields.length, rounds }
    ;(outcomesBy.get(batch) ?? outcomesBy.set(batch, []).get(batch)).push(fout)
    console.log(JSON.stringify({ event: 'panel_final_outcome', batch, n: sc.n, ...fout }))
    // The viewers run on every live-38 script (they used to be skipped here).
    const viewerArms = viewerArmsOn
    const row = (arm, armBp, armLines, extra = {}) => ({
      batch, n: sc.n,
      scenario: { group: 'panel', ...(arm ? { viewer_arm: arm, ...extra } : {}), mode: sc.mode, label: sc.label, creator: sc.creator, kind: sc.kind, product: sc.product, fictional: true, ...(timedOut !== null ? { timed_out: timedOut, collected_after_timeout: collected } : {}), final: fout, answers_simulated: asked.length > 0, ...(qaPairs.length ? { qa: qaRecord(qaPairs, lines) } : {}), ...(flowRec ? { full_flow: flowRec } : {}), answer_style: asked.length ? mode : null, questions: qrec, ...(asked.length ? { asked_questions: asked.slice(0, 9) } : {}), template: templateOf(bp), ...(body.skip_questions ? { skipped_questions: true } : {}), ...(bp?.facts_only_question ? { optional_question: String(bp.facts_only_question.question ?? '') } : {}), ...(r.json?.next_steps ? { next_steps: r.json.next_steps.length } : {}), panel_arm: bp?.panel_arm ?? (armBody(accounts, sc.request_n ?? sc.n).panel_arm ?? null), refill_arm: bp?.refill_arm ?? (armBody(accounts, sc.request_n ?? sc.n).refill_arm ?? null), quality_profile: sc.quality_profile ?? bp?.quality_profile?.profile ?? null, request_n: sc.request_n ?? sc.n, word_budget: bp?.word_budget ?? null, body },
      status: r.status, code: r.json?.code ?? null, reason: r.ok ? null : String(r.json?.error ?? r.text).slice(0, 400),
      generation_id: r.json?.id ?? null, duration_ms: r.ms,
      findings: [
        ...(bp ? [{ k: `template_${templateOf(bp)}`, d: bp?.word_budget ? `${bp.word_budget.action} ${bp.word_budget.words_before}->${bp.word_budget.words_after}/${bp.word_budget.budget}` : '' }] : []),
        ...(asked.length ? [{ k: 'asked_first', d: asked.join(' | ').slice(0, 300) }] : []),
        ...(armBp?.invention_gate ? [{ k: `gate_${armBp.invention_gate.outcome}`, d: JSON.stringify(armBp.invention_gate.before ?? {}) }] : armBp ? [{ k: 'gate_missing', d: '' }] : []),
        // Panel 13: per-arm counts the report reads (counts only).
        ...(arm ? [{ k: 'arm_metrics', d: JSON.stringify(armMetrics(armBp)) }] : []),
      ],
      script_text: armLines.length ? armLines.map((l, i) => `${i + 1}. ${l}`).join('\n') : null,
      hooks: Array.isArray(armBp?.hook_options) ? armBp.hook_options : null,
      judge: null,
    })
    if (viewerArms && r.status === 409 && r.json?.code === 'NEEDS_STORY') {
      // Asked her instead of writing (7 Nov): recorded once per arm as
      // needs_answers with no script, never scored and never a failure.
      for (const arm of ['off', 'on']) await admin.from('script_batch_results').insert({ ...row(arm, null, [], { asked_instead: true, check_status: 'needs_answers', question: String(r.json.questions?.[0]?.question ?? '').slice(0, 300) }), status: 200 })
      console.log(JSON.stringify({ event: 'panel_viewer_arms', n: sc.n, asked_instead: true }))
    } else if (!viewerArms || !r.json?.id) {
      await admin.from('script_batch_results').insert(row(null, bp, lines))
    } else if (checkTimedOut) {
      // Never scored: the check did not finish, so neither arm is final.
      await admin.from('script_batch_results').insert(row('off', bp, [], { failure: 'check_not_final', check_status: bp?.check_status ?? null }))
      console.log(JSON.stringify({ event: 'panel_viewer_arms', n: sc.n, failure: 'check_not_final' }))
    } else {
      await admin.from('script_batch_results').insert(row('off', bp, lines))
      const v = await awaitViewers(async (id) => (await admin.from('audience_tests').select('status').eq('generation_id', id).maybeSingle()).data?.status ?? null,
        r.json.id, { timeoutMs: 1000 * Number(process.env.PANEL_VIEWER_WAIT_S ?? 600) })
      const after = v.status === 'done' ? await blueprintLoader(admin)(r.json.id).catch(() => null) : null
      const onBp = after ?? bp
      const onLines = Array.isArray(onBp?.script) ? onBp.script.map((b) => String(b?.line ?? '')).filter(Boolean) : []
      await admin.from('script_batch_results').insert(row('on', onBp, onLines, { viewers: v.status, viewers_changed: onLines.join('\n') !== lines.join('\n') }))
      console.log(JSON.stringify({ event: 'panel_viewer_arms', n: sc.n, viewers: v.status, waited_ms: v.waited_ms, changed: onLines.join('\n') !== lines.join('\n') }))
    }
    console.log(`${variants.length > 1 ? `[${batch}] ` : ''}#${sc.n} panel/${sc.mode}/${sc.label}/${sc.body.goal} → ${r.status} gate=${bp?.invention_gate?.outcome ?? '-'} I=${bp?.invention_gate?.before?.I ?? '-'} asked=${qrec.questions_asked} used=${qrec.question_use.used}/${qrec.question_use.answered}`)
   }
  }
  for (const v of variants) {
    batch = `${batch0}${v.suffix}`
    console.log(`::notice title=panel-questions${v.suffix}::${JSON.stringify(questionSummary(recordsBy.get(batch)))}`)
    // Never a dead end: scripts, questions waiting and requests with no result (the gate is 0), short scripts, fallbacks, strong hooks.
    console.log(`::notice title=panel-final-outcomes${v.suffix}::${JSON.stringify(finalOutcomeSummary(outcomesBy.get(batch) ?? []))}`)
    const end = await spent()
    console.log(`::notice title=panel-cost${v.suffix}::est $${end.usd.toFixed(3)} for ${end.scripts} scripts, $${(end.usd / Math.max(1, end.scripts)).toFixed(4)}/script (UNCONFIRMED prices)`)
  }
  // Timeouts and gateway errors, apart from writer failures, each with its time.
  console.log(`::notice title=panel-timeouts::${JSON.stringify({ count: timeouts.length, scripts_collected: timeouts.filter((t) => t.script_collected).length, by_batch: Object.fromEntries(variants.map((v) => [`${batch0}${v.suffix}`, timeouts.filter((t) => t.batch === `${batch0}${v.suffix}`).length])), items: timeouts })}`)
  if (real.decision.mode === 'full') {
    const { data: rs } = await admin.from('script_batch_results').select('generation_id').eq('batch', batch).gte('n', 0).not('generation_id', 'is', null)
    console.log(`::notice title=panel-realistic-cost::${JSON.stringify({ by_caller_model: await realisticCostReport(admin, (rs ?? []).map((r) => r.generation_id), startedAt), extras_use: real.ledger.report() })}`)
  }
}
