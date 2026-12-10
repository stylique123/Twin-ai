// THE BLIND PACK FOR A SINGLE-ARM PANEL (owner, 11 Nov). Runs inside GitHub
// Actions (panel-export.yml), where the service key already lives, so nobody
// handles the key by hand. Fictional panel rows only (scenario.group 'panel').
//
// Writes into --out (refused inside the repository):
//   blind.md     every scored script under a random id, shuffled, with its creator
//                slug (to check facts against her material); no label, n or generation id
//   report.json  counts only: scripts, asked instead of writing, failures, the
//                gate's invented lines (after repair), the rule-based craft
//                PRE-SCORE (not the advisor's craft), check states, the panel
//                final pass cuts. "headline" puts asked next to craft and invented,
//                because the ask rule removes thin requests from the scored set.
//   key.json     id → { n, label, creator, generation_id }. THE ANSWER KEY: the
//                workflow never uploads it; it dies with the runner.
//   trace.json   ONLY with --trace (read-only, panel 13c trace): per script, the
//                shipped lines and for each whether it was in the writer's first
//                draft (writer_raw) or added later, the stage word counts
//                (beat_trace), what the writer was handed (writer_supply) versus
//                what her account stores (counts by source and kind), the word
//                budget record (what the lengthen step added, by item id), the
//                floor refill, the final pass, the gate counts and her request.
//                Counts and line text only; no keys.
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/ops/panelBlindPack.mjs <batch> --out=/private/dir [--trace]
import { loadPanelFixture } from './panelFixture.mjs'
import { productShotCheck, productShotCounts } from './productShotScore.mjs'
import { sliceOfBody } from '../quality/sliceReport.mjs'
import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync, realpathSync, existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Why a row is not a scored script, or null. */
export function outcomeOf(row) {
  if (row.code === 'NEEDS_STORY' || row.scenario?.asked_instead) return 'asked'
  if (row.status !== 200) return `http_${row.status ?? 0}`
  if (row.scenario?.failure) return String(row.scenario.failure)
  if (!row.script_text) return 'no_script'
  return null
}

const linesOf = (text) => String(text ?? '').split('\n').map((l) => l.replace(/^\d+\.\s*/, '').trim()).filter(Boolean)
const round = (x) => Math.round(x * 100) / 100

/**
 * Pure: rows (script_batch_results) + blueprints by generation id → { blind, key, report }.
 * `craft(lines)` returns the 1–7 pre-score or null; `rand(n)` returns n random bytes.
 */
/**
 * Panel 14: where a question came from. The facts-only gap check asks from a
 * fixed set of templates (factsOnly.needsFor): `For "<request>": …` or `What is
 * the one fact about <product> this video should say…`. Anything else came
 * from the older readiness check (a known defect while FACTS_ONLY_WRITER is on).
 */
export function questionSource(text) {
  const t = String(text ?? '').trim()
  return /^For ".*?":/.test(t) || /^What is the one fact about .+ this video should say/.test(t) ? 'facts_only' : 'readiness'
}
export function questionCounts(rows) {
  const out = { facts_only: 0, readiness: 0, requests_with_readiness: 0 }
  for (const r of rows) {
    const qs = Array.isArray(r?.scenario?.asked_questions) ? r.scenario.asked_questions : []
    let readiness = 0
    for (const q of qs) { const s = questionSource(q); out[s]++; if (s === 'readiness') readiness++ }
    if (readiness) out.requests_with_readiness++
  }
  return out
}

/** The scenes as she would film them, and the code check, for the blind scorer. */
function shotLines(r) {
  const beats = (Array.isArray(r._bp?.script) ? r._bp.script : []).filter((b) => typeof b?.line === 'string' && b.line.trim())
  if (!beats.length || !r._shots) return []
  const c = r._shots
  return ['', 'Scenes:', ...beats.map((b, k) => `${k + 1}. [${String(b.camera ?? '?').toUpperCase()}] ${String(b.action_posing ?? '').trim() || '(no direction)'}`),
    `Product shown and filmable (code check): ${c.ok ? 'yes' : 'no'}${c.why.length ? ` (${c.why.join('; ')})` : ''}`]
}

