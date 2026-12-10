// ⚖️ THE ZERO-INVENTION GATE AS A DURABLE WORKER STEP (owner decision 13 Oct).
//
// Under the trial the edge no longer runs the gate inline: it saves the script
// with `blueprint.check_status = 'unchecked'` (record reason 'queued') and
// enqueues this job keyed on the saved generation id. Here the FULL gate runs
// (rules prefilter, chunked judge: the read and extract judges both judge every chunk, repair,
// shot-list re-sync, questions) with a 120 s budget, and the blueprint + record
// are written back. While it runs, `blueprint.gate_progress` carries real step
// events ('judging' with chunk counts, 'repairing', 'done', 'failed') that the
// app's NeedsAnswerGate shows. Target: p90 ≤ 30 s from enqueue to write.
//
// The ledger is rebuilt the way scripts/eval/gate-calibrate.mjs rebuilds it
// from saved data (the knowledge the generation recorded spending, her
// products, her note), plus the request-only material the edge put on the job
// payload (her answers, the outside board, the offer, the target product).
//
// ⚠️ A RE-CHECK THAT DOES NOT FINISH WRITES NOTHING. check_status stays
// 'unchecked' and the job throws, so the normal retry policy (backoff,
// max_attempts) owns it. Ids and reasons only in logs — never text.
import type { Job } from '../db.js'
import { PermanentJobError } from '../errors.js'
import {
  buildLedger, runInventionGate, repairAuditCaptureOn, reconcileHookPick, resolveTargetProduct, extractSentences, checkStatusFor, gateProgress, GATE_REWRITTEN_KEYS,
  INVENTION_RECHECK_TIMEOUT_MS, INVENTION_JUDGE_CASCADE, JUDGE_THINKING_BUDGET, JUDGE_SYSTEM, JUDGE_SCHEMA, REWRITE_SYSTEM, REWRITE_SCHEMA,
  type GateBlueprint, type GateProgress, type InventionGateRecord,
} from '../generated/inventionGate.js'
import { resyncShotListToScript } from '../generated/shotListSync.js'
import { filterLedgerByNeverUse, sanitizeNeverUse } from '../generated/usingBlock.js'
import { buildCheckLines, buildTargetedCheckLines, targetedFlagsOn, checkLinesLog, CHECK_LINES_VERSION, TARGETED_FLAGS_VERSION, buildTargetedCheckLinesV2, targetedFlagsV2On, TARGETED_FLAGS_V2_VERSION, blockWrongProductLines, wrongProductBlockOn } from '../generated/checkLines.js'
import {
  ASYNC_POLISH_BUDGET_MS, POLISH_EDITOR_SYSTEM, POLISH_COMPARE_SYSTEM, POLISH_REWRITE_SCHEMA, POLISH_COMPARE_SCHEMA,
  polishEditorPrompt, applyPolishRewrites, polishComparePrompt, editedWins, POLISH_VOICE_MAX_REWRITES, type PolishBeat,
} from '../generated/asyncPolish.js'
import { voicePolishBrief, voicePolishVerdict, polishFactChecks, type VoiceCard } from '../generated/voiceCard.js'
import { reorderEnding, reorderCheck } from '../generated/spineComplete.js'
import { runQualityController, qcLogRecord, type QcProfile } from '../generated/qualityController.js'
import { panelFinalPass } from '../generated/panelFinalPass.js'
import { setUrlSafeSplitting } from '../generated/urlSafe.js'
import { scriptCleanupV1, finalPassCuts } from '../generated/scriptCleanupV1.js'
import { writerItems, styleItems, backgroundItems, traceAndCut, traceHooks, polishFactsOnly, scriptThin, finalCheck } from '../generated/factsOnly.js'
import { buildHooks, checkAgainstPlan, finalRepeatCleanup, finalScriptThin, finishScript, type BeatPlan } from '../generated/finalWriter.js'

const PANEL_STORY_ORIGINS = new Set(['her_story', 'her_answer'])
/** ⚖️ PANEL FINAL PASS (panel 13b, 9 Nov). Runs right after the QC, only when
 *  the edge put `panel_final_pass` on the job (panel accounts only): the QC
 *  and the polish can add a line, so the same cuts run again here. Built from
 *  the gate's ledger; never fails the job. Logs counts only. */
export function applyPanelFinalPass(bp: Record<string, unknown>, extra: Record<string, unknown>, ledger: ReadonlyArray<{ origin?: unknown; product_id?: unknown; text?: unknown }>, products: Array<{ id: string; name: string }>, target: string | null, generationId: string): void {
  const o = extra.panel_final_pass
  if (!o || typeof o !== 'object' || !Array.isArray(bp.script)) return
  try {
    const items = ledger.filter((it) => String(it.text ?? '').trim())
    const r = panelFinalPass(bp.script as Array<Record<string, unknown>>, {
      request: String((o as { request?: unknown }).request ?? ''),
      material: items.map((it) => String(it.text)).join('\n'),
      stories: items.filter((it) => PANEL_STORY_ORIGINS.has(String(it.origin))).map((it) => String(it.text)),
      products: products.map((p) => ({ id: p.id, name: p.name, facts: items.filter((it) => it.origin === 'product_fact' && String(it.product_id ?? '') === p.id).map((it) => String(it.text)) })),
      subjectId: target,
      offers: items.filter((it) => it.origin === 'offer').map((it) => String(it.text)),
    })
    const n = Object.values(r.cut).reduce((a, b) => a + b, 0)
    if (n) { bp.script = r.beats; resyncShotListToScript(bp) }
    bp.panel_final_pass = r.cut
    console.log(JSON.stringify({ event: 'panel_final_pass', where: 'worker', generation_id: generationId, ...r.cut }))
  } catch (e) {
    bp.panel_final_pass = { error: true }
    console.warn(JSON.stringify({ event: 'panel_final_pass_failed', generation_id: generationId, error: String((e as Error)?.name ?? 'error') }))
  }
}

/** ⚖️ SCRIPT CLEANUP V1 (panel 13c; default OFF). Runs last, only when the
 *  edge put `script_cleanup_v1: true` on the job (SCRIPT_CLEANUP_V1=on there).
 *  Cuts only; never fails the job. Logs counts only. */
export function applyScriptCleanupV1(bp: Record<string, unknown>, extra: Record<string, unknown>, ledger: ReadonlyArray<{ origin?: unknown; product_id?: unknown; text?: unknown }>, products: Array<{ id: string; name: string }>, generationId: string): void {
  if (extra.script_cleanup_v1 !== true || !Array.isArray(bp.script)) return
  try {
    const items = ledger.filter((it) => String(it.text ?? '').trim())
    const r = scriptCleanupV1(bp.script as Array<Record<string, unknown>>, {
      stories: items.filter((it) => PANEL_STORY_ORIGINS.has(String(it.origin))).map((it) => String(it.text)),
      products: products.map((p) => ({ id: p.id, name: p.name, facts: items.filter((it) => it.origin === 'product_fact' && String(it.product_id ?? '') === p.id).map((it) => String(it.text)) })),
      offers: items.filter((it) => it.origin === 'offer').map((it) => String(it.text)),
    }, 3, {
      // Cuts never stack: the edge's running total (its final pass and cleanup)
      // plus this job's final pass count against the same cap of 2.
      priorCuts: (Number(bp.script_cuts_total) || 0) + (extra.panel_final_pass ? finalPassCuts(bp.panel_final_pass) : 0),
    })
    bp.script_cuts_total = r.cut.total
    if (r.cut.dangling_last + r.cut.fact_repeat + r.cut.story_repeat) { bp.script = r.beats; resyncShotListToScript(bp) }
    bp.script_cleanup_v1 = r.cut
    console.log(JSON.stringify({ event: 'script_cleanup_v1', where: 'worker', generation_id: generationId, ...r.cut }))
  } catch (e) {
    bp.script_cleanup_v1 = { error: true }
    console.warn(JSON.stringify({ event: 'script_cleanup_v1_failed', generation_id: generationId, error: String((e as Error)?.name ?? 'error') }))
  }
}

