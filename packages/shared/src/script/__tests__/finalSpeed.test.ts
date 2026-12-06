// Final path, time budget (1 Dec): two proof runs lost 7 of 12 requests to the
// gateway's 150-second limit. The model calls after the writing call (rewrites
// of single lines, reads of the script) are not made on the final path; the
// single check alone has to catch what they used to repair. These tests run
// the check on RAW writer output: no repair call has touched it.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { writerItems, pieceQuestion, scriptThin } from '../factsOnly'
import { buildLedger } from '../inventionGate'
import { STORY_KINDS } from '../storyRotation'
import { buildBeatPlan, checkAgainstPlan, selectStories, storyRowsOf, finalGapStep, finalModelCall, finalScriptThin, FINAL_SKIPPED_CALLS, REQUEST_LIMIT_MS, BUDGET_RESERVE_MS } from '../finalWriter'
const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')

const FIX = JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')) as { creators: Array<{ key: string; stories: Array<{ kind: string; text: string }>; products: Array<{ key: string; name: string; offer?: string; facts: Array<{ field: string; value: string }> }> }>; requests: Array<{ creator: string; note: string; product?: string; goal: string }> }
function world(n: number, budget = { words: 140, min: 119, max: 154 }) {
  const req = FIX.requests[n]!
  const c = FIX.creators.find((x) => x.key === req.creator)!
  const rows = c.stories.map((s, i) => ({ id: `${c.key}-s${i}`, kind: s.kind, text: s.text }))
  const products = c.products.map((p) => ({ id: p.key, name: p.name, offer: p.offer ?? '', knowledge: p.facts.map((f) => ({ field: f.field, value: f.value })) }))
  const product = req.product ? { id: req.product, name: c.products.find((p) => p.key === req.product)!.name } : null
  const ledger = buildLedger({ knowledge: rows, answers: {}, note: req.note, products, targetProductId: product?.id ?? null, offer: product ? c.products.find((p) => p.key === req.product)!.offer ?? '' : '', now: Date.now() } as never)
  const items = writerItems(ledger)
  const sel = selectStories(storyRowsOf(rows, STORY_KINDS), req.note, { product })
  const plan = buildBeatPlan(items, { sel, note: req.note, product, budget })
  const check = (lines: string[]) => checkAgainstPlan(lines.map((line, i) => ({ section: i === 0 ? 'Hook' : 'Body', line })), plan, items, { targetProductId: product?.id ?? null, products: c.products.map((p) => ({ id: p.key, name: p.name })) })
  return { req, rows, items, ledger, sel, plan, check, fo: { note: req.note, goal: req.goal, product } }
}
const said = (r: { beats: Array<{ line?: unknown }> }) => r.beats.map((b) => String(b.line ?? '')).join(' ')

