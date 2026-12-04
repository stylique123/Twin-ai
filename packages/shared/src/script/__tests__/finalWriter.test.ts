// THE FINAL WRITER, part 1 (plumbing). The question rules are tested on the
// cases that broke them in compare-3-proof-4 (fictional panel accounts):
// request 4 (skip not honoured), 6 and 18 (a story question for a story on
// file), 16 (three questions with a fitting story), 28/29 (no story on file).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { writerItems, QUESTION_BANNED, type WriterItem } from '../factsOnly'
import { buildLedger } from '../inventionGate'
import { finalWriterOn, planFinal, selectStories, storyRowsOf, storyLikeText, emphasise, renderRequestState, saidWithoutChosen, firstStoryQuestion, GENERIC_QUESTION, finalThinStopAsks } from '../finalWriter'
import { STORY_KINDS } from '../storyRotation'

const FIX = JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')) as { creators: Array<{ key: string; stories: Array<{ kind: string; text: string }>; products: Array<{ key: string; name: string; offer?: string; facts: Array<{ field: string; value: string }> }>; answers: Record<string, string> }>; requests: Array<{ creator: string; note: string; product?: string; goal: string }> }
function setup(n: number, extraAnswers: Record<string, string> = {}) {
  const req = FIX.requests[n]!
  const c = FIX.creators.find((x) => x.key === req.creator)!
  const rows = c.stories.map((s, i) => ({ id: `${c.key}-s${i}`, kind: s.kind, text: s.text }))
  const products = c.products.map((p) => ({ id: p.key, name: p.name, offer: p.offer ?? '', knowledge: p.facts.map((f) => ({ field: f.field, value: f.value })) }))
  const product = req.product ? { id: req.product, name: c.products.find((p) => p.key === req.product)!.name } : null
  const ledger = buildLedger({ knowledge: rows, answers: extraAnswers, note: req.note, products, targetProductId: product?.id ?? null, offer: '', now: Date.now() } as never)
  const items = writerItems(ledger)
  const storyRows = storyRowsOf(rows, STORY_KINDS)
  const sel = selectStories(storyRows, req.note, { product })
  const lead = storyRows.find((r) => r.id === sel.lead) ?? null
  const fo = { note: req.note, goal: req.goal, product }
  const plan = (o: Parameters<typeof planFinal>[2] = {}) => planFinal(fo, items, { ledger, lead: lead ? { id: lead.id, text: lead.text } : null, storyTexts: storyRows.map((r) => r.text), ...o })
  return { req, rows, storyRows, items, sel, lead, fo, plan, ledger }
}
const PROOF = [4, 5, 6, 8, 10, 16, 18, 28, 29, 40]

describe('the switch', () => {
  it("is exactly 'on' and only for test accounts", () => {
    expect(finalWriterOn('on', true)).toBe(true)
    expect(finalWriterOn('on', false)).toBe(false)
    expect(finalWriterOn('true', true)).toBe(false)
    expect(finalWriterOn(undefined, true)).toBe(false)
  })
})