/** The worker's passes, in order. Owner, 10 Dec (rule 4): CLEAN-UP RUNS LAST. On the final path the final writer's check runs
 *  first and the panel pass and cleanup v1 run after it (cuts only, nothing refills after them); off the final path, as before. */
export function applyPasses(bp: Record<string, unknown>, extra: Record<string, unknown>, ledger: Parameters<typeof applyFactsOnly>[2], generationId: string, products: Array<{ id: string; name: string }>, target: string | null, approved: { script: unknown[]; shot_list: unknown } | null): void {
  applyQualityController(bp, extra, ledger, products, target, generationId)
  if (extra.final_writer === true) {
    applyFactsOnly(bp, extra, ledger, generationId, products, target, approved)
    applyPanelFinalPass(bp, extra, ledger, products, target, generationId)
    applyScriptCleanupV1(bp, extra, ledger, products, generationId)
    return
  }
  applyPanelFinalPass(bp, extra, ledger, products, target, generationId)
  applyScriptCleanupV1(bp, extra, ledger, products, generationId)
  applyFactsOnly(bp, extra, ledger, generationId, products, target, approved)
}
/** The final writer's check, as the edge ran it: the plan the edge built and
 *  put on the job, her items from the gate's ledger, and the same options.
 *  Shared by the gate (applyFactsOnly) and the test viewers (nicheBrain/crowd),
 *  so a line the viewers change passes exactly the check the writer's did.
 *  null when the job is not on the final writer. */
export interface FinalCheckContext {
  plan: BeatPlan
  items: ReturnType<typeof writerItems>
  ckOpts: Parameters<typeof checkAgainstPlan>[3]
  finOpts: Parameters<typeof finishScript>[2]
}
export function finalCheckContext(extra: Record<string, unknown>, ledger: Parameters<typeof writerItems>[0], products: Array<{ id: string; name: string }> = [], target: string | null = null): FinalCheckContext | null {
  if (extra.facts_only !== true || extra.final_writer !== true) return null
  const plan = rec(extra.final_plan) as unknown as BeatPlan
  if (!plan || !Array.isArray(plan.beats)) return null
  const layers = rec(extra.facts_only_layers)
  const style = styleItems(Array.isArray(layers.style) ? layers.style.map(String) : [])
  const items = writerItems(ledger)
  const fwTarget = typeof plan.product === 'string' && plan.product ? plan.product : target
  const finOpts = { rested: Array.isArray(extra.final_rested) ? extra.final_rested.map(String) : [], recentOpenings: Array.isArray(extra.final_openings) ? extra.final_openings.map(String) : [], requiredLines: Array.isArray(extra.final_required) ? extra.final_required.map(String) : [], productName: products.find((p) => p.id === fwTarget)?.name ?? null }
  const ckOpts = { targetProductId: fwTarget, products, styleTexts: style.map((x) => x.text), profileTexts: items.filter((it) => it.profile).map((it) => it.text), note: typeof extra.request_note === 'string' ? extra.request_note : typeof extra.final_note === 'string' ? extra.final_note : '', requiredLines: Array.isArray(extra.final_required) ? extra.final_required.map(String) : [] }
  return { plan, items, ckOpts, finOpts }
}
/** check → polish → finish, once. */
export function checkOnce(script: Array<Record<string, unknown>>, fc: FinalCheckContext): { ck: ReturnType<typeof checkAgainstPlan<Record<string, unknown>>>; checked: Array<Record<string, unknown>> } {
  const ck = checkAgainstPlan(script, fc.plan, fc.items, fc.ckOpts)
  const checked = finishScript(polishFactsOnly(ck.beats as Array<Record<string, unknown> & { line?: unknown }>, { keepOrdinals: true }).beats, fc.plan, fc.finOpts).beats as Array<Record<string, unknown>>
  return { ck, checked }
}
/** The whole final chain on a candidate script (the viewers' revision): the
 *  check, the polish, the finish, the repeat clean-up, then the hooks rebuilt
 *  through the same gate. The same steps applyFactsOnly runs, in order. */
export function runFinalChain(script: Array<Record<string, unknown>>, hooksIn: string[], fc: FinalCheckContext, productNames: string[]): { script: Array<Record<string, unknown>>; hooks: string[]; cut: number } {
  const { ck, checked } = checkOnce(script, fc)
  const rc = finalRepeatCleanup(checked, fc.plan, fc.items, productNames)
  const out = (rc.record.repeat + rc.record.story_repeat ? rc.beats : checked) as Array<Record<string, unknown>>
  const opening = out.map((b) => (typeof b?.line === 'string' ? b.line.trim() : '')).find((l) => l) ?? null
  const hooks = buildHooks(fc.plan, fc.items, hooksIn, fc.ckOpts, { opening }) as string[]
  return { script: out, hooks, cut: Number(ck.record.cut ?? 0) }
}

/** ⚖️ FACTS_ONLY_WRITER (default OFF). Runs last, only when the edge put
 *  `facts_only: true` on the job: the polish, the QC and the gate's refills can
 *  add a line after the edge's pass, so every sentence is traced to the facts
 *  layer again (the gate's ledger, same ids). Cuts only; never fails the job,
 *  and a failure is recorded on the blueprint, never silent. Counts in logs. */