export function buildBlindPack(rows, blueprints = {}, craft = () => null, rand = (n) => randomBytes(n)) {
  const panel = rows.filter((r) => r.scenario?.group === 'panel')
  const report = { rows: panel.length, scripts: 0, asked: 0, true_stops: 0, optional_questions: panel.filter((r) => r.scenario?.optional_question).length, failures: [], invented_lines: 0, scripts_with_invented: 0, invented_unknown: 0, craft_prescore_mean: null, craft_prescored: 0, check_status: {}, final_pass: {}, headline: null }
  const scored = []
  const crafts = []
  for (const r of panel) {
    const why = outcomeOf(r)
    // compare-3: "asked" is a true stop (no script); optional questions ride on scripts.
    if (why === 'asked') { report.asked++; report.true_stops++; continue }
    if (why) { report.failures.push({ reason: why }); continue }
    report.scripts++
    const bp = blueprints[r.generation_id] ?? {}
    const g = bp.invention_gate
    const inv = g?.after?.I ?? g?.before?.I
    if (typeof inv === 'number') { report.invented_lines += inv; if (inv > 0) report.scripts_with_invented++ } else report.invented_unknown++
    const cs = bp.check_status ?? 'none'
    report.check_status[cs] = (report.check_status[cs] ?? 0) + 1
    for (const [k, v] of Object.entries(bp.panel_final_pass ?? {})) if (typeof v === 'number') report.final_pass[k] = (report.final_pass[k] ?? 0) + v
    const c = craft(linesOf(r.script_text))
    if (Number.isFinite(c)) crafts.push(c)
    // Owner 10 Dec: "product shown and filmable", counted in code.
    r._shots = productShotCheck(bp, !!r.scenario?.body?.selected_product_id)
    r._bp = bp
    scored.push(r)
  }
  report.product_shots = productShotCounts(scored.map((r) => r._shots))
  report.craft_prescored = crafts.length
  // Panel 14: questions asked, by source (readiness = known defect, counted apart).
  report.questions = questionCounts(panel)
  report.craft_prescore_mean = crafts.length ? round(crafts.reduce((a, b) => a + b, 0) / crafts.length) : null
  const requests = report.scripts + report.asked + report.failures.length
  report.headline = {
    requests,
    asked: report.asked,
    scripts: report.scripts,
    invented: `${report.scripts_with_invented} of ${report.scripts} scripts (${report.invented_lines} lines, gate after repair)`,
    craft_prescore: report.craft_prescore_mean,
    note: 'asked requests are not scripts: craft and invented are over the scripts written, not over all requests',
  }
  const ids = new Set()
  const withId = scored.map((r) => {
    let id
    do id = `S-${rand(3).toString('hex').toUpperCase()}`; while (ids.has(id))
    ids.add(id)
    return { id, sort: rand(4).readUInt32BE(0), r }
  }).sort((x, y) => x.sort - y.sort)
  // The target length goes into the header: the grader's FLOW AND LENGTH part needs it (it read "?" before).
  const blind = withId.map(({ id, r }) => [`## ${id}`, `**Creator:** ${r.scenario?.creator ?? ''} · **Goal:** ${r.scenario?.body?.goal ?? ''} · **Length:** ${r.scenario?.body?.target_seconds ?? '?'}${/^\d+$/.test(String(r.scenario?.body?.target_seconds ?? '')) ? 's' : ''} · **Request:** ${r.scenario?.body?.reference_note ?? r.scenario?.body?.note ?? ''}`, r.script_text, '', `Hooks: ${(r.hooks ?? []).join(' · ')}`, ...shotLines(r), ''].join('\n')).join('\n')
  // SCORE EVERY SLICE (owner, 10 Dec): what each script was asked to be (goal, length, start, product),
  // in the key only, so sliceReport.mjs can join it to the blind grades on the runner.
  const key = Object.fromEntries(withId.map(({ id, r }) => [id, { n: r.n, label: r.scenario?.label ?? null, creator: r.scenario?.creator ?? null, generation_id: r.generation_id ?? null, slice: sliceOfBody(r.scenario?.body ?? {}, r.scenario?.creator ?? null), ...(r.batch ? { batch: r.batch } : {}) }]))
  // Requests that never became a script, by slice (counts and choices only; no text).
  // No creator here: the report never names who (the key does).
  report.unwritten_slices = panel.filter((r) => outcomeOf(r)).map((r) => ({ slice: sliceOfBody(r.scenario?.body ?? {}, null), outcome: outcomeOf(r) }))
  // FULL FLOW (owner, 10 Dec): the questions each script asked and her answers, under the same blind id,
  // in a separate file so the blind scorer never reads them.
  const qaOf = (r) => (Array.isArray(r.scenario?.qa) ? r.scenario.qa : [])
  const qaRows = panel.map((r) => qaOf(r))
  report.qa = {
    rows_with_questions: qaRows.filter((q) => q.length).length,
    rows_1_to_3: qaRows.filter((q) => q.length >= 1 && q.length <= 3).length,
    questions: qaRows.reduce((n, q) => n + q.length, 0),
    answered: qaRows.reduce((n, q) => n + q.filter((x) => !x.skipped).length, 0),
    skipped: qaRows.reduce((n, q) => n + q.filter((x) => x.skipped).length, 0),
    used_in_script: qaRows.reduce((n, q) => n + q.filter((x) => x.used_in_script).length, 0),
  }
  const idOf = new Map(withId.map(({ id, r }) => [r, id]))
  const qaMd = panel.filter((r) => qaOf(r).length).map((r) => [
    `## ${idOf.get(r) ?? `(not written) ${r.scenario?.creator ?? ''} · ${outcomeOf(r)}`}`,
    `**Goal:** ${r.scenario?.body?.goal ?? ''} · **Request:** ${r.scenario?.body?.reference_note ?? r.scenario?.body?.note ?? ''}`,
    ...qaOf(r).map((x, k) => `${k + 1}. Q: ${x.question}\n   A: ${x.skipped ? '(skipped)' : x.answer}\n   In the script: ${x.used_in_script ? 'yes' : 'no'}`),
    '',
  ].join('\n')).join('\n')
  return { blind: `# Panel — blind scripts (${withId.length})\n\n${blind}`, key, report, qa: `# Panel — questions and answers (${report.qa.questions})\n\n${qaMd}` }
}