describe('question rules on the proof set', () => {
  it('skip is honoured on every request: no question; the thin stop asks once, and never after a skip or an answer', () => {
    for (const n of PROOF) {
      const p = setup(n).plan({ skip: true })
      expect(p.action, `request ${n}`).not.toBe('ask')
    }
    expect(finalThinStopAsks({ skip: true })).toBe(false)
    expect(finalThinStopAsks({ answeredHere: true })).toBe(false)
    expect(finalThinStopAsks()).toBe(true)
  })
  it('an answer given in this request is never followed by another question', () => {
    for (const n of PROOF) expect(setup(n).plan({ answeredHere: true }).action, `request ${n}`).not.toBe('ask')
  })
  it('1 question when a story fits, and it deepens that story (requests 5, 6, 8, 10, 16, 18)', () => {
    for (const n of [5, 6, 8, 10, 16, 18]) {
      const s = setup(n)
      expect(s.lead, `request ${n} has a lead story`).not.toBeNull()
      const p = s.plan()
      expect(p.action, `request ${n}`).toBe('ask')
      if (p.action !== 'ask') continue
      expect(p.tier).toBe('deepen')
      expect(p.questions).toHaveLength(1)
      expect(p.questions[0]!.key).toMatch(new RegExp(`^mn:fo:piece:${s.lead!.id}:`))
    }
  })
  it('no story question for a story already on file (requests 6 and 18 asked "what actually happened?")', () => {
    for (const n of PROOF) {
      const s = setup(n)
      if (!s.storyRows.length) continue
      for (const o of [{}, { closedKeys: ['x'] }]) {
        const p = s.plan(o)
        if (p.action !== 'ask') continue
        for (const q of p.questions) if (q.kind === 'story') expect(q.key, `request ${n}`).toMatch(/^mn:fo:piece:/)
      }
    }
  })
  it('up to 3 when there is little, never more', () => {
    for (const n of PROOF) {
      const p = setup(n).plan()
      if (p.action === 'ask') expect(p.questions.length, `request ${n}`).toBeLessThanOrEqual(p.tier === 'gaps' ? 3 : 1)
    }
    // A creator with stories, none fitting, one loose fact: the gaps tier.
    const items: WriterItem[] = [
      { ref: 'F1', id: 's1', origin: 'her_story', layer: 'fact', text: 'I once drove a van across the country to deliver a single order.' },
      { ref: 'F2', id: 'f1', origin: 'her_fact', layer: 'fact', text: 'Pricing is the part most makers avoid.' },
      { ref: 'N', id: 'note', origin: 'her_answer', layer: 'fact', text: 'how to prove my pricing works: the numbers' },
    ]
    const p = planFinal({ note: 'how to prove my pricing works: the numbers' }, items, { storyTexts: [items[0]!.text] })
    expect(p.action).toBe('ask')
    // A how-to her material cannot answer: ONE question, about the request itself (owner, 4 Dec).
    if (p.action === 'ask') { expect(p.tier).toBe('gaps'); expect(p.questions).toHaveLength(1); expect(p.questions[0]!.key).toMatch(/^mn:fo:request:/) }
  })
  it('no generic fallback, and never about profile, niche or audience', () => {
    for (const n of PROOF) for (const o of [{}, { closedKeys: [] as string[] }]) {
      const p = setup(n).plan(o)
      if (p.action !== 'ask') continue
      for (const q of p.questions) {
        expect(GENERIC_QUESTION.test(q.question), q.question).toBe(false)
        expect(QUESTION_BANNED.test(q.question), q.question).toBe(false)
        expect(q.key).not.toMatch(/mn:fo:story:thin:/)
      }
    }
  })
  it('never a repeat: a question shown before (by key or by wording) is not shown again', () => {
    for (const n of PROOF) {
      const s = setup(n)
      const seenKeys: string[] = []
      const seenTexts: string[] = []
      for (let round = 0; round < 8; round++) {
        const p = s.plan({ askedKeys: seenKeys, askedTexts: seenTexts })
        if (p.action !== 'ask') break
        for (const q of p.questions) {
          expect(seenKeys, `request ${n}`).not.toContain(q.key)
          seenKeys.push(q.key); seenTexts.push(q.question)
        }
      }
    }
  })
  it('a piece she already answered (its key is closed) is not asked again; the next missing piece is', () => {
    const s = setup(6)
    const first = s.plan()
    expect(first.action).toBe('ask')
    if (first.action !== 'ask') return
    const again = s.plan({ closedKeys: [first.questions[0]!.key] })
    if (again.action === 'ask') expect(again.questions[0]!.key).not.toBe(first.questions[0]!.key)
  })
})

describe('no-story creators (Quiet Loom, requests 28 and 29)', () => {
  it('one specific, skippable story question that names the request', () => {
    for (const n of [28, 29]) {
      const s = setup(n)
      expect(s.storyRows).toHaveLength(0)
      const p = s.plan()
      expect(p.action).toBe('ask')
      if (p.action !== 'ask') continue
      expect(p.tier).toBe('first_story')
      expect(p.questions).toHaveLength(1)
      expect(p.questions[0]!.question).toContain(s.req.note)
      expect(GENERIC_QUESTION.test(p.questions[0]!.question)).toBe(false)
    }
  })
  it('skipped: a product request writes from product facts only; a request with nothing stops', () => {
    const sell = setup(29).plan({ skip: true })
    expect(sell).toMatchObject({ action: 'write', from: 'product_facts' })
    const p = planFinal({ note: 'how I started weaving' }, [{ ref: 'N', id: 'note', origin: 'her_answer', layer: 'fact', text: 'how I started weaving' }], { skip: true })
    expect(p.action).toBe('stop')
  })
  it('once the story question was shown, it is not shown again', () => {
    const s = setup(28)
    const q = firstStoryQuestion(s.fo)!
    const p = s.plan({ askedKeys: [q.key], askedTexts: [q.question] })
    expect(p.action).not.toBe('ask')
  })
  it('the angle she picked is part of the question', () => {
    expect(firstStoryQuestion({ note: 'how I started weaving', angle: 'slow work beats fast work' })!.question).toContain('slow work beats fast work')
  })
})