export function applyFactsOnly(bp: Record<string, unknown>, extra: Record<string, unknown>, ledger: Parameters<typeof writerItems>[0], generationId: string, products: Array<{ id: string; name: string }> = [], target: string | null = null, approved: { script: unknown[]; shot_list: unknown } | null = null): void {
  if (extra.facts_only !== true || !Array.isArray(bp.script)) return
  try {
    const layers = rec(extra.facts_only_layers)
    const style = styleItems(Array.isArray(layers.style) ? layers.style.map(String) : [])
    const items = writerItems(ledger)
    const background = backgroundItems(Array.isArray(layers.background) ? layers.background.map(String) : [], items.filter((it) => it.layer === 'background').length + 1)
    const names = Array.isArray(layers.names) ? layers.names.map(String) : []
    // Panel 14 fixes 2 and 4: another product's facts and words stay out, the
    // hook traces like any line, then the quality cleanup (cuts only).
    const opts = { style, background, names, hasProduct: typeof extra.target_product_id === 'string' && extra.target_product_id !== '', targetProductId: target, products }
    // FINAL_WRITER: the one check, the same as on the edge, against the plan the
    // edge built. The worker's polish can change a line after the edge's check;
    // it is read again here. Never fewer lines than the server approved.
    const fctx = finalCheckContext(extra, ledger, products, target)
    if (fctx) {
      const { plan, ckOpts } = fctx
      const first = checkOnce(bp.script as Array<Record<string, unknown>>, fctx)
      let ck = first.ck
      let checked = first.checked
      const thinW = scriptThin(checked as Array<{ line?: unknown; section?: unknown }>)
      const approvedW = approved ? scriptThin(approved.script as Array<{ line?: unknown }>) : null
      // Never fewer lines than the server approved, and never an unchecked line:
      // when the worker's result is thin or shorter, the SERVER's lines are put
      // through the same check and that result is used if it is longer. The
      // server's script is never restored as it stood.
      let rechecked: { worker_words: number; worker_lines: number; server_lines: number; used: 'server_rechecked' | 'worker' } | null = null
      // Thin on the final path: under 40 spoken words or under 3 spoken sentences.
      if (approved && approvedW && (finalScriptThin(checked as Array<{ line?: unknown; section?: unknown }>).thin || thinW.lines < approvedW.lines)) {
        const server = checkOnce(approved.script as Array<Record<string, unknown>>, fctx)
        const ckS = server.ck
        const serverChecked = server.checked
        const thinS = scriptThin(serverChecked as Array<{ line?: unknown; section?: unknown }>)
        const useServer = thinS.lines > thinW.lines || (thinS.lines === thinW.lines && thinS.words > thinW.words)
        if (useServer) { ck = ckS; checked = serverChecked }
        rechecked = { worker_words: thinW.words, worker_lines: thinW.lines, server_lines: approvedW.lines, used: useServer ? 'server_rechecked' : 'worker' }
      }
      // Owner, 10 Dec (rule 4): the repeat and story clean-up runs after the check, with no refill after it (no cap on story repeats).
      const rc = finalRepeatCleanup(checked as Array<Record<string, unknown>>, plan, fctx.items, products.map((p) => p.name))
      bp.script = rc.record.repeat + rc.record.story_repeat ? rc.beats : checked
      // Owner, 10 Dec (rule 6): the hooks go through the same fact gate here too. A hook the model rewrote is kept only if it is
      // her planned line; the rest are rebuilt from her beats (3 to 5, each a different angle).
      const hooksIn = Array.isArray(bp.hook_options) ? (bp.hook_options as unknown[]).filter((h): h is string => typeof h === 'string' && !!h.trim()) : []
      const opening = (bp.script as Array<{ line?: unknown }>).map((b) => (typeof b?.line === 'string' ? b.line.trim() : '')).find((l) => l) ?? null
      bp.hook_options = buildHooks(plan, fctx.items, hooksIn, ckOpts, { opening })
      bp.hook_moves = (bp.hook_options as string[]).map(() => 'other')
      resyncShotListToScript(bp)
      const thinAfter = finalScriptThin(bp.script as Array<{ line?: unknown; section?: unknown }>)
      bp.facts_only = { ...rec(bp.facts_only), worker: { final_writer: true, final_check: ck.record, cleanup: rc.record, hooks_in: hooksIn.length, hooks_out: (bp.hook_options as string[]).length, ...(thinAfter.thin ? { thin_after_cleanup: true } : {}), ...(rechecked ? { rechecked_server_script: rechecked } : {}) } }
      console.log(JSON.stringify({ event: 'final_writer_check', where: 'worker', generation_id: generationId, cut: ck.record.cut, replaced: ck.record.replaced, restored: ck.record.restored, lengthened: ck.record.lengthened, words: ck.record.words, rechecked_server_script: rechecked?.used ?? null }))
      return
    }
    const r = traceAndCut(bp.script as Array<Record<string, unknown>>, items, { ...opts, strictHook: true })
    const pol = polishFactsOnly(r.beats as Array<Record<string, unknown> & { line?: unknown }>)
    bp.script = pol.beats
    if (Array.isArray(bp.hook_options)) {
      const th = traceHooks((bp.hook_options as unknown[]).filter((h): h is string => typeof h === 'string'), items, opts)
      bp.hook_options = th.hooks.map((h) => polishFactsOnly([{ line: h }]).beats[0]?.line).filter((h): h is string => typeof h === 'string' && !!h.trim())
    }
    resyncShotListToScript(bp)
    // compare-1: the worker's cuts can leave a script thin after the edge let it
    // through. Recorded on the blueprint (counts only) so the trace shows it.
    const thin = scriptThin(bp.script as Array<{ line?: unknown; section?: unknown }>)
    // compare-3 item 10: the final check runs last here too (the worker's
    // passes can add lines after the edge's check). Cuts only; logged per line.
    const note = items.find((it) => it.id === 'note')?.text ?? ''
    const storyOf = new Map(Object.entries(rec(extra.facts_only_story_of)).map(([k, v]) => [k, String(v)]))
    const fc = finalCheck(bp.script as Array<Record<string, unknown>>, items, { note, targetProductId: target, products, centerpieceId: typeof extra.facts_only_centerpiece === 'string' ? extra.facts_only_centerpiece : null, storyOf, supportId: typeof extra.facts_only_support === 'string' ? extra.facts_only_support : null, answerIds: Array.isArray(extra.facts_only_answer_ids) ? extra.facts_only_answer_ids.map(String) : [] })
    // compare-3 last attempt item 3: orphan ordinals renumbered after the cuts.
    bp.script = polishFactsOnly(fc.beats as Array<Record<string, unknown> & { line?: unknown }>).beats
    resyncShotListToScript(bp)
    const thinF = scriptThin(bp.script as Array<{ line?: unknown; section?: unknown }>)
    // compare-3 proof fix 4 (owner, 27 Nov): the worker never ships fewer
    // spoken lines than the server approved, and never a thin script. When its
    // cuts would, the server-approved script is restored (its cuts recorded).
    const approvedLines = approved ? scriptThin(approved.script as Array<{ line?: unknown }>) : null
    const restore = !!approved && !!approvedLines && (thinF.thin || thinF.lines < approvedLines.lines)
    if (restore) {
      bp.script = JSON.parse(JSON.stringify(approved!.script))
      if (approved!.shot_list != null) bp.shot_list = JSON.parse(JSON.stringify(approved!.shot_list))
    }
    bp.facts_only = { ...rec(bp.facts_only), worker: { ...r.record, polish: pol.record, final_check: fc.record, ...(thinF.thin ? { thin_after_worker: { words: thinF.words, lines: thinF.lines } } : {}), ...(restore ? { restored_server_script: { worker_words: thinF.words, worker_lines: thinF.lines, server_lines: approvedLines!.lines } } : {}) } }
    const { examples: _ex, ...counts } = r.record
    console.log(JSON.stringify({ event: 'facts_only_trace', where: 'worker', generation_id: generationId, ...counts }))
  } catch (e) {
    bp.facts_only = { ...rec(bp.facts_only), worker: { error: true } }
    console.warn(JSON.stringify({ event: 'facts_only_trace_failed', generation_id: generationId, error: String((e as Error)?.name ?? 'error') }))
  }
}

/** ⚖️ THE QUALITY CONTROLLER, LAST (plan v6.8 §33). Runs only when the edge put
 *  `quality_controller` on the job: the QUALITY_CONTROLLER lever of the quality
 *  profile, test and panel accounts only. Deterministic, never fails the job:
 *  on any error the script stands and the record says so. Logs ids and counts. */