describe('which model calls the final path makes', () => {
  it('never the rewrites of single lines or the reads of the script, at any point in the request', () => {
    for (const step of ['entitlement_repair', 'number_leak', 'reference_overlap', 'product_too_early', 'personal_use', 'voice', 'voice_card', 'voice_rhythm', 'role_claim', 'advisory_read', 'repetition_read', 'self_review']) {
      expect(FINAL_SKIPPED_CALLS.has(step), step).toBe(true)
      expect(finalModelCall(step, 0)).toEqual({ allowed: false, reason: 'final_path' })
      expect(finalModelCall(step, 149_000)).toEqual({ allowed: false, reason: 'final_path' })
    }
  })
  it('any other optional call only with 60 seconds or more left before the 150-second limit', () => {
    expect(REQUEST_LIMIT_MS - BUDGET_RESERVE_MS).toBe(90_000)
    expect(finalModelCall('plan_b_polish', 60_000)).toEqual({ allowed: true })
    expect(finalModelCall('plan_b_polish', 90_000)).toEqual({ allowed: true })
    expect(finalModelCall('plan_b_polish', 90_001)).toEqual({ allowed: false, reason: 'time_budget' })
    // final-proof-5, request 40: a read began 94 seconds in and ran 54 seconds.
    expect(finalModelCall('anything_new', 93_871)).toEqual({ allowed: false, reason: 'time_budget' })
  })
  it('the two reads of the finished script cannot run on the final path: each model call on the edge sits behind its skip', () => {
    // final-proof-5: the repeated-substance read was listed as skipped but its call site was not wired; it ran on every request.
    const reads: Array<[string, string]> = [
      ["'You are reading one short-form video script for a creator who wrote it. '", "optionalPassTime('advisory_read')"],
      ["'You are reading one short-form video script for repeated substance. Report every '", "!fwCallSkipped('repetition_read')"],
    ]
    for (const [prompt, guard] of reads) {
      expect(EDGE.split(prompt)).toHaveLength(2)
      const at = EDGE.indexOf(prompt)
      const g = EDGE.lastIndexOf(guard, at)
      expect(g, guard).toBeGreaterThan(-1)
      // The guard opens the block the call is in: nothing closes that block between them.
      const between = EDGE.slice(g, at)
      const depth = [...between].reduce((d, ch) => (ch === '{' ? d + 1 : ch === '}' ? d - 1 : d), 0)
      expect(depth, guard).toBeGreaterThan(0)
      expect(at - g).toBeLessThan(9000)
    }
    // No third read of the finished script exists without a skip.
    expect(EDGE.match(/'You are reading one short-form video script for /g)).toHaveLength(2)
    // optionalPassTime asks the final-path skip first, before anything else.
    expect(EDGE).toContain("const optionalPassTime = (step: string): boolean => {\n    if (fwCallSkipped(step)) return false")
    for (const step of ['advisory_read', 'repetition_read']) expect(finalModelCall(step, 0).allowed).toBe(false)
  })
})

describe('the thin bar of the final path: spoken sentences, not lines', () => {
  const two = [
    { section: 'Hook', line: 'My first batch separated in the jar overnight, and I threw all of it out. I had skipped the stability test because I was in a hurry to launch.' },
    { section: 'Body', line: 'Now every batch sits for two weeks before I sell a single jar. A customer told me her skin stopped stinging after a week. That is why I only make small batches.' },
  ]
  it('request 4 of final-proof-5: 63 words in 2 lines ships', () => {
    const t = finalScriptThin(two)
    expect(t.lines).toBe(2)
    expect(t.words).toBeGreaterThanOrEqual(40)
    expect(t.sentences).toBeGreaterThanOrEqual(3)
    expect(t.thin).toBe(false)
    // The old path still counts lines: unchanged.
    expect(scriptThin(two).thin).toBe(true)
  })
  it('under 40 words, or under 3 sentences, is thin', () => {
    expect(finalScriptThin([{ line: 'It separated overnight.' }, { line: 'I threw it out.' }, { line: 'Now every batch waits two weeks.' }]).thin).toBe(true) // 3 sentences, 13 words
    const long2 = [{ line: 'My first batch separated in the jar overnight because I had skipped the stability test in a hurry to launch before the spring market and nobody had warned me about it at all.' }, { line: 'Now every single batch sits on the shelf for two full weeks before I let anyone buy even one jar of it.' }]
    const t = finalScriptThin(long2)
    expect(t.words).toBeGreaterThanOrEqual(40)
    expect(t.sentences).toBe(2)
    expect(t.thin).toBe(true)
    // A link or a bare viewer ask is still not content.
    expect(finalScriptThin([{ line: 'Follow for more.' }, { line: 'Link in bio.' }, { line: 'https://example.com' }]).thin).toBe(true)
  })
})

describe('with no repair call: the single check alone, on raw writer output', () => {
  it('an unsupported personal claim, a borrowed number, a role she never stated and an early product pitch never ship', () => {
    const w = world(6)
    const lead = w.plan.beats.filter((b) => b.role === 'lead').map((b) => b.text)
    const r = w.check([
      lead[0]!,
      'I trained as a cosmetic chemist for six years before any of this.', // what the entitlement rewrite used to soften
      'Studies show 73 percent of batches fail for this reason.', // a number from nowhere
      'As the founder of a clinic, I see this every single day.', // a role she never stated
      'Melt Balm fixes all of this in one step.', // a product in a script about no product
    ])
    expect(said(r)).not.toMatch(/cosmetic chemist|73 percent|founder of a clinic|Melt Balm/)
    for (const l of r.record.lines.filter((x) => x.kept)) expect(l.source !== null || ['viewer_question', 'connecting', 'cta_on_file'].includes(l.why)).toBe(true)
  })
  it('the script is still complete: the lead story is whole and the length comes from her planned beats', () => {
    for (const n of [5, 6, 8, 10, 16, 18]) {
      const w = world(n)
      // The worst raw draft: one invented line and nothing else.
      const r = w.check(['Everything changed the day a famous editor called me about my work.'])
      const text = said(r)
      expect(text).not.toMatch(/famous editor/)
      for (const b of w.plan.beats.filter((x) => x.must)) expect(text, `request ${n}`).toContain(b.text)
      expect(scriptThin(r.beats).thin, `request ${n}`).toBe(false)
      // Length comes back from her planned beats (a beat that would overshoot the budget is left out).
      expect(r.record.words, `request ${n}`).toBeGreaterThanOrEqual(Math.round(Math.min(w.plan.words, w.plan.budget.min) * 0.75))
      // Never padded: the floor is what her planned beats hold.
      expect(r.record.words, `request ${n}`).toBeGreaterThanOrEqual(Math.min(60, Math.round(w.plan.words * 0.9)))
      const planTexts = new Set(w.plan.beats.map((b) => b.text))
      for (const l of r.record.lines.filter((x) => x.kept)) expect(planTexts.has(l.line), l.line).toBe(true)
    }
  })
  it('a draft the model voiced faithfully is kept as written (nothing needed repairing)', () => {
    const w = world(16)
    const r = w.check(w.plan.beats.map((b) => b.text))
    expect(r.record.cut).toBe(0)
    expect(r.record.replaced).toBe(0)
  })
})

describe('never-repeat compares what is asked, not the quoted story (final-proof-3, request 18)', () => {
  const story = { id: 's1', text: 'My first kiln load came out with every mug glued to the shelf because I glazed the bottoms.' }
  const first = pieceQuestion(story, {})!
  it('the old comparison blocks every second question about a story; the asking part does not', () => {
    expect(first.key).toBe('mn:fo:piece:s1:feeling')
    const asked = { askedKeys: [first.key], askedTexts: [first.question] }
    const next = pieceQuestion(story, { ...asked, askPartOnly: true })!
    expect(next).not.toBeNull()
    expect(next.key).not.toBe(first.key)
    expect(next.key).toMatch(/^mn:fo:piece:s1:/)
  })
  it('the same thing is never asked twice about the same story, even under a different key', () => {
    const again = pieceQuestion(story, { askedTexts: [first.question], askPartOnly: true })
    expect(again?.key).not.toBe(first.key)
  })
  it('the same piece may be asked about a DIFFERENT story', () => {
    const other = { id: 's2', text: 'A buyer at a craft fair picked up a mug and asked why the bottom was bare.' }
    const q = pieceQuestion(other, { askedKeys: [first.key], askedTexts: [first.question], askPartOnly: true })!
    expect(q.key).toBe('mn:fo:piece:s2:feeling')
  })
  it('through the edge step: request 18 gets its question although request 16 asked about the same story', () => {
    const w = world(18)
    const rows = w.rows.map((r) => ({ ...r, basis: 'stated' }))
    const step = (history: Array<{ slot_id: string; outcome: string; wording: string }>, closed: string[] = []) => finalGapStep({ req: w.fo, knowledgeRows: rows, savedRows: rows.map((r) => ({ id: r.id, text: r.text, source_ref: null })), history, closedKeys: closed, items: w.items, ledger: w.ledger, storyKinds: STORY_KINDS })
    const a = step([])
    // Enough material writes with no question (the tiers, owner 4 Dec). When it asks, the next round never repeats the key.
    if (a.plan.action !== 'ask') { expect(a.plan.action).toBe('write'); return }
    const q1 = a.plan.questions[0]!
    const b = step([{ slot_id: q1.key, outcome: 'answered', wording: q1.question }], [q1.key])
    if (b.plan.action === 'ask') for (const q of b.plan.questions) expect(q.key).not.toBe(q1.key)
  })
})