const normLine = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9$ ]+/g, ' ').replace(/\s+/g, ' ').trim()
const wordsOf = (t) => new Set(normLine(t).split(' ').filter((w) => w.length >= 4))
/** Where a shipped line came from: 'first_draft' (in writer_raw), 'edited' (mostly in one draft line), 'added_later', or 'no_draft' (writer_raw not recorded). */
export function lineOrigin(line, draftLines) {
  if (!Array.isArray(draftLines)) return 'no_draft'
  const n = normLine(line)
  if (draftLines.some((d) => normLine(d) === n || normLine(d).includes(n))) return 'first_draft'
  const w = wordsOf(line)
  if (!w.size) return 'first_draft'
  const best = Math.max(0, ...draftLines.map((d) => { const dw = wordsOf(d); let hit = 0; for (const x of w) if (dw.has(x)) hit++; return hit / w.size }))
  return best >= 0.6 ? 'edited' : 'added_later'
}

/** A creator's fixture material as plain text items (stories, answers, product facts, offers, brand). */
export function fixtureItems(creator) {
  if (!creator) return []
  return [
    ...(creator.stories ?? []).map((x) => String(x.text ?? '')),
    ...Object.values(creator.answers ?? {}).map(String),
    ...(creator.products ?? []).flatMap((p) => [String(p.name ?? ''), String(p.offer ?? ''), ...(p.facts ?? []).map((f) => String(f.value ?? ''))]),
    String(creator.brand?.description ?? ''),
  ].filter((t) => t.trim())
}
/**
 * Line-level support: the share (0-1) of a line's words (4+ letters, numbers
 * kept) found in the single best-matching fixture item. A plain text-overlap
 * score, shown next to the human labels to see how far an automatic check
 * agrees with them. Not a judgement.
 */
export function supportScore(line, items) {
  const w = [...wordsOf(line)]
  if (!w.length || !items.length) return null
  let best = 0
  for (const it of items) { const iw = wordsOf(it); let hit = 0; for (const x of w) if (iw.has(x)) hit++; best = Math.max(best, hit / w.length) }
  return Math.round(best * 100) / 100
}

/**
 * Pure (panel 13c trace): rows + blueprints by generation id + stored counts by
 * owner → one record per row. `owners` maps generation id → owner id.
 */