export function applyQualityController(bp: Record<string, unknown>, extra: Record<string, unknown>, ledger: Parameters<typeof runQualityController>[0]['ledger'], products: Array<{ id: string; name: string }>, target: string | null, generationId: string): void {
  const q = extra.quality_controller
  if (!q || typeof q !== 'object' || !Array.isArray(bp.script)) return
  // compare-3 proof fix 4 (owner, 26 Nov): no product-fact top-up on the
  // facts-only path. A thin script asks the one question that would fix it;
  // facts are never tacked on as a list after the final check.
  if (extra.facts_only === true) { bp.qc_report = { version: 'qc-v1', skipped: 'facts_only' }; return }
  const o = q as Record<string, unknown>
  try {
    const profile: QcProfile = o.profile === 'sprint' || o.profile === 'deep' ? o.profile : 'standard'
    const r = runQualityController({
      script: bp.script as Array<Record<string, unknown>>, ledger, targetProductId: target, profile,
      topic: String(o.topic ?? ''), angle: String(o.angle ?? ''), niche: String(o.niche ?? ''), product: String(o.product ?? ''),
      flagCtx: { items: ledger, products, v2: true, wrongProduct: true },
      planB: o.plan_b === true,
      goal: String(o.goal ?? ''),
      answered: Array.isArray(o.answered) ? o.answered.map(String) : [],
    })
    if (r.changed) { bp.script = r.script; resyncShotListToScript(bp) }
    // The existing ask flow: one question on gate_questions; her answer is stored as her fact by the edge.
    if (r.question) bp.gate_questions = [...(Array.isArray(bp.gate_questions) ? bp.gate_questions : []), r.question]
    bp.qc_report = r.report
    console.log(JSON.stringify({ event: 'quality_controller', generation_id: generationId, changed: r.changed, ...qcLogRecord(r.report) }))
  } catch (e) {
    bp.qc_report = { version: 'qc-v1', error: true }
    console.warn(JSON.stringify({ event: 'quality_controller_failed', generation_id: generationId, error: String((e as Error)?.name ?? 'error') }))
  }
}

/** The fast judge and the rewrite (task class of model_routing_v1.json). */
export const INVENTION_RECHECK_TASK = INVENTION_JUDGE_CASCADE.fast
/** The stronger judge: judges every sentence too, in parallel (two judges, owner Reply 13). */
export const INVENTION_RECHECK_STRONG_TASK = INVENTION_JUDGE_CASCADE.strong
/** Judging progress is written at most this often (step changes always go out). */
export const PROGRESS_MIN_INTERVAL_MS = 1_000

export interface CallOpts { model?: string; thinkingBudget?: number }

export interface RecheckGeneration {
  id: string
  user_id: string
  blueprint: Record<string, unknown> | null
  reference_note?: string | null
}

export interface RecheckDeps {
  loadGeneration(id: string): Promise<RecheckGeneration | null>
  loadKnowledge(generationId: string): Promise<Array<{ id?: unknown; kind?: unknown; text?: unknown }>>
  loadProducts(ownerId: string): Promise<Array<{ id?: unknown; name?: unknown; offer?: unknown; knowledge?: unknown }>>
  saveBlueprint(id: string, blueprint: Record<string, unknown>): Promise<void>
  /** A cheap step-event write of `blueprint.gate_progress` (never the gate's result). */
  saveProgress?(id: string, blueprint: Record<string, unknown>): Promise<void>
  /** One schema-constrained model call; returns the raw JSON text. `opts.model` overrides the fast model. */
  callModel(system: string, prompt: string, schema: unknown, timeoutMs: number, opts?: CallOpts): Promise<string>
  /** The fast model (task class `read`). */
  model: string
  /** The stronger model (task class `extract`); absent = the fast judge stands in for both. */
  strongModel?: string
  now?: () => number
  /** env REPAIR_AUDIT_CAPTURE: 'false' turns the trial's save-before-repair capture off. */
  repairAuditFlag?: string
  /** Plan v5.4 §20 (trial): her onboarding answers and pillars as first-party
   *  knowledge rows (creator_knowledge source asked/user + brand_voices.pre_script_brief). */
  loadOnboarding?(ownerId: string): Promise<Array<{ id?: unknown; kind?: unknown; text?: unknown }>>
  /** env ONBOARDING_LEDGER: 'false' keeps onboarding answers out of the trial ledger. */
  onboardingLedgerFlag?: string
  /** env TARGETED_FLAGS: 'false' restores the gate-review check lines. */
  targetedFlagsFlag?: string
  /** env TARGETED_FLAGS_V2: 'false' keeps targeted flags v1. */
  targetedFlagsV2Flag?: string
  /** env WRONG_PRODUCT_BLOCK: 'false' stops dropping wrong-product sentences. */
  wrongProductBlockFlag?: string
  /** Async polish: coin for the blind compare's order (tests pin it). */
  random?: () => number
}

/** The record the polish step leaves on the blueprint (counts only). */
export interface PolishRecord {
  kept: number; rejected: string[]; verdict: 'edited' | 'original' | 'none' | 'error'; ms: number; steps: string[]
  /** Panel-10: the voice check before/after the polish (present when her card rode on the job). */
  voice?: { before: number; after: number; reason: 'improved' | 'not_better' | 'checks_failed'; fact_checks: string[] }
}

/** Her voice at the polish step: the edge puts the card, her style note and samples on `ledger.polish.voice`. */
export interface PolishVoice { card: VoiceCard; style_note?: string | null; samples?: string[] }

/** The job's voice payload, or null when it is missing or malformed. */
export function polishVoiceOf(v: unknown): PolishVoice | null {
  const o = rec(v)
  const card = rec(o.card)
  if (typeof card.id !== 'string' || !rec(card.sentence_length).mean || !Array.isArray(card.signatures)) return null
  return {
    card: card as unknown as VoiceCard,
    style_note: typeof o.style_note === 'string' ? o.style_note : null,
    samples: Array.isArray(o.samples) ? (o.samples as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 12) : [],
  }
}

/**
 * ⚖️ ASYNC POLISH (owner decision 2; trial only — the edge sets `ledger.polish`
 * and `blueprint.polish_pending` only under trialOn with ASYNC_POLISH on). The
 * self-review the request path no longer runs: at most two middle lines
 * rewritten from her material (never the hook or close, never a new number),
 * kept only when a blind side-by-side read prefers the edit. Runs BEFORE the
 * gate so the honesty check judges the polished lines; the gate's refill
 * (word_budget) replaces the request-path lengthen passes. A polish that fails
 * or runs out of time keeps the draft: it never blocks the check.
 */
export async function runPolish(bp: Record<string, unknown>, material: string, opts: { goal?: string; subject?: string; voice?: PolishVoice | null }, deps: Pick<RecheckDeps, 'callModel' | 'model' | 'now' | 'random'>): Promise<PolishRecord> {
  const clock = deps.now ?? (() => Date.now())
  const t0 = clock()
  const steps = Array.isArray(rec(bp.polish_pending).steps) ? (rec(bp.polish_pending).steps as unknown[]).map(String) : []
  const beats = Array.isArray(bp.script) ? bp.script as PolishBeat[] : []
  if (!beats.length) return { kept: 0, rejected: [], verdict: 'none', ms: 0, steps }
  try {
    const v = opts.voice ?? null
    const voiceBrief = v ? voicePolishBrief({ card: v.card, styleNote: v.style_note, samples: v.samples }) : ''
    const raw = await deps.callModel(POLISH_EDITOR_SYSTEM, polishEditorPrompt(beats, material, { goal: opts.goal, subject: opts.subject, voice: voiceBrief }), POLISH_REWRITE_SCHEMA, ASYNC_POLISH_BUDGET_MS, { model: deps.model })
    const applied = applyPolishRewrites(beats, raw, material, v ? POLISH_VOICE_MAX_REWRITES : 2)
    let verdict: PolishRecord['verdict'] = 'none'
    // ⚖️ VOICE CHECK (panel-10): with her card on the job, the polish is kept
    // only when the voice score improves AND the claim/number/name checks pass.
    let voiceRec: PolishRecord['voice']
    if (v && applied.kept) {
      const lines = (b: PolishBeat[]) => b.map((x) => (typeof x.line === 'string' ? x.line : '')).filter((l) => l.trim())
      const fc = polishFactChecks(lines(beats), lines(applied.next), material)
      const vv = voicePolishVerdict(v.card, lines(beats), lines(applied.next), fc.ok)
      voiceRec = { before: vv.before, after: vv.after, reason: vv.reason, fact_checks: fc.reasons }
      if (!vv.keep) return { kept: 0, rejected: applied.rejected, verdict: 'original', ms: clock() - t0, steps, voice: voiceRec }
    }
    const left = ASYNC_POLISH_BUDGET_MS - (clock() - t0)
    if (applied.kept && left >= 5_000) {
      const flip = (deps.random ?? Math.random)() < 0.5
      try {
        const cmp = await deps.callModel(POLISH_COMPARE_SYSTEM, polishComparePrompt(beats, applied.next, flip), POLISH_COMPARE_SCHEMA, left, { model: deps.model })
        verdict = editedWins(cmp, flip) ? 'edited' : 'original'
      } catch { verdict = 'original' }
    } else if (applied.kept) verdict = 'original'
    if (verdict === 'edited') bp.script = applied.next
    return { kept: verdict === 'edited' ? applied.kept : 0, rejected: applied.rejected, verdict, ms: clock() - t0, steps, ...(voiceRec ? { voice: voiceRec } : {}) }
  } catch {
    return { kept: 0, rejected: [], verdict: 'error', ms: clock() - t0, steps }
  }
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})