describe('story selection: one lead, at most one linked support, nothing withheld', () => {
  it('request 6: the lead is a throw-out story and the support is the other one, linked by event', () => {
    const s = setup(6)
    expect(s.lead!.text).toMatch(/threw out|throw/)
    expect(s.sel.support).not.toBeNull()
    expect(s.sel.link).toBe('event')
    expect(s.storyRows.find((r) => r.id === s.sel.support)!.text).toMatch(/threw out|throw/)
  })
  it('at most one support, never the lead, never a duplicate telling of the lead', () => {
    for (const n of PROOF) {
      const s = setup(n)
      if (s.sel.support) expect(s.sel.support).not.toBe(s.sel.lead)
      expect(new Set([s.sel.lead, s.sel.support, ...s.sel.others].filter(Boolean)).size).toBe(s.storyRows.length)
    }
  })
  it('rotation at the choice: a story used recently gives way as lead to one that fits about as well, and never supports after 2 uses', () => {
    const s = setup(6)
    const other = s.sel.support!
    const again = selectStories(s.storyRows, s.req.note, { recent: new Map([[s.sel.lead!, 1]]) })
    expect(again.lead).toBe(other)
    const rested = selectStories(s.storyRows, s.req.note, { recent: new Map([[other, 2]]) })
    expect(rested.support).not.toBe(other)
  })
  it('a story filed as a general fact is treated as a story', () => {
    expect(storyLikeText('A customer emailed me a photo of her empty jar with a note that said she finally found one that does not sting.')).toBe(true)
    expect(storyLikeText('When I read a label, I look for fragrance, parfum and essential oils first, then I patch-test on the inner arm.')).toBe(false)
    expect(storyLikeText('I think fragrance is in most skincare for the shopper, not for the skin.', 'opinion')).toBe(false)
    const rows = [{ id: 'f1', kind: 'fact', text: 'A customer emailed me a photo of her empty jar with a note that said she finally found one that does not sting.' }]
    expect(storyRowsOf(rows, STORY_KINDS)).toHaveLength(1)
  })
  it('her other stories reach the writer as context; another product\'s facts stay out of a one-product script', () => {
    const s = setup(5)
    const shown = emphasise(s.items, s.sel, { targetProductId: 'calm-cream' })
    for (const id of s.sel.others) {
      const it = shown.find((x) => x.id === id)!
      expect(it.layer).toBe('background')
      expect(it.ref).toMatch(/^S\d+$/)
      expect(it.text).toMatch(/^Another story of hers \(context only/)
    }
    expect(shown.some((x) => x.productId === 'melt-balm')).toBe(false)
    expect(shown.some((x) => x.productId === 'calm-cream')).toBe(true)
    // The checks keep the full list: nothing is removed from `items`.
    expect(s.items.some((x) => x.productId === 'melt-balm')).toBe(true)
  })
})

describe('request state and rotation wording', () => {
  it('tells the writer the goal, product, angle, selection, length and where the request is', () => {
    const t = renderRequestState({ goal: 'sell', product: 'Calm Cream', angle: { kind: 'contrarian_claim', gist: 'tingle is not proof' }, selectedCount: 2, targetSeconds: 30, flow: 'skipped' })
    for (const x of ['Goal: sell', 'Product: Calm Cream', 'contrarian_claim: tingle is not proof', '2 items', 'about 30 seconds', 'Skip and write now']) expect(t).toContain(x)
    expect(renderRequestState({ flow: 'answered', answered: 1 })).toContain('she just answered a question')
  })
  it('the "already said, do not use" list never forbids the stories chosen for this script', () => {
    const lead = 'My first batch separated in the jar overnight, and I threw out forty jars before I got the emulsion right.'
    const said = ['I threw out forty jars before I got the emulsion right.', 'Fragrance is for the shopper, not the skin.']
    expect(saidWithoutChosen(said, [lead])).toEqual(['Fragrance is for the shopper, not the skin.'])
    expect(saidWithoutChosen(said, [])).toEqual(said)
  })
})

// final-proof-1: five story-fit requests (5, 6, 10, 18 and the repeat of 6)
// got NO question on the edge while the tests above expected one. Cause: on
// these accounts her stories are stored like saved answers (source 'asked'),
// the edge passed every such row as a "saved answer", and the piece question
// (which quotes the story's opening words) was rejected as already answered
// by the story itself. `finalGapStep` is the function the edge calls; these
// tests give it rows shaped as the database returns them.
import { finalGapStep } from '../finalWriter'
describe('the edge question path (finalGapStep), with rows as the database stores them', () => {
  function edge(n: number, o: { skip?: boolean; history?: Array<{ slot_id: string; outcome: string; wording: string }>; savedExtra?: Array<{ id: string; text: string; source_ref: string }>; recent?: Map<string, number> } = {}) {
    const s = setup(n)
    const knowledgeRows = s.rows.map((r) => ({ ...r, basis: 'stated', source: 'asked' }))
    // Exactly what the edge reads: EVERY row with source 'asked', her stories included (source_ref null).
    const savedRows = [...knowledgeRows.map((r) => ({ id: r.id, text: r.text, source_ref: null })), ...(o.savedExtra ?? [])]
    return finalGapStep({ req: s.fo, knowledgeRows, savedRows, history: o.history ?? [], closedKeys: (o.savedExtra ?? []).map((x) => x.source_ref.slice('asked:'.length)), items: s.items, ledger: s.ledger, storyKinds: STORY_KINDS, recent: o.recent, skip: o.skip })
  }
  it('requests 5, 6, 8, 10, 16, 18: each story-fit request gets exactly one question deepening its lead story', () => {
    for (const n of [5, 6, 8, 10, 16, 18]) {
      const g = edge(n)
      expect(g.sel.lead, `request ${n}`).not.toBeNull()
      expect(g.plan, `request ${n}`).toMatchObject({ action: 'ask', tier: 'deepen' })
      if (g.plan.action === 'ask') { expect(g.plan.questions).toHaveLength(1); expect(g.plan.questions[0]!.key).toContain(`mn:fo:piece:${g.sel.lead}:`) }
    }
  })
  it('the repeat of request 6: the other throw-out story leads and gets its own question', () => {
    const first = edge(6)
    const again = edge(6, { recent: new Map([[first.sel.lead!, 1]]), history: first.plan.action === 'ask' ? first.plan.questions.map((q) => ({ slot_id: q.key, outcome: 'answered', wording: q.question })) : [] })
    expect(again.sel.lead).not.toBe(first.sel.lead)
    expect(again.plan).toMatchObject({ action: 'ask', tier: 'deepen' })
  })
  it('a piece she answered before is not asked again; skip asks nothing', () => {
    const first = edge(6)
    if (first.plan.action !== 'ask') throw new Error('expected a question')
    const q = first.plan.questions[0]!
    const next = edge(6, { savedExtra: [{ id: 'saved-1', text: 'Honestly, I was crushed every time a jar split.', source_ref: `asked:${q.key}` }], history: [{ slot_id: q.key, outcome: 'answered', wording: q.question }] })
    if (next.plan.action === 'ask') expect(next.plan.questions[0]!.key).not.toBe(q.key)
    expect(next.storyOf.get('saved-1')).toBe(first.sel.lead)
    expect(edge(6, { skip: true }).plan.action).toBe('write')
    expect(edge(6, { skip: true }).flow).toBe('skipped')
  })
  it('Quiet Loom (no story on file): one first-story question; flow is reported', () => {
    const g = edge(28)
    expect(g.plan).toMatchObject({ action: 'ask', tier: 'first_story' })
    expect(g.flow).toBe('first_build')
  })
})
