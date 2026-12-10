// FINAL_WRITER disconnect (default OFF). The old path is unchanged for every
// account that is not a test account, and for test accounts with the flag off:
//  1. the switch needs the env value 'on' AND trialOn (test/panel accounts);
//  2. every final-writer difference on the edge reads `finalNow()`; this test
//     lists each use, so a new unguarded branch fails here;
//  3. the shared functions the old paths call behave the same when the final
//     writer's optional inputs (angle, supportId) are absent.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { finalWriterOn, writerOldAllowed } from '../../finalWriter'
import { factsOnlyWriterOn, finalCheck, relevantItems, planAskFirst, renderFactsOnlyBlock, type WriterItem } from '../../factsOnly'
import { renderWriterLoop } from '../../planner/writerLoop'
const EDGE = readFileSync(new URL('../../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const WORKER = readFileSync(new URL('../../../../../../worker/src/jobs/inventionRecheck.ts', import.meta.url), 'utf8')

describe('FINAL_WRITER: the old path is untouched when it is off', () => {
  it('a real creator (not a test account) never gets it unless the env says exactly all', () => {
    for (const flag of ['on', 'ON', 'true', '1', ' on ', 'ALL', 'All', 'everyone', undefined, null, '']) expect(finalWriterOn(flag, false)).toBe(false)
    // …and with it off, the facts-only switch is exactly what it was.
    expect(factsOnlyWriterOn('on', false)).toBe(false)
    expect(factsOnlyWriterOn(undefined, true)).toBe(false)
  })
  it('the edge reads the switch only through finalWriterOn, with trialOn', () => {
    expect(EDGE).toContain("const finalNow = (): boolean => finalWriterOn(Deno.env.get('FINAL_WRITER'), trialOn) && !writerOld()")
    expect(EDGE).toContain("const factsOnlyNow = (): boolean => finalNow() || (factsOnlyWriterOn(Deno.env.get('FACTS_ONLY_WRITER'), trialOn) && !writerOld())")
    expect(EDGE).toContain("const writerOld = (): boolean => writerOldAllowed(Deno.env.get('FINAL_WRITER'), trialOn, (body as { writer?: unknown }).writer)")
    // Read twice: the switch and the rollback. trialOn itself never reads it, so 'all' turns on no other trial-only feature.
    expect(EDGE.match(/Deno\.env\.get\('FINAL_WRITER'\)/g)).toHaveLength(2)
    expect(EDGE).not.toMatch(/trialOn\s*=[^=][^\n]*FINAL_WRITER/)
  })
  it('every final-writer branch on the edge is behind finalNow(): the full list', () => {
    const uses = [
      // Billing rule (one charge per request; nothing under the thin bar).
      "  const requestFp = finalNow() ? requestFingerprint(body as Record<string, unknown>) : null",
      "        if (finalNow() && rescuedBp && typeof rescuedBp === 'object') {",
      "{ topicKey: key }, finalNow() ? { voiceId: (voice as { id?: string } | null)?.id ?? null } : undefined)",
      "          if (finalNow()) countSave(r)",
      "      if (finalNow() && qualityProfile()) {",
      "savedRows, finalNow() ? { now: Date.now() } : undefined)",
      "      // asked, so the retry asks them for real.\n      if (finalNow()) {",
      "        await recordShownFinal(admin, d.questions.map((q) => ({ owner_id: user.id",
      "    if (qualityProfile() && !finalNow()) {",
      "        if (q && finalNow()) await recordShownFinal(admin, [{",
      "    if (finalNow() && !isShadowRun && (gen as { id?: unknown } | null)?.id) {",
      "    return json(finalNow() && !isShadowRun ? { ...(gen as Record<string, unknown>), final_writer: true } : gen)",
      "const retryQs = finalNow() ? ((d as { retry?: FoQuestion[] }).retry ?? []) : []",
      "finalNow() && fwPicture ? angleWords(fwPicture, String(reference_note ?? '')).join(' ') : angleRequestText(body.angle)",
      "const factsOnlyNow = (): boolean => finalNow() || (factsOnlyWriterOn(",
      "...(finalNow() ? { final_writer: true, facts_only_support: fwSel.support, final_plan: fwPlan, final_rested: fwRested, final_openings: fwOpenings, final_required: fwRequired, request_note: String(reference_note ?? ''), measure_only: true } : {})",
      // Prompt cleanup: ONE read of the switch for every old-brief rule left out of the writing call
      // (system prompt, creator DNA, hook rule, writer loop, facts-only block, reference block).
      // Everything else reads `fwClean` / `oldBrief(...)`, never the switch again.
      'const fwClean = finalNow()\n',
      'if (finalNow() && fwPlan) {\n        // FINAL_WRITER: ONE check.',
      '    if (finalNow()) {\n      fwSkip = skip; fwAnsweredHere = answeredHere\n      const angleRaw',
      '    if (finalNow() && !chosenRows && !fwGapPlan) {\n      const rowsF',
      '? finalNow() ? (fwSel.lead ? { id: fwSel.lead, fit: 0 } : null)',
      'if (finalNow() && !chosenRows) foChosenStoryId = fwSel.lead',
      'const foRestingAll = factsOnlyNow() && !finalNow() && !chosenRows ? restingStoryIds(',
      'if (foNamed?.id && !finalNow()) {',
      // Quality round: the plan is built before the writer's block; both branches hang off this one read of the switch.
      '        if (finalNow()) {\n          // The beat plan',
      'const fwSelShown = finalNow() && fwPlan ?',
      // Prompt cleanup: `planned` drops the block's own length, "link", copy-limit and hook-count lines.
      'factsOnlyBlock = renderFactsOnlyBlock(finalNow() ? emphasise(foItems, fwSelShown, { targetProductId: fwPlan?.product ?? pid }) : foItems, foStyle, foBackground, fwClean ? { planned: true } : {})',
      '        if (finalNow() && !!fwPlan) {\n          const ansF',
      // Prompt cleanup: the "Produce the full shootable blueprint" list and the reply format, only with a beat plan in the brief.
      'const fwOn = finalNow() && !!fwPlan\n    finalSchemaOn = fwOn && factsOnlySchemaOn',
      '    if (!finalNow()) return false\n    const v = finalModelCall(step, Date.now() - reqStartedAt)',
      'const steps = finalNow() ? finalNextSteps(foReq, fwLead, foItemsGap, fwGapWords) : thinNextSteps(',
      // Lane A (4 Dec): a non-answer is never saved; every stop carries its reason; the thin stop asks once.
      'if (finalNow() && metaInstruction(v)) {',
      'const foMetaHere = finalNow() && foAnsHere.some(',
      'const answeredHere = finalNow() ? foAnsHere.some(([, v]) => !metaInstruction(v)) : foAnsHere.length > 0',
      "const stopLog = finalNow() ? { event: 'final_stop', where: 'gap',",
      // Owner, 8 Dec: the after-check ask (off request, under the length floor, lead reused, a repeat), final path only.
      'const fwAsk = finalNow() && !isShadowRun ? finalAfterCheckAsk({',
      'const fwThinQ = finalNow() && fwAsk ? finalAfterCheckQuestion(fwAsk, foReqT,',
      'const fwNoAsk = finalNow() && !isShadowRun && !fwAsk ? finalNoAskStop({',
      'if (finalNow() && fwNoAsk) {',
      // Owner, 9 Dec: questions → directions → write (both steps free, final path only).
      'const fwStep = finalNow() ? flowStepOf(body as { flow_step?: unknown; angle?: unknown }) : null',
      "if (finalNow() && fwStep === 'directions') {",
      "if (finalNow() && fwStep === 'questions' && d.action === 'write') {",
      "...(finalNow() && fwStep === 'questions' ? { flow_step: 'questions' } : {}) }",
      "finalNow() && fwStep === 'questions' ? 200 : 409)",
      "if (finalNow() && fwAsk) console.log(JSON.stringify({ event: 'final_after_check_ask',",
      'const fwThinSteps = finalNow() ? finalNextSteps(foReqT,',
      "if (finalNow()) console.log(JSON.stringify({ event: 'final_stop', where: 'after_check',",
      ': finalNow() ? finalStopBody(fwThinSteps, { thin: true, reason: fwThinReason }) : thinStopBody(thinNextSteps(foReqT), true), 409)',
      'const optional = finalNow() ? null : foGapCtx?.optional',
      'const q = finalNow() ? fwThinQ : thinQ && questionRulesOk(thinQ, foReqT, qctx) ? thinQ : null',
      'supportId: finalNow() ? fwSel.support : null',
      'const thin0 = finalNow() ? finalScriptThin(bpo.script as Array<{ line?: unknown }>) : thinOld',
      // Phase 2 (plan once, ask up to 3, never a dead end): every real answer is hers to say; the stop says what is missing;
      // the question carries its count; a short script is delivered with a note instead of a stop.
      '(finalNow() ? /^mn:fo:/.test(k) && !metaInstruction(v) : /^mn:fo:(?:piece|story):/.test(k))',
      'const stopMissing = finalNow() ? (',
      '...(finalNow() ? { asked_so_far: fwAskedHere + d.questions.length, max_questions: 3, final_writer: true } : {})',
      'const thin = offRequest && !(finalNow() && thin0.words > 0) ? { ...thin0, thin: true } : thin0',
      'if (finalNow() && offRequest && thin0.words > 0 && !fwMissing.length) {',
      'if ((thin.thin || (finalNow() && !!fwThinQ)) && !isShadowRun && (!finalNow() || !!fwThinQ || thin.words === 0 || thin.thin)) {',
      // (its second use: the final path stops for an after-check question even when the script is over the thin bar)
      '(thin.thin || (finalNow() && !!fwThinQ))',
      ": finalNow() && fwAsk && fwAsk !== 'thin' ? fwAsk : offRequest ? 'request_unanswered' : 'thin_after_check'",
      "...(finalNow() ? { can_skip: true, skip_label: 'Skip and write now', asked_so_far: fwAskedHere + 1, max_questions: 3, final_writer: true } : {})",
      '      if (finalNow() && !isShadowRun) {\n        if (thin.thin && !fwShort) {',
      // The 12: her number never changes on the final path (the old path still renumbers).
      '{ keepOrdinals: finalNow() })',
      // Owner, 10 Dec (rule 4): on the final path the panel pass and cleanup v1 wait until after the final check.
      'const fwCleanLater = factsOnlyNow() && finalNow() && !!fwPlan',
    ]
    for (const u of uses) expect(EDGE, u).toContain(u)
    // No use outside the list (the definition line is not a call).
    expect(EDGE.match(/finalNow\(\)/g)).toHaveLength(uses.length)
    // The only state the final writer sets outside those branches is inert when off.
    expect(EDGE).toContain('        fwRegenerate = true\n')
    for (const name of ['fwSel', 'fwFlow', 'fwFrom', 'fwRegenerate', 'fwPlan', 'fwRested', 'fwRecentLeads', 'fwGapWords', 'fwLead', 'fwRecentLines', 'fwSkip', 'fwAnsweredHere', 'fwAskedKeys', 'fwGapPlan', 'fwAllowRepeats', 'fwAskedHere', 'fwShort', 'fwMissing', 'fwOffTopic', 'fwLeads3', 'fwFormat', 'fwAsk']) {
      for (const m of EDGE.matchAll(new RegExp(`^.*\\b${name}\\b.*$`, 'gm'))) {
        const line = m[0]
        const declared = /^\s*let fw/.test(line) || line.includes('fwRegenerate = true')
        // `fwOn` is finalNow() && !!fwPlan (its one definition is in the list above).
        const guarded = /finalNow\(\)|\bfwOn\b/.test(line) || insideFinalBlock(m.index ?? 0)
        expect(declared || guarded, line.trim().slice(0, 120)).toBe(true)
      }
    }
  })
  it('the edge question step is the shared finalGapStep, given every saved row and the question history as read', () => {
    expect(EDGE).toContain('const gs = finalGapStep({ qe: qeIn, recentLeads: fwRecentLeads, budget: { words: bandG.budget, min: bandG.min, max: bandG.max }, req: { ...foReq, angle: angleGist || null }, knowledgeRows: knowledgeRows as Array<Record<string, unknown>>, savedRows, history: histRows, products: ')
    expect(EDGE).toContain('.filter((p) => p.id && p.name.trim()), closedKeys, items: foItemsGap, ledger: gapLedger,')
    // The edge no longer assembles the step itself.
    expect(EDGE).not.toContain('planFinal(')
  })
  it('the worker never restores the server script unchecked on the final path', () => {
    const block = WORKER.slice(WORKER.indexOf('const plan = extra.final_writer === true'), WORKER.indexOf("const r = traceAndCut(bp.script"))
    expect(block).toContain('const ckS = checkAgainstPlan(approved.script as Array<Record<string, unknown>>, plan, items, ckOpts)')
    expect(block).not.toContain('JSON.parse(JSON.stringify(approved')
  })
  it("the per-request writer setting: test accounts (or anyone while FINAL_WRITER=all), and it can only turn the new writers OFF", () => {
    // Read only through writerOldAllowed: trialOn, or the flag 'all'. Off/on keeps a real creator's body from changing the writer.
    expect(EDGE).toContain("const writerOld = (): boolean => writerOldAllowed(Deno.env.get('FINAL_WRITER'), trialOn, (body as { writer?: unknown }).writer)")
    expect(EDGE.match(/\(body as \{ writer\?: unknown \}\)\.writer/g)).toHaveLength(1)
    // It appears only as `&& !writerOld()` on the two switches: it narrows them, never widens.
    expect(EDGE.match(/writerOld\(\)/g)).toHaveLength(2)
    expect(EDGE.match(/&& !writerOld\(\)/g)).toHaveLength(2)
    // No value turns a writer ON: the switches still need their env flag and trialOn.
    expect(finalWriterOn(undefined, true)).toBe(false)
    expect(finalWriterOn('on', false)).toBe(false)
  })
  it('final path: the line-rewrite and script-read model calls are not made, and every skip is recorded', () => {
    // One switch decides; off the final path it never skips anything.
    expect(EDGE).toMatch(/const fwCallSkipped = \(step: string\): boolean => \{\n    if \(!finalNow\(\)\) return false/)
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
    // The single check itself is never behind the budget or an optional pass.
    const block = EDGE.slice(EDGE.indexOf('if (finalNow() && fwPlan) {'), EDGE.indexOf('      } else {\n        let foPolish: unknown = null'))
    expect(block).toContain('checkAgainstPlan(')
    expect(block).not.toMatch(/optionalPassTime|fwCallSkipped/)
  })
  it('the worker only reads the support story from the job; absent, the check is unchanged', () => {
    // The final writer's check and its 'checked' status run only when the job says final_writer.
    expect(WORKER).toContain("const plan = extra.final_writer === true ? rec(extra.final_plan) as unknown as BeatPlan : null")
    expect(WORKER).toContain("const finalChecked = extra.final_writer === true && ")
    // The third: the pass order (owner, 10 Dec rule 4: on the final path the clean-up runs after the check).
    expect(WORKER.match(/final_writer === true/g)).toHaveLength(3)
    expect(WORKER).toContain("if (extra.final_writer === true) {\n    applyFactsOnly(")
    expect(WORKER).toContain("supportId: typeof extra.facts_only_support === 'string' ? extra.facts_only_support : null")
  })
  it('on the final path the model gate only measures (a log): it never rewrites', () => {
    expect(EDGE).toContain("final_plan: fwPlan, final_rested: fwRested, final_openings: fwOpenings, final_required: fwRequired, request_note: String(reference_note ?? ''), measure_only: true }")
    // Spread after the gate's own extras on both enqueues, so it wins.
    expect(EDGE.match(/Object\.assign\((?:inventionRecheck|rescueRecheck)\.ledger, factsOnlyGateExtras\(\)\)/g)).toHaveLength(2)
  })
  it('on the final path there is one check: no trace pass, no second final check, no assembly', () => {
    const block = EDGE.slice(EDGE.indexOf('if (finalNow() && fwPlan) {'), EDGE.indexOf('      } else {\n        let foPolish: unknown = null'))
    expect(block.length).toBeGreaterThan(500)
    expect(block).toContain('checkAgainstPlan(')
    for (const gone of ['traceAndCut(', 'finalCheck(', 'assembleFromMaterial(', 'traceHooks(']) expect(block).not.toContain(gone)
  })
  it('prompt cleanup: the old-brief rules leave the writing call only on the final path', () => {
    // One read of the switch, after the body is parsed; `oldBrief(x)` is x when it is off.
    expect(EDGE).toContain("  const fwClean = finalNow()\n  const oldBrief = (s: string): string => (fwClean ? '' : s)\n")
    expect(EDGE.match(/\bconst fwClean\b/g)).toHaveLength(1)
    expect(EDGE.match(/\bconst fwOn\b/g)).toHaveLength(1)
    // The system prompt: SYSTEM is never edited; the cuts are applied to the writer's copy, final path only.
    expect(EDGE).toContain('const writerSystem = fwClean ? finalWriterSystem(writerSystemOld) : writerSystemOld')
    expect(EDGE.match(/finalWriterSystem\(/g)).toHaveLength(2) // the definition and that one call
    expect(EDGE.match(/FINAL_SYSTEM_CUTS/g)).toHaveLength(2) // the list and the helper's loop
    // The reply format: the final schema is chosen only when the module value is set, and it is set only from fwOn (reset per request).
    expect(EDGE).toContain('const schemaSent = schema === blueprintSchemaFactsOnly && finalSchemaOn ? blueprintSchemaFinal : schema\n')
    expect(EDGE.match(/blueprintSchemaFinal\b/g)).toHaveLength(3) // built, recognised as a blueprint schema, chosen on that one line
    expect(EDGE.match(/finalSchemaOn = /g)).toHaveLength(3) // declared false, reset false, set from fwOn
    expect(EDGE).toContain('  factsOnlySchemaOn = false\n  finalSchemaOn = false\n')
    // The shared renderers are unchanged without the final-only options.
    const its: WriterItem[] = [{ ref: 'F1', id: 'a', origin: 'her_story', layer: 'fact', text: 'My first batch separated in the jar overnight.' }]
    const base = renderFactsOnlyBlock(its)
    expect(renderFactsOnlyBlock(its, [], [], {})).toBe(base)
    for (const kept of ['LENGTH: at least 6 script beats', '- "link": ties to another', 'Do not copy more than about 8 words', 'Give at least 2 hook options']) expect(base).toContain(kept)
    const planned = renderFactsOnlyBlock(its, [], [], { planned: true })
    for (const gone of ['LENGTH:', '"link"', 'about 8 words', 'at least 2 hook options']) expect(planned).not.toContain(gone)
    expect(planned).toContain('A hook is never a line about who she is or who she talks to.')
    expect(planned).toContain('Keep her numbers and names exact.')
    const loop = { answers: [{ key: 'q1', text: 'I sold forty jars at the first market.' }], pillars: ['skin care'], profile: 'standard' as const }
    expect(renderWriterLoop({ ...loop, noStructure: false })).toBe(renderWriterLoop(loop))
    expect(renderWriterLoop(loop)).toContain('THE HOUSE STRUCTURE')
    expect(renderWriterLoop({ ...loop, answers: [], noStructure: true })).not.toMatch(/THE HOUSE STRUCTURE|Use every answer above/)
  })
  it('the shared functions are unchanged when the final-writer inputs are absent', () => {
    const items: WriterItem[] = [
      { ref: 'F1', id: 'a', origin: 'her_story', layer: 'fact', text: 'My first batch separated in the jar overnight, and I threw out forty jars before I got the emulsion right.' },
      { ref: 'F2', id: 'b', origin: 'her_story', layer: 'fact', text: 'Before Calm Cream, I patch-tested each new version on my inner arm for three days and kept a simple chart of any redness.' },
      { ref: 'N', id: 'note', origin: 'her_answer', layer: 'fact', text: 'the batch I had to throw out' },
    ]
    const beats = [{ section: 'Hook', line: 'My first batch separated in the jar overnight.' }, { section: 'Story', line: 'I patch-tested each new version on my inner arm for three days.' }, { section: 'Payoff', line: 'I threw out forty jars before I got the emulsion right.' }]
    const base = finalCheck(beats, items, { note: 'the batch I had to throw out', centerpieceId: 'a' })
    expect(finalCheck(beats, items, { note: 'the batch I had to throw out', centerpieceId: 'a', supportId: null })).toEqual(base)
    // One story per script still holds on the old facts-only path.
    expect(base.record.lines.some((l) => l.why === 'other_story')).toBe(true)
    // With a support story named, that line stays (final writer only).
    expect(finalCheck(beats, items, { note: 'the batch I had to throw out', centerpieceId: 'a', supportId: 'b' }).record.lines.some((l) => l.why === 'other_story')).toBe(false)
    const req = { note: 'the batch I had to throw out' }
    expect(relevantItems({ ...req, angle: null }, items)).toEqual(relevantItems(req, items))
    expect(planAskFirst({ ...req, angle: undefined }, items)).toEqual(planAskFirst(req, items))
  })
})

/** True when the position sits inside one of the `if (finalNow()…) {` blocks. */
function insideFinalBlock(pos: number): boolean {
  for (const m of EDGE.matchAll(/if \(finalNow\(\)[^\n]*\{\n/g)) {
    const start = (m.index ?? 0) + m[0].length
    let depth = 1
    let i = start
    for (; i < EDGE.length && depth > 0; i++) { const c = EDGE[i]; if (c === '{') depth++; else if (c === '}') depth-- }
    if (pos >= start && pos < i) return true
  }
  return false
}