/** creator_knowledge sources that are her own typed answers (onboarding, asked, confirmed check lines). */
export const ONBOARDING_SOURCES = ['asked', 'user', 'check_line'] as const
export const ONBOARDING_MAX = 200
/** pre_script_brief fields she typed during onboarding (text, or a list of text). */
export const BRIEF_ANSWER_FIELDS = ['audience', 'offer', 'background', 'contentPillars', 'confirmedAudiencePain', 'confirmedDreamOutcome', 'productFacts', 'workKindOther'] as const

/** Her onboarding answers and pillars as knowledge rows for the ledger (first-party). Pure. */
export function onboardingRows(knowledge: ReadonlyArray<{ id?: unknown; kind?: unknown; text?: unknown }>, brief: unknown): Array<{ id: string; kind: string; text: string }> {
  const out: Array<{ id: string; kind: string; text: string }> = []
  for (const k of knowledge) {
    const text = typeof k?.text === 'string' ? k.text.trim() : ''
    if (text && typeof k.id === 'string') out.push({ id: k.id, kind: typeof k.kind === 'string' ? k.kind : 'fact', text })
  }
  const b = rec(brief)
  for (const f of BRIEF_ANSWER_FIELDS) {
    const v = b[f]
    const list = Array.isArray(v) ? v : [v]
    list.forEach((x, n) => {
      const text = typeof x === 'string' ? x.trim() : ''
      if (text) out.push({ id: `brief:${f}${Array.isArray(v) ? `:${n}` : ''}`, kind: f === 'contentPillars' ? 'topic' : 'fact', text })
    })
  }
  return out
}

/** Advisor review of #1351: the state a script takes when the check cannot
 *  finish. Recording opens, and the screen says plainly it was not fully checked. */
export const NOT_FULLY_CHECKED = 'not_fully_checked'

/**
 * ⚠️ A CHECK THAT NEVER FINISHES MUST NOT LOCK THE SCRIPT FOREVER. Every
 * attempt but the last throws as before (the retry policy owns it). On the
 * last attempt the script is marked `not_fully_checked` instead: recording
 * opens with an honest line, never a claim that it was checked.
 */
export async function runInventionRecheck(job: Job, deps: RecheckDeps): Promise<Record<string, unknown>> {
  try {
    return await runInventionRecheckOnce(job, deps)
  } catch (e) {
    if (e instanceof PermanentJobError || job.attempts < job.max_attempts) throw e
    const generationId = String(rec(job.payload).generation_id ?? '')
    const gen = await deps.loadGeneration(generationId).catch(() => null)
    if (!gen?.blueprint || (gen.blueprint.check_status && gen.blueprint.check_status !== 'unchecked')) throw e
    const bp: Record<string, unknown> = { ...gen.blueprint, check_status: NOT_FULLY_CHECKED, gate_progress: gateProgress('failed', 0, 0, (deps.now ?? Date.now)()) }
    await deps.saveBlueprint(generationId, bp)
    console.warn(JSON.stringify({ event: 'invention_recheck_gave_up', generation_id: generationId, attempt: job.attempts, check_status: NOT_FULLY_CHECKED, error: String((e as Error)?.message ?? e).slice(0, 120) }))
    return { generation_id: generationId, check_status: NOT_FULLY_CHECKED, gave_up: true }
  }
}

/** The gate's inputs for one generation, from the job payload the edge wrote:
 *  the ledger (what she has said, her answers, her products, the outside
 *  items the writer was shown), her products and the target product. Shared
 *  by the gate and the test viewers (nicheBrain/crowd). */
export async function recheckInputs(gen: RecheckGeneration, bp: Record<string, unknown>, extra: Record<string, unknown>, deps: Pick<RecheckDeps, 'loadKnowledge' | 'loadProducts' | 'loadOnboarding' | 'onboardingLedgerFlag'>): Promise<{ ledger: ReturnType<typeof buildLedger>; products: Array<{ id: string; name: string }>; target: string | null }> {
  const used = await deps.loadKnowledge(gen.id)
  // ⚖️ PLAN v5.4 §20 (owner): her ONBOARDING ANSWERS (niche, profile, story,
  // product slot, pillars, background) are first-party items. A line that says
  // them is hers. Trial only (hold_asks is set under trialOn); kill ONBOARDING_LEDGER=false.
  const onboarding = extra.hold_asks === true && deps.loadOnboarding && deps.onboardingLedgerFlag !== 'false'
    ? await deps.loadOnboarding(gen.user_id)
    : []
  const usedIds = new Set(used.map((k) => String(k.id ?? '')))
  const knowledge = [...used, ...onboarding.filter((k) => !usedIds.has(String(k.id ?? '')))]
  const productRows = await deps.loadProducts(gen.user_id)
  // A stale target id (product re-created after the edge enqueued) is resolved, never read as "another product".
  const target = resolveTargetProduct(typeof extra.target_product_id === 'string' ? extra.target_product_id : null, productRows,
    { offer: extra.offer, lines: extractSentences(bp as GateBlueprint).filter((x) => x.surface === 'script').map((x) => x.text) })
  const products = productRows.map((p) => ({ id: String(p.id ?? ''), name: String(p.name ?? '') })).filter((p) => p.id && p.name)
  const ledger = buildLedger({
    knowledge,
    answers: rec(extra.answers),
    note: gen.reference_note ?? '',
    products: productRows,
    targetProductId: target,
    offer: typeof extra.offer === 'string' ? extra.offer : (productRows.find((p) => String(p.id ?? '') === target)?.offer ?? ''),
    outside: Array.isArray(extra.outside) ? extra.outside as Array<{ id?: unknown; kind?: unknown; text?: unknown }> : [],
    now: Date.now(),
  })
  return { ledger, products, target }
}