const SKIP_ANSWER = /^nothing specific/i
/**
 * compare-2 (owner, 22 Nov): for every answer a request gave (readiness and
 * facts-only), whether the final script used it: the share of the answer's
 * content words (4+ letters) found in the shipped lines. used = share ≥ 0.3.
 */
export function answersUsed(body, lines) {
  const script = new Set(String((lines ?? []).join(' ')).toLowerCase().match(/[a-z0-9']{4,}/g) ?? [])
  const all = { ...(body?.readiness_answers ?? {}), ...(body?.mn_answers ?? {}) }
  return Object.entries(all).filter(([k, v]) => typeof v === 'string' && v.trim() && k !== 'selected_product').map(([key, v]) => {
    const words = [...new Set(String(v).toLowerCase().match(/[a-z0-9']{4,}/g) ?? [])]
    const skipped = SKIP_ANSWER.test(String(v).trim())
    const share = words.length ? Math.round((words.filter((w) => script.has(w)).length / words.length) * 100) / 100 : 0
    return { key, skipped, share, used: !skipped && share >= 0.3 }
  })
}
/** compare-2: the craft score by dimension (hook, flow, voice, ending), from the craft judge's criteria. */
export function craftDimensions(score) {
  const c = score?.criteria
  if (!c) return null
  const r = (x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : null)
  return { craft: score.craft ?? null, hook: r(c.hook), flow: r(typeof c.length_flow === 'number' && typeof c.middle === 'number' ? (c.length_flow + c.middle) / 2 : c.length_flow), voice: r(c.voice), ending: r(c.cta) }
}
/** compare-2: totals over a trace — mean craft by dimension, and answers given vs used. */
export function traceSummary(trace, fixture = {}) {
  const dims = ['craft', 'hook', 'flow', 'voice', 'ending']
  const scored = trace.filter((t) => t.craft)
  const mean = (k) => { const xs = scored.map((t) => t.craft[k]).filter((x) => typeof x === 'number'); return xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null }
  const answers = trace.flatMap((t) => t.answers_used ?? [])
  // compare-3 1b: questions shown / answered / skipped, repeats per creator,
  // later scripts using an earlier saved answer, and knowledge-base growth.
  const byCreator = new Map()
  for (const t of trace) byCreator.set(t.creator, [...(byCreator.get(t.creator) ?? []), t])
  let repeated = 0, laterUsing = 0, laterWith = 0
  const kbGrowth = {}
  for (const [creator, rows] of byCreator) {
    const seen = new Set()
    for (const t of rows) for (const q of t.questions ?? []) { const k = String(q.text ?? '').toLowerCase(); if (seen.has(k)) repeated++; seen.add(k) }
    const earlier = []
    for (const t of [...rows].sort((a, b) => a.n - b.n)) {
      if (earlier.length && t.status === 200) {
        laterWith++
        const script = new Set((t.lines ?? []).map((l) => l.line).join(' ').toLowerCase().match(/[a-z0-9']{4,}/g) ?? [])
        if (earlier.some((a) => { const w = [...new Set(a.toLowerCase().match(/[a-z0-9']{4,}/g) ?? [])]; return w.length && w.filter((x) => script.has(x)).length / w.length >= 0.3 })) laterUsing++
      }
      for (const a of t.answers_given ?? []) earlier.push(a)
    }
    const c = fixture[creator]
    const stored = rows.find((t) => t.stored)?.stored
    if (c && stored?.by_source) kbGrowth[creator] = (stored.by_source.asked ?? 0) - ((c.stories ?? []).length + Object.keys(c.answers ?? {}).length)
  }
  return {
    questions: {
      shown: trace.reduce((n, t) => n + (t.questions ?? []).length, 0),
      answered: answers.filter((a) => !a.skipped).length,
      skipped: answers.filter((a) => a.skipped).length + trace.filter((t) => t.skipped_questions).length,
      repeated_for_creator: repeated,
      true_stops: trace.filter((t) => t.status !== 200).length,
    },
    later_scripts_using_a_saved_answer: { used: laterUsing, of: laterWith },
    kb_growth: kbGrowth,
    craft_scored: scored.length,
    craft_mean: Object.fromEntries(dims.map((k) => [k, mean(k)])),
    requests_that_asked: trace.filter((t) => t.answers_used).length,
    answers: { given: answers.filter((a) => !a.skipped).length, used: answers.filter((a) => a.used).length, skipped: answers.filter((a) => a.skipped).length },
  }
}
export function buildTrace(rows, blueprints = {}, owners = {}, stored = {}, fixture = {}, craftOf = () => null) {
  return rows.filter((r) => r.scenario?.group === 'panel').map((r) => {
    const bp = blueprints[r.generation_id] ?? {}
    const draft = Array.isArray(bp.writer_raw?.lines) ? bp.writer_raw.lines.map((l) => String(l?.line ?? '')).filter(Boolean) : null
    const shipped = Array.isArray(bp.script) ? bp.script.map((b) => String(b?.line ?? '')).filter((l) => l.trim()) : []
    const ws = bp.writer_supply ?? {}
    const body = r.scenario?.body ?? {}
    return {
      n: r.n, label: r.scenario?.label ?? null, creator: r.scenario?.creator ?? null, status: r.status, code: r.code ?? null,
      request: { note: body.reference_note ?? body.note ?? null, goal: body.goal ?? null, product: r.scenario?.product ?? null, angle: body.readiness_answers?.angle ?? null, answers: Object.keys(body.readiness_answers ?? {}), mn_answers: Object.keys(body.mn_answers ?? {}) },
      lines: shipped.map((line) => ({ line, origin: lineOrigin(line, draft), support: supportScore(line, fixtureItems(fixture[r.scenario?.creator])) })),
      // Panel 14: a shipped script with fewer than 3 spoken lines (a line of 3+
      // words, the edge's floor rule) is flagged thin, so it can be counted.
      thin: shipped.filter((l) => l.trim().split(/\s+/).length >= 3).length < 3 && r.status === 200,
      spoken_lines: shipped.filter((l) => l.trim().split(/\s+/).length >= 3).length,
      questions: (Array.isArray(r.scenario?.asked_questions) ? r.scenario.asked_questions : []).map((q) => ({ text: q, source: questionSource(q) })),
      optional_question: r.scenario?.optional_question ?? null,
      skipped_questions: r.scenario?.skipped_questions === true,
      answers_given: Object.values({ ...(body.readiness_answers ?? {}), ...(body.mn_answers ?? {}) }).map(String).filter((v) => v.trim() && !/^nothing specific/i.test(v)),
      final_check: bp.facts_only?.final_check?.lines ? { cut: bp.facts_only.final_check.cut, moved: bp.facts_only.final_check.moved, off_request: bp.facts_only.final_check.off_request, centerpiece: bp.facts_only.final_check.centerpiece, lines: bp.facts_only.final_check.lines, worker: bp.facts_only?.worker?.final_check ? { cut: bp.facts_only.worker.final_check.cut, lines: bp.facts_only.worker.final_check.lines } : null } : null,
      // compare-2: did the final script use each answer; the craft score by dimension.
      answers_used: Array.isArray(r.scenario?.asked_questions) && r.scenario.asked_questions.length ? answersUsed(body, shipped) : null,
      craft: r.status === 200 && shipped.length ? craftDimensions(craftOf(shipped)) : null,
      first_draft_recorded: !!draft,
      first_draft_lines: draft ? draft.length : null,
      beat_trace: Array.isArray(bp.beat_trace) ? bp.beat_trace : null,
      handed: { knowledge: (ws.knowledge_ids ?? []).length, product_facts: (ws.product_fact_ids ?? []).length, answers: (ws.answer_keys ?? []).length, note: !!ws.note },
      stored: stored[owners[r.generation_id]] ?? null,
      // FACTS_ONLY_WRITER: per layer, what the writer received next to what the account stores.
      layers: { handed: bp.facts_only?.layers_handed ?? { fact: (ws.knowledge_ids ?? []).length + (ws.product_fact_ids ?? []).length + (ws.answer_keys ?? []).length, style: null, background: null }, stored: stored[owners[r.generation_id]]?.layers ?? null },
      facts_only: bp.facts_only ? { cut: bp.facts_only.cut ?? null, tags: bp.facts_only.tags ?? null, beats_dropped: bp.facts_only.beats_dropped ?? null, polish: bp.facts_only.polish ?? null, worker_cut: bp.facts_only.worker?.cut ?? null, thin_after_worker: bp.facts_only.worker?.thin_after_worker ?? null } : null,
      word_budget: bp.word_budget ?? null,
      floor_refill: bp.floor_refill ?? null,
      panel_final_pass: bp.panel_final_pass ?? null,
      script_hygiene: bp.script_hygiene ?? null,
      gate: bp.invention_gate ? { outcome: bp.invention_gate.outcome ?? null, before: bp.invention_gate.before ?? null, after: bp.invention_gate.after ?? null } : null,
      check_status: bp.check_status ?? null,
      plan_b: !!bp.plan_b, qc: bp.qc_report ? { words_before: bp.qc_report.words_before ?? null, words_after: bp.qc_report.words_after ?? null, added: (bp.qc_report.added ?? []).length } : null,
    }
  })
}

const BACKGROUND_KINDS = new Set(['opinion', 'belief', 'topic'])
/** Pure: what an account stores, per layer (the facts-only writer's layers). Counts only. */
export function storedLayers(knowledge = [], products = [], profile = null) {
  const usable = knowledge.filter((k) => !k.sensitive && !k.creator_excluded_at && k.kind !== 'covered')
  const fact = usable.filter((k) => k.basis !== 'inferred' && !BACKGROUND_KINDS.has(k.kind)).length
    + products.reduce((n, p) => n + (Array.isArray(p.knowledge) ? p.knowledge.length : 0), 0)
  const p = profile ?? {}
  const style = (Array.isArray(p.samples) ? p.samples.length : 0) + (Array.isArray(p.sample_hooks) ? p.sample_hooks.length : 0) + (p.style_note ? 1 : 0) + (p.hook_style ? 1 : 0)
  const background = usable.filter((k) => k.basis === 'inferred' || BACKGROUND_KINDS.has(k.kind)).length + (p.niche ? 1 : 0) + (p.audience ? 1 : 0)
  return { fact, style, background }
}

async function loadCraft() {
  const target = join(REPO, 'scripts', 'ops', '.craftJudge.bundle.mjs')
  try { return (await import(target)).scoreCraft } catch { /* not built yet */ }
  const { buildSync } = await import('esbuild')
  buildSync({ entryPoints: [join(REPO, 'packages/shared/src/script/craftJudge.ts')], bundle: true, format: 'esm', platform: 'node', outfile: target, logLevel: 'silent' })
  return (await import(target)).scoreCraft
}

/**
 * Mixed pack (owner, 18 Nov): `a+b` reads several batches (e.g. the new writer
 * and the old writer on the same requests) into ONE blind pack. Ids are random
 * and the order shuffled across all of them; only key.json says which batch
 * each id came from. report.json is per batch.
 */
export const batchesOf = (arg) => String(arg ?? '').split('+').map((b) => b.trim()).filter(Boolean)
export function buildMixedPack(rows, blueprints = {}, craft = () => null, rand = (n) => randomBytes(n)) {
  const pack = buildBlindPack(rows, blueprints, craft, rand)
  const batches = [...new Set(rows.map((r) => r.batch).filter(Boolean))]
  if (batches.length < 2) return pack
  const report = Object.fromEntries(batches.map((b) => [b, buildBlindPack(rows.filter((r) => r.batch === b), blueprints, craft, rand).report]))
  return { ...pack, report }
}

async function main() {
  const batch = process.argv[2]
  const outArg = process.argv.find((a) => a.startsWith('--out='))?.slice(6)
  if (!batch || batch.startsWith('--') || !outArg) throw new Error('usage: panelBlindPack.mjs <batch> --out=/private/dir')
  const out = resolve(outArg)
  if ((existsSync(out) ? realpathSync(out) : out).startsWith(realpathSync(REPO))) throw new Error('refusing to write the answer key inside the repository')
  const { createClient } = await import('@supabase/supabase-js')
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const { data, error } = await admin.from('script_batch_results').select('batch, n, status, code, scenario, script_text, hooks, generation_id').in('batch', batchesOf(batch))
  if (error) throw new Error(error.message)
  const ids = [...new Set((data ?? []).map((r) => r.generation_id).filter(Boolean))]
  const blueprints = {}
  for (let i = 0; i < ids.length; i += 50) {
    const { data: gs, error: ge } = await admin.from('generations').select('id, blueprint').in('id', ids.slice(i, i + 50))
    if (ge) throw new Error(ge.message)
    for (const g of gs ?? []) blueprints[g.id] = g.blueprint ?? {}
  }
  const scoreCraft = await loadCraft()
  const pack = buildMixedPack(data ?? [], blueprints, (lines) => { try { return scoreCraft(lines).craft } catch { return null } })
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'blind.md'), pack.blind)
  writeFileSync(join(out, 'report.json'), JSON.stringify(pack.report, null, 1))
  writeFileSync(join(out, 'qa.md'), pack.qa)
  writeFileSync(join(out, 'key.json'), JSON.stringify(pack.key, null, 1))
  if (process.argv.includes('--trace')) {
    // Read-only: who owns each script, and what her account stores (counts by source and kind).
    const owners = {}
    for (let i = 0; i < ids.length; i += 50) {
      const { data: gs } = await admin.from('generations').select('id, user_id').in('id', ids.slice(i, i + 50))
      for (const g of gs ?? []) owners[g.id] = g.user_id
    }
    const stored = {}
    for (const owner of [...new Set(Object.values(owners))]) {
      const { data: ks } = await admin.from('creator_knowledge').select('kind, source, basis, sensitive, creator_excluded_at').eq('owner_id', owner)
      const c = { total: 0, by_source: {}, by_kind: {}, inferred: 0, sensitive: 0, excluded: 0 }
      for (const k of ks ?? []) {
        c.total++
        c.by_source[k.source ?? 'none'] = (c.by_source[k.source ?? 'none'] ?? 0) + 1
        c.by_kind[k.kind ?? 'none'] = (c.by_kind[k.kind ?? 'none'] ?? 0) + 1
        if (k.basis === 'inferred') c.inferred++
        if (k.sensitive) c.sensitive++
        if (k.creator_excluded_at) c.excluded++
      }
      const { data: prods } = await admin.from('product_entities').select('knowledge').eq('owner_id', owner)
      c.products = (prods ?? []).length
      const { data: bv } = await admin.from('brand_voices').select('profile').eq('owner_id', owner).eq('status', 'ready').order('updated_at', { ascending: false }).limit(1).maybeSingle()
      c.layers = storedLayers(ks ?? [], prods ?? [], bv?.profile ?? null)
      stored[owner] = c
    }
    // The fictional fixture (in the repo) for the line-level support score.
    const fx = loadPanelFixture()
    const fixture = Object.fromEntries((fx.creators ?? []).map((c) => [c.key, c]))
    const trace = buildTrace(data ?? [], blueprints, owners, stored, fixture, (lines) => { try { return scoreCraft(lines) } catch { return null } })
    writeFileSync(join(out, 'trace.json'), JSON.stringify(trace, null, 1))
    const summary = traceSummary(trace, fixture)
    // compare-3 item 10h: totals of the final check, and centerpiece repeats per creator.
    const fcRows = trace.filter((t) => t.final_check)
    const centre = {}
    for (const t of fcRows) if (t.final_check.centerpiece) { const k = `${t.creator}:${t.final_check.centerpiece}`; centre[k] = (centre[k] ?? 0) + 1 }
    summary.final_check = { lines_cut: fcRows.reduce((n, t) => n + (t.final_check.cut ?? 0) + (t.final_check.worker?.cut ?? 0), 0), scripts_changed: fcRows.filter((t) => (t.final_check.cut ?? 0) + (t.final_check.moved ?? 0) + (t.final_check.worker?.cut ?? 0) > 0).length, off_request: fcRows.filter((t) => t.final_check.off_request).length, centerpiece_max_repeat: Math.max(0, ...Object.values(centre)) }
    writeFileSync(join(out, 'report.json'), JSON.stringify({ ...pack.report, trace_summary: summary }, null, 1))
    // Also one line per script in the job log (fictional panel only; counts and line text, no keys).
    for (const t of trace) console.log(`TRACE ${JSON.stringify(t)}`)
  }
  // Counts only in the log.
  console.log(JSON.stringify({ event: 'panel_blind_pack', batch, ...pack.report.headline }))
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1) })
