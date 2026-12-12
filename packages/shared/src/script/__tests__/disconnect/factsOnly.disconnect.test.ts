// FACTS_ONLY_WRITER disconnect (default OFF): every new branch on the edge and
// in the worker is behind the flag, and the worker runs the trace pass last.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
const EDGE = readFileSync(new URL('../../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const WORKER = readFileSync(new URL('../../../../../../worker/src/jobs/inventionRecheck.ts', import.meta.url), 'utf8')

describe('FACTS_ONLY_WRITER wiring', () => {
  it('ONE FLOW (owner, 10 Dec): the facts-only path is on for every account, with no switch', () => {
    expect(EDGE).not.toMatch(/\bfactsOnlyNow\b/)
    expect(EDGE).not.toContain("Deno.env.get('FACTS_ONLY_WRITER')")
  })
  it('the facts-only steps run with no switch', () => {
    for (const needle of [
      'return factsOnlyKeepsRow(row as never, excludedIds)',
      'const factsOnlyAll = !chosenRows',
      "if ((step === 'late_extend' || step === 'extension' || step === 'payoff_repair')) {",
    ]) expect(EDGE).toContain(needle)
  })
  it('her gap answers are saved first, before the gap check reads what is closed', () => {
    const save = EDGE.indexOf("const r = await storeAngleAnswer(admin, user, { key, piece: kind === 'story' ? 'story' : kind, answer: v }, pidQ, { topicKey: key }")
    const check = EDGE.indexOf('const closedKeys = closedKeysFrom(')
    const decide = EDGE.indexOf('const d = dFinal ?? planAskFirst(')
    expect(save).toBeGreaterThan(0)
    expect(save).toBeLessThan(check)
    expect(check).toBeLessThan(decide)
    // Saved once only: not again after the build.
    expect(EDGE.match(/\{ topicKey: key \}, \{ voiceId/g)).toHaveLength(1)
  })
  it('the schema gains layer_tag and source_ids only when the facts-only block is in the brief, reset every request', () => {
    expect(EDGE).toContain('const schema = schema0 === blueprintSchema && factsOnlySchemaOn ? blueprintSchemaFactsOnly : schema0')
    expect(EDGE).toContain("factsOnlySchemaOn = factsOnlyBlock !== ''")
    expect(EDGE).toMatch(/setUrlSafeSplitting\(true\)\n  factsOnlySchemaOn = false/)
  })
  it('both worker enqueues carry the facts-only extras, empty when off', () => {
    expect(EDGE.match(/Object\.assign\((?:inventionRecheck|rescueRecheck)\.ledger, factsOnlyGateExtras\(\)\)/g)).toHaveLength(2)
    expect(EDGE).toContain('const factsOnlyGateExtras = (): Record<string, unknown> => ({ word_budget: undefined, facts_only: true,')
  })
  it('Panel 14 wiring: the older panel-only story stop is gone (the gap layer asks); a rescued script carries the cleanup flag', () => {
    expect(EDGE).not.toContain("feature: 'needs_story_ask'")
    expect(EDGE).toMatch(/Object\.assign\(rescueRecheck\.ledger, factsOnlyGateExtras\(\)\)\n[\s\S]{0,200}rescueRecheck\.ledger\.script_cleanup_v1 = true/)
  })
  it('the worker runs the trace pass last, only when the job says facts_only', () => {
    expect(WORKER).toContain("if (extra.facts_only !== true || !Array.isArray(bp.script)) return")
    // Off the final path the trace pass is last; on it (owner, 10 Dec rule 4) the final check runs first and the clean-up passes after it.
    expect(WORKER.match(/applyScriptCleanupV1\(bp, extra, ledger, products, generationId\)\n\s*applyFactsOnly\(bp, extra, ledger, generationId, products, target, approved\)/g)).toHaveLength(1)
    expect(WORKER.match(/applyPasses\(bp, extra, ledger, generationId, products, target, approved\)/g)).toHaveLength(2)
  })
  it('Panel 14 fixes: target product, strict hook, hooks traced and the cleanup run on the edge and in the worker', () => {
    for (const src of [EDGE, WORKER]) {
      expect(src).toContain('traceAndCut(')
      expect(src).toMatch(/strictHook: true/)
      expect(src).toMatch(/targetProductId: (?:foTarget|target), products(?:: foProducts(?:, profileTexts: foProfileTexts, priorLines: foPriorLines)?)? \}/)
      expect(src).toContain('const pol = polishFactsOnly(r.beats as Array<Record<string, unknown> & { line?: unknown }>)')
      expect(src).toContain('traceHooks((')
    }
  })
  it('Panel 14 fixes on the edge sit inside the facts-only block: rotation, repeated openings, thin stop', () => {
    const block = EDGE.slice(EDGE.indexOf("      const bpo = blueprint as Record<string, unknown>\n      let offRequest = false"), EDGE.indexOf("traceBeats('shipped',"))
    expect(block).toContain('dropRepeatedOpening(')
    expect(block).toContain('suppliedKnowledgeIds = suppliedKnowledgeIds.filter((id) => usedIds.has(id))')
    expect(block).toContain("const fc = finalCheck(")
    expect(block).toContain("await refundOnce('facts_only_thin')")
    expect(block).toMatch(/code: 'NEEDS_STORY', check_status: 'needs_answers', facts_only: true, thin: true/)
    // The final writer's story choice (fwSel) leads; the older resting set never applied on the final path.
    expect(EDGE).toMatch(/const foNamed = !chosenRows\n\s*\? \(fwSel\.lead \? \{ id: fwSel\.lead, fit: 0 \} : null\)\n\s*: null/)
    expect(WORKER).toContain('thin_after_worker')
    // compare-1 follow-up: profile notes and her last 3 scripts reach the edge trace.
    expect(EDGE).toContain('const foPriorLines = priorScripts.slice(0, 3)')
    expect(EDGE).toContain('const prior = priorScripts.map((sc) => openingOf(sc)).filter(Boolean)')
  })
})