async function runInventionRecheckOnce(job: Job, deps: RecheckDeps): Promise<Record<string, unknown>> {
  const payload = rec(job.payload)
  const generationId = typeof payload.generation_id === 'string' ? payload.generation_id : ''
  if (!generationId) throw new PermanentJobError('invention_recheck: payload has no generation_id', 'generation_missing')
  const gen = await deps.loadGeneration(generationId)
  if (!gen || !gen.blueprint) throw new PermanentJobError('invention_recheck: generation not found', 'generation_missing')
  const bp = { ...gen.blueprint }
  // compare-3 proof fixes (owner, 27 Nov): the script the server approved. The
  // worker never ships fewer lines than this (see applyFactsOnly).
  const approved = Array.isArray((gen.blueprint as Record<string, unknown> | null)?.script) ? { script: JSON.parse(JSON.stringify((gen.blueprint as Record<string, unknown>).script)) as unknown[], shot_list: JSON.parse(JSON.stringify((gen.blueprint as Record<string, unknown>).shot_list ?? null)) as unknown } : null
  // Already checked (a retry after a successful write, or a second enqueue): nothing to do.
  if (bp.check_status && bp.check_status !== 'unchecked') {
    return { generation_id: generationId, skipped: 'already_checked', check_status: bp.check_status }
  }

  const extra = rec(payload.ledger)
  // SCRIPT_CLEANUP_V1 (default OFF): URL-safe splitting for this job only when the edge flagged it.
  setUrlSafeSplitting(extra.script_cleanup_v1 === true)
  const { ledger, products, target } = await recheckInputs(gen, bp, extra, deps)

  // STEP EVENTS. Serialized (one write in flight, last one wins) and throttled
  // for chunk ticks; a failed progress write is ignored — it never fails the gate.
  const clock = deps.now ?? (() => Date.now())
  let chain: Promise<void> = Promise.resolve()
  let lastStep = ''
  let lastAt = -Infinity
  const writeProgress = (p: GateProgress, force = false) => {
    if (!deps.saveProgress) return
    const t = clock()
    if (!force && p.step === lastStep && t - lastAt < PROGRESS_MIN_INTERVAL_MS && p.chunks_done < p.chunks_total) return
    lastStep = p.step; lastAt = t
    const snapshot = { ...bp, gate_progress: p }
    chain = chain.then(() => deps.saveProgress!(generationId, snapshot)).catch(() => {})
  }
  // ASYNC POLISH first (trial): the draft the request returned is improved,
  // then checked. Written back at once (still 'unchecked') so a gate retry
  // never polishes twice.
  const polishOpts = rec(extra.polish)
  if (bp.polish_pending && Object.keys(polishOpts).length) {
    writeProgress(gateProgress('polishing', 0, 0, clock()), true)
    const material = ledger.map((it) => String((it as { text?: unknown }).text ?? '')).filter(Boolean).join('\n')
    const polish = await runPolish(bp, material, { goal: String(polishOpts.goal ?? ''), subject: String(polishOpts.subject ?? ''), voice: polishVoiceOf(polishOpts.voice) }, { ...deps, now: clock })
    delete bp.polish_pending
    bp.polish = polish
    if (Array.isArray(bp.script) && polish.verdict === 'edited') resyncShotListToScript(bp)
    // ⚖️ ENDING + ONE MEMORABLE LINE (craft rubric v1 item F; DEFAULT OFF: the
    // edge sets polish.reorder only with POLISH_REORDER=on, trial, test accounts).
    // Reorder or trim her lines only: her most specific line right before the
    // CTA, the CTA last. reorderCheck and polishFactChecks refuse any new line,
    // number, name or claim; on refusal the script stands.
    if (polishOpts.reorder === true && Array.isArray(bp.script)) {
      const before = bp.script as PolishBeat[]
      const ro = reorderEnding(before)
      const said = (b: PolishBeat[]) => b.map((x) => (typeof x.line === 'string' ? x.line : '')).filter((l) => l.trim())
      const rc = reorderCheck(before, ro.next)
      const fc = polishFactChecks(said(before), said(ro.next as PolishBeat[]), material)
      const changed = JSON.stringify(said(before)) !== JSON.stringify(said(ro.next as PolishBeat[]))
      if (rc.ok && fc.ok && changed) { bp.script = ro.next; resyncShotListToScript(bp) }
      bp.polish_reorder = { ...ro.record, applied: rc.ok && fc.ok && changed, reason: rc.reason ?? (fc.ok ? null : fc.reasons.join(',')) }
      console.log(JSON.stringify({ event: 'polish_reorder', generation_id: generationId, applied: rc.ok && fc.ok && changed, moved_specific: ro.record.moved_specific, trimmed: ro.record.trimmed, reason: rc.reason }))
    }
    console.log(JSON.stringify({ event: 'async_polish', generation_id: generationId, kept: polish.kept, rejected: polish.rejected.length, verdict: polish.verdict, voice_before: polish.voice?.before ?? null, voice_after: polish.voice?.after ?? null, voice_reason: polish.voice?.reason ?? null, ms: polish.ms, attempt: job.attempts }))
    await chain
    if (deps.saveProgress) await deps.saveProgress(generationId, { ...bp }).catch(() => {})
  } else if (bp.polish_pending) {
    delete bp.polish_pending
  }
  writeProgress(gateProgress('judging', 0, 0, clock()), true)

  // Test accounts only (the edge sets this for the fictional panel and on the
  // heartbeat's request): classify and record, never repair (owner, 13 Oct).
  const measureOnly = extra.measure_only === true
  bp.gate_mode = measureOnly ? 'measure' : 'repair'
  const budget = INVENTION_RECHECK_TIMEOUT_MS
  const storyId = String(rec(bp.story_used).id ?? '')
  const storyText = storyId ? ledger.filter((it) => it.id === storyId).map((it) => it.text) : []
  const judgeCall = (model: string) => (p: string) => deps.callModel(JUDGE_SYSTEM, p, JUDGE_SCHEMA, budget, { model, thinkingBudget: JUDGE_THINKING_BUDGET })
  const gate = await runInventionGate({
    blueprint: bp as GateBlueprint,
    ledger,
    products,
    targetProductId: target,
    model: deps.strongModel ? `${deps.model}+${deps.strongModel}` : deps.model,
    timeoutMs: budget,
    ...(measureOnly ? { measureOnly: true } : {}),
    // Trial only (the edge sets rule_review under trialOn): rule-only event/habit I lines are review, not block.
    ...(extra.rule_review === true ? { ruleReview: true } : {}),
    // Trial only, behind CHECK_LINE_KILL on the edge: review lines carry their reason id.
    ...(extra.check_lines === true ? { checkLines: true } : {}),
    // Trial only (the edge sets hold_asks under trialOn): no "[Your answer: …]" in spoken text.
    ...(extra.hold_asks === true ? { holdAsks: true } : {}),
    // Trial only, behind REPAIR_CAL_KILL on the edge: repair only flag classes
    // measured at <=15% false drops; every other flag ships as a review line.
    ...(extra.repair_calibrated === true ? { repairCalibrated: true } : {}),
    // Panel-7, trial only (the edge sets these under trialOn; kills SPOKEN_DEDUP /
    // LENGTH_REFILL = 'false'): de-dup spoken lines, refill to the word budget.
    ...(extra.hold_asks === true && extra.spoken_dedup === true ? { spokenDedup: true } : {}),
    // Her named story ships word for word: the de-dup never deletes it (#22).
    ...(extra.hold_asks === true && storyText.length ? { protect: storyText } : {}),
    ...(extra.hold_asks === true && typeof extra.word_budget === 'number' && extra.word_budget > 0 ? { wordBudget: extra.word_budget } : {}),
    // Plan v5.3 §19, trial only (the edge sets these under trialOn; kills
    // NARROW_REPAIR / STORY_DEDUP = 'false'): repair only invented elements
    // both judges call I; drop paraphrases of a story told verbatim.
    ...(extra.hold_asks === true && extra.narrow_repair === true ? { narrowRepair: true } : {}),
    ...(extra.hold_asks === true && extra.story_dedup === true ? { storyDedup: true } : {}),
    // Panel-10, trial only (the edge sets these under trialOn; kills
    // RELEVANT_REFILL / STORY_HOOK_DEDUP = 'false'): refill only items for this
    // request; a hook that restates her verbatim story's opening is deduped.
    ...(extra.hold_asks === true && extra.refill_context && typeof extra.refill_context === 'object'
      ? { refillContext: { topic: String(rec(extra.refill_context).topic ?? ''), angle: String(rec(extra.refill_context).angle ?? ''),
        // REFILL_V2 (trial, default off; the edge sets v2 only under REFILL_V2=true or refill_arm 'refill_v2').
        ...(rec(extra.refill_context).v2 === true ? { v2: true, niche: String(rec(extra.refill_context).niche ?? ''), product: String(rec(extra.refill_context).product ?? '') } : {}) } } : {}),
    ...(extra.hold_asks === true && extra.story_hook_dedup === true ? { storyHookDedup: true } : {}),
    // Panel-10 advisor, trial only, DEFAULT OFF (edge opts in with STORY_RETELL_DEDUP='true'): one telling per story.
    ...(extra.hold_asks === true && extra.story_retell_dedup === true ? { storyRetellDedup: true } : {}),
    // Using list "Never use", trial only (the edge sends `never_use` under trialOn;
    // kill USING_ITEM_KILL=1): no refill comes from an item she blocked.
    ...(extra.hold_asks === true && Array.isArray(extra.never_use) && extra.never_use.length
      ? { refillLedger: filterLedgerByNeverUse(ledger, sanitizeNeverUse(extra.never_use)) } : {}),
    // ⚖️ SAVE-BEFORE-REPAIR (owner, 19 Oct). Trial only: `hold_asks` is set by
    // the edge under trialOn (test and panel accounts), never for a real
    // creator. The audit (pre-repair text) lands in blueprint.invention_gate on
    // the generation row only; every log below stays counts and ids.
    ...(repairAuditCaptureOn(extra.hold_asks === true, deps.repairAuditFlag) ? { repairAudit: true } : {}),
    ...(deps.now ? { now: deps.now } : {}),
  }, {
    judge: judgeCall(deps.model),
    ...(deps.strongModel ? { judgeStrong: judgeCall(deps.strongModel) } : {}),
    rewrite: (p) => deps.callModel(REWRITE_SYSTEM, p, REWRITE_SCHEMA, budget, { model: deps.model }),
    onProgress: (p) => writeProgress(p),
  })
  const perf = gate.record.perf
  console.log(JSON.stringify({ event: 'invention_gate_perf', generation_id: generationId, ms_total: perf?.ms_total ?? gate.record.ms, chunk_ms: perf?.chunk_ms ?? [], judge_calls: perf?.judge_calls ?? 0, escalations: perf?.escalations ?? 0, strong_calls: perf?.strong_calls ?? 0, verdicts: gate.record.verdicts ?? null, prefiltered: perf?.prefiltered ?? 0, judged: perf?.judged ?? 0, attempt: job.attempts }))

  // A measure-only run that finished IS the result: keep the record, leave
  // check_status 'unchecked' (the script was never checked-and-repaired), no retry.
  if (measureOnly && gate.record.outcome === 'measure_only' && gate.record.timed_out !== true) {
    bp.invention_gate = gate.record
    applyPasses(bp, extra, ledger, generationId, products, target, approved)
    // FINAL_WRITER: the model gate only measures (its record is a log; it never
    // rewrites). The script's check is the final writer's own, which just ran,
    // so the script is checked.
    const finalChecked = extra.final_writer === true && rec(rec(rec(bp.facts_only).worker).final_check).lines !== undefined
    if (finalChecked) bp.check_status = 'checked'
    bp.gate_progress = gateProgress('done', perf?.judge_calls ?? 0, perf?.judge_calls ?? 0, clock())
    await chain
    await deps.saveBlueprint(generationId, bp)
    if (finalChecked) {
      console.log(JSON.stringify({ event: 'invention_recheck', generation_id: generationId, outcome: 'measure_only', check_status: 'checked', final_writer: true, before: gate.record.before, ms: gate.record.ms }))
      return { generation_id: generationId, outcome: 'measure_only', check_status: 'checked', ms: gate.record.ms }
    }
    console.log(JSON.stringify({ event: 'invention_recheck', generation_id: generationId, outcome: 'measure_only', check_status: 'unchecked', before: gate.record.before, ms: gate.record.ms, judge_calls: perf?.judge_calls ?? 0, escalations: perf?.escalations ?? 0, strong_calls: perf?.strong_calls ?? 0, verdicts: gate.record.verdicts ?? null }))
    return { generation_id: generationId, outcome: 'measure_only', check_status: 'unchecked', ms: gate.record.ms }
  }
  const status = checkStatusFor(gate.record)
  if (status.status === 'unchecked') {
    console.warn(JSON.stringify({ event: 'invention_recheck_failed', generation_id: generationId, reason: status.reason, ms: gate.record.ms, attempt: job.attempts }))
    // The gate's result is NOT written: check_status stays 'unchecked' and the
    // retry policy owns it. Only the step event says it failed.
    writeProgress(gateProgress('failed', 0, 0, clock()), true)
    await chain
    throw new Error(`invention_recheck: gate ${status.reason ?? 'error'} after ${gate.record.ms}ms`)
  }

  if (gate.blueprint !== (bp as GateBlueprint)) {
    for (const k of GATE_REWRITTEN_KEYS) {
      if (k in gate.blueprint) bp[k] = (gate.blueprint as Record<string, unknown>)[k]
    }
    resyncShotListToScript(bp)
  }
  // Trial (hold_asks): a pick the gate rewrote or dropped is no longer a pick,
  // and the picks that remain lead hook_options with no duplicate option.
  if (extra.hold_asks === true) {
    const rp = reconcileHookPick(bp)
    if (rp) {
      bp.hook_options = rp.hook_options
      bp.hook_pick = rp.hook_pick
      if (rp.hook_moves) bp.hook_moves = rp.hook_moves
      if (rp.removed) bp.hook_pick_gate_removed = rp.removed
      // PANEL-7 (#12, #19, #20): the shipped count is the picks that survive.
      const hs = rec(bp.hook_pick_shipped)
      if (Object.keys(hs).length) bp.hook_pick_shipped = { ...hs, shipped: Array.isArray(rp.hook_pick.hooks) ? rp.hook_pick.hooks.length : 0 }
    }
  }
  if (gate.questions.length) bp.gate_questions = [...(Array.isArray(bp.gate_questions) ? bp.gate_questions : []), ...gate.questions]
  const prior = rec(bp.invention_gate) as Partial<InventionGateRecord>
  bp.invention_gate = { ...gate.record, rechecked: true, ...(prior.reason ? { recheck_of: prior.reason } : {}) }
  bp.check_status = status.status
  // Review lines never change check_status (they ship as written); the count is
  // for the UI's "check this line" prompt (follow-up, not built here).
  bp.review_count = gate.record.review_lines?.length ?? 0
  // ⚖️ CHECK THIS LINE (backlog d; trial only: the edge sets `check_lines`
  // under trialOn unless CHECK_LINE_KILL=1). Script review lines with their
  // reason id and the sentence's offsets. Logs carry offsets only, never text.
  if (extra.check_lines === true) {
    // Plan v5.4 §20 (kill TARGETED_FLAGS=false): flag ONLY a deterministic
    // risk (absolute efficacy, invented team/origin/habit, unbacked number or
    // name, scarcity with no live fact), never a line verbatim hers.
    const targeted = targetedFlagsOn(deps.targetedFlagsFlag)
    // Targeted flags v2 (kill TARGETED_FLAGS_V2=false): + inner state, timeframes,
    // generalisations, wider absolutes. A sentence naming one product with a fact
    // only ANOTHER product holds is BLOCKED (dropped) first (kill WRONG_PRODUCT_BLOCK=false);
    // product facts carry their product_entities id on the ledger.
    const v2 = targeted && targetedFlagsV2On(deps.targetedFlagsV2Flag)
    if (v2 && wrongProductBlockOn(deps.wrongProductBlockFlag)) {
      const blk = blockWrongProductLines(bp as GateBlueprint, ledger, products)
      if (blk.blocked.length) {
        bp.script = (blk.blueprint as Record<string, unknown>).script
        bp.wrong_product_blocked = blk.blocked
        console.log(JSON.stringify({ event: 'wrong_product_blocked', generation_id: generationId, blocked: blk.blocked }))
      }
    }
    const lines = v2 ? buildTargetedCheckLinesV2(bp as GateBlueprint, ledger, products)
      : targeted ? buildTargetedCheckLines(bp as GateBlueprint, ledger) : buildCheckLines(bp as GateBlueprint, gate.record.review_lines)
    bp.check_lines = lines
    bp.check_lines_version = v2 ? TARGETED_FLAGS_V2_VERSION : targeted ? TARGETED_FLAGS_VERSION : CHECK_LINES_VERSION
    if (lines.length) console.log(JSON.stringify({ event: 'check_lines', generation_id: generationId, lines: checkLinesLog(lines) }))
  }
  applyPasses(bp, extra, ledger, generationId, products, target, approved)
  bp.gate_progress = gateProgress('done', perf?.judge_calls ?? 0, perf?.judge_calls ?? 0, clock())
  // No progress write may land after (and clobber) the result.
  await chain
  await deps.saveBlueprint(generationId, bp)
  console.log(JSON.stringify({ event: 'invention_recheck', generation_id: generationId, outcome: gate.record.outcome, check_status: status.status, before: gate.record.before, after: gate.record.after, repaired: gate.record.repaired, ms: gate.record.ms, judge_calls: perf?.judge_calls ?? 0, escalations: perf?.escalations ?? 0, strong_calls: perf?.strong_calls ?? 0, verdicts: gate.record.verdicts ?? null }))
  return { generation_id: generationId, outcome: gate.record.outcome, check_status: status.status, ms: gate.record.ms }
}

