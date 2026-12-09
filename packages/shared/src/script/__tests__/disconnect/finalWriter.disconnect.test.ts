// FINAL_WRITER is the only writer. The old writer, its per-request rollback
// (`writer: 'old'`) and the FINAL_WRITER switch are gone from the edge:
//  1. no switch or rollback is read, and no old-writer branch is left;
//  2. the final writer's own wiring (question step, skipped calls, one check,
//     measure-only gate, prompt cleanup) is pinned here;
//  3. the shared renderers still behave the same without the final-only options.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { relevantItems, renderFactsOnlyBlock, type WriterItem } from '../../factsOnly'
import { renderWriterLoop } from '../../planner/writerLoop'
const EDGE = readFileSync(new URL('../../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const WORKER = readFileSync(new URL('../../../../../../worker/src/jobs/inventionRecheck.ts', import.meta.url), 'utf8')
const ONE_CHECK = EDGE.slice(EDGE.indexOf('if (fwPlan) {\n        // FINAL_WRITER: ONE check.'), EDGE.indexOf('      } else {\n        // No beat plan'))

describe('FINAL_WRITER: the final writer is the only path', () => {
  it('the edge has no switch, no rollback and no old-writer branch', () => {
    for (const gone of ['finalNow(', 'factsOnlyNow(', 'writerOld(', 'fwClean', 'oldBrief(', "Deno.env.get('FINAL_WRITER')", '(body as { writer?: unknown }).writer', 'finalWriterOn(', 'writerOldAllowed(']) {
      expect(EDGE, gone).not.toContain(gone)
    }
  })
  it('the edge question step is the shared finalGapStep, given every saved row and the question history as read', () => {
    expect(EDGE).toContain('const gs = finalGapStep({ qe: qeIn, recentLeads: fwRecentLeads, budget: { words: bandG.budget, min: bandG.min, max: bandG.max }, req: { ...foReq, angle: angleGist || null }, knowledgeRows: knowledgeRows as Array<Record<string, unknown>>, savedRows, history: histRows, products: ')
    expect(EDGE).toContain('.filter((p) => p.id && p.name.trim()), closedKeys, items: foItemsGap, ledger: gapLedger,')
    expect(EDGE).not.toContain('planFinal(')
  })
  it('the worker never restores the server script unchecked on the final path', () => {
    const block = WORKER.slice(WORKER.indexOf('const plan = extra.final_writer === true'), WORKER.indexOf("const r = traceAndCut(bp.script"))
    expect(block).toContain('const ckS = checkAgainstPlan(approved.script as Array<Record<string, unknown>>, plan, items, ckOpts)')
    expect(block).not.toContain('JSON.parse(JSON.stringify(approved')
  })
  it('the line-rewrite and script-read model calls are not made, and every skip is recorded', () => {
    expect(EDGE).toMatch(/const fwCallSkipped = \(step: string\): boolean => \{\n    const v = finalModelCall\(step, Date\.now\(\) - reqStartedAt\)/)
    for (const site of [
      "entFails = fwKeep('entitlement_repair', entFails)",
      "if (fwKeep('number_leak', leaks).length) {",
      "if (fwKeep('reference_overlap', overlaps).length > 0) {",
      "&& !fwCallSkipped('product_too_early')) {",
      "const flagged = fwKeep('personal_use', personalUseViolations(gateBeats))",
      "const flagged = fwKeep('voice', voiceViolations(vBeats, rules, vProfile.vocabulary))",
      "const misses = fwKeep('voice_card', voiceCardMisses(voiceCard, lines))",
      "if (fwKeep('voice_rhythm', idx).length) {",
      "const flagged = fwKeep('role_claim', beats.map(",
      '  const optionalPassTime = (step: string): boolean => {\n    if (fwCallSkipped(step)) return false',
    ]) expect(EDGE, site).toContain(site)
    expect(EDGE).toContain('calls_skipped: fwSkippedCalls, elapsed_ms: Date.now() - reqStartedAt')
    expect(ONE_CHECK).not.toMatch(/optionalPassTime|fwCallSkipped/)
  })
  it('the worker only reads the support story from the job', () => {
    expect(WORKER).toContain("const plan = extra.final_writer === true ? rec(extra.final_plan) as unknown as BeatPlan : null")
    expect(WORKER).toContain("const finalChecked = extra.final_writer === true && ")
    expect(WORKER.match(/final_writer === true/g)).toHaveLength(2)
    expect(WORKER).toContain("supportId: typeof extra.facts_only_support === 'string' ? extra.facts_only_support : null")
  })
  it('the model gate only measures (a log): it never rewrites', () => {
    expect(EDGE).toContain("final_plan: fwPlan, final_rested: fwRested, final_openings: fwOpenings, final_required: fwRequired, request_note: String(reference_note ?? ''), measure_only: true }")
    expect(EDGE.match(/Object\.assign\((?:inventionRecheck|rescueRecheck)\.ledger, factsOnlyGateExtras\(\)\)/g)).toHaveLength(2)
  })
  it('there is one check: no trace pass, no second final check, no assembly; no plan stops', () => {
    expect(ONE_CHECK.length).toBeGreaterThan(500)
    expect(ONE_CHECK).toContain('checkAgainstPlan(')
    for (const gone of ['traceAndCut(', 'finalCheck(', 'assembleFromMaterial(', 'traceHooks(']) expect(ONE_CHECK).not.toContain(gone)
    expect(EDGE).toContain('bpo.facts_only = { final_writer: true, error: true, no_plan: true, fallbacks: fwFallbacks }')
  })
  it('prompt cleanup: the old-brief rules never reach the writing call', () => {
    expect(EDGE).toContain('const writerSystem = finalWriterSystem(writerSystemOld)')
    expect(EDGE.match(/finalWriterSystem\(/g)).toHaveLength(2) // the definition and that one call
    expect(EDGE.match(/FINAL_SYSTEM_CUTS/g)).toHaveLength(2)
    expect(EDGE.match(/\bconst fwOn\b/g)).toHaveLength(1)
    expect(EDGE).toContain('const fwOn = !!fwPlan\n    finalSchemaOn = fwOn && factsOnlySchemaOn')
    expect(EDGE).toContain('const schemaSent = schema === blueprintSchemaFactsOnly && finalSchemaOn ? blueprintSchemaFinal : schema\n')
    expect(EDGE.match(/blueprintSchemaFinal\b/g)).toHaveLength(3)
    expect(EDGE.match(/finalSchemaOn = /g)).toHaveLength(3)
    expect(EDGE).toContain('  factsOnlySchemaOn = false\n  finalSchemaOn = false\n')
    const its: WriterItem[] = [{ ref: 'F1', id: 'a', origin: 'her_story', layer: 'fact', text: 'My first batch separated in the jar overnight.' }]
    const base = renderFactsOnlyBlock(its)
    expect(renderFactsOnlyBlock(its, [], [], {})).toBe(base)
    const planned = renderFactsOnlyBlock(its, [], [], { planned: true })
    for (const gone of ['LENGTH:', '"link"', 'about 8 words', 'at least 2 hook options']) expect(planned).not.toContain(gone)
    expect(planned).toContain('A hook is never a line about who she is or who she talks to.')
    expect(planned).toContain('Keep her numbers and names exact.')
    const loop = { answers: [{ key: 'q1', text: 'I sold forty jars at the first market.' }], pillars: ['skin care'], profile: 'standard' as const }
    expect(renderWriterLoop({ ...loop, noStructure: false })).toBe(renderWriterLoop(loop))
    expect(renderWriterLoop({ ...loop, answers: [], noStructure: true })).not.toMatch(/THE HOUSE STRUCTURE|Use every answer above/)
  })
  it('relevantItems is unchanged when the angle is absent', () => {
    const items: WriterItem[] = [
      { ref: 'F1', id: 'a', origin: 'her_story', layer: 'fact', text: 'My first batch separated in the jar overnight, and I threw out forty jars before I got the emulsion right.' },
      { ref: 'N', id: 'note', origin: 'her_answer', layer: 'fact', text: 'the batch I had to throw out' },
    ]
    const req = { note: 'the batch I had to throw out' }
    expect(relevantItems({ ...req, angle: null }, items)).toEqual(relevantItems(req, items))
  })
})