/** The edge calls the judge and the rewrite at temperature 0 (`callOnce(..., 0, ...)`);
 *  the re-check must too, or the same script can get a different verdict. */
export const RECHECK_TEMPERATURE = 0

type GeminiJsonFn = typeof import('../gemini.js').geminiJson

/** A model that refuses a zero thinking budget gets the smallest one it takes. */
export const MIN_THINKING_FALLBACK = 128

/** The judge + rewrite call: temperature 0; the judge passes thinking budget 0. */
export function recheckCallModel(geminiJson: GeminiJsonFn, model: string): RecheckDeps['callModel'] {
  return async (system, prompt, schema, timeoutMs, opts) => {
    const m = opts?.model ?? model
    try {
      return JSON.stringify(await geminiJson(system, prompt, schema, timeoutMs, opts?.thinkingBudget, m, [], RECHECK_TEMPERATURE))
    } catch (e) {
      // Some thinking models cannot switch thinking off; one retry at the minimum.
      if (opts?.thinkingBudget === 0 && /thinking/i.test(String((e as Error)?.message ?? ''))) {
        return JSON.stringify(await geminiJson(system, prompt, schema, timeoutMs, MIN_THINKING_FALLBACK, m, [], RECHECK_TEMPERATURE))
      }
      throw e
    }
  }
}

export async function handleInventionRecheck(job: Job): Promise<Record<string, unknown>> {
  const { modelForTask } = await import('../modelRouting.js')
  const model = modelForTask(INVENTION_RECHECK_TASK)
  const strongModel = modelForTask(INVENTION_RECHECK_STRONG_TASK)
  return runInventionRecheck(job, { ...(await liveRecheckDeps(model)), strongModel })
}

/** The gate's live dependencies (database reads and writes, the model call). */
export async function liveRecheckDeps(model: string): Promise<RecheckDeps> {
  const { db } = await import('../db.js')
  const { geminiJson } = await import('../gemini.js')
  return {
    model,
    async saveProgress(id, blueprint) {
      await db.from('generations').update({ blueprint }).eq('id', id).eq('blueprint->>check_status', 'unchecked')
    },
    async loadGeneration(id) {
      const { data, error } = await db.from('generations').select('id,user_id,blueprint,reference_note').eq('id', id).maybeSingle()
      if (error) throw new Error(`invention_recheck: generation read failed: ${error.message}`)
      return (data as RecheckGeneration | null) ?? null
    },
    async loadKnowledge(generationId) {
      const { data: uses, error } = await db.from('creator_knowledge_uses').select('knowledge_id').eq('generation_id', generationId)
      if (error) throw new Error(`invention_recheck: knowledge uses read failed: ${error.message}`)
      const ids = (uses ?? []).map((u: { knowledge_id?: unknown }) => u.knowledge_id).filter((x): x is string => typeof x === 'string')
      if (!ids.length) return []
      const { data: k, error: e2 } = await db.from('creator_knowledge').select('id,kind,text').in('id', ids)
      if (e2) throw new Error(`invention_recheck: knowledge read failed: ${e2.message}`)
      return k ?? []
    },
    async loadProducts(ownerId) {
      const { data, error } = await db.from('product_entities').select('id,name,knowledge,offer').eq('owner_id', ownerId).is('archived_at', null)
      if (error) throw new Error(`invention_recheck: products read failed: ${error.message}`)
      return data ?? []
    },
    async saveBlueprint(id, blueprint) {
      const { error } = await db.from('generations').update({ blueprint }).eq('id', id)
      if (error) throw new Error(`invention_recheck: write failed: ${error.message}`)
    },
    callModel: recheckCallModel(geminiJson, model),
    repairAuditFlag: process.env.REPAIR_AUDIT_CAPTURE,
    async loadOnboarding(ownerId) {
      const { data: k, error } = await db.from('creator_knowledge').select('id,kind,text,source').eq('owner_id', ownerId).in('source', [...ONBOARDING_SOURCES]).limit(ONBOARDING_MAX)
      if (error) throw new Error(`invention_recheck: onboarding read failed: ${error.message}`)
      const { data: v, error: e2 } = await db.from('brand_voices').select('id,pre_script_brief').eq('owner_id', ownerId).eq('is_default', true).limit(1).maybeSingle()
      if (e2) throw new Error(`invention_recheck: brief read failed: ${e2.message}`)
      return onboardingRows(k ?? [], (v as { pre_script_brief?: unknown } | null)?.pre_script_brief)
    },
    onboardingLedgerFlag: process.env.ONBOARDING_LEDGER,
    targetedFlagsFlag: process.env.TARGETED_FLAGS,
    targetedFlagsV2Flag: process.env.TARGETED_FLAGS_V2,
    wrongProductBlockFlag: process.env.WRONG_PRODUCT_BLOCK,
  }
}
