// THE FINAL WRITER, part 1 (plumbing). The question rules are tested on the
// cases that broke them in compare-3-proof-4 (fictional panel accounts):
// request 4 (skip not honoured), 6 and 18 (a story question for a story on
// file), 16 (three questions with a fitting story), 28/29 (no story on file).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { quietLoomWithoutStories } from './panelNoStory'
import { writerItems, QUESTION_BANNED, type WriterItem } from '../factsOnly'
import { buildLedger } from '../inventionGate'
import { finalWriterOn, writerOldAllowed, finalGapStep, finalMayAsk, FINAL_MAX_QUESTIONS, FINAL_ENOUGH_WORDS, selectStories, storyRowsOf, storyLikeText, emphasise, renderRequestState, saidWithoutChosen, firstStoryQuestion, GENERIC_QUESTION } from '../finalWriter'
import { STORY_KINDS } from '../storyRotation'
import { gapOf } from './finalSim'

const FIX = quietLoomWithoutStories(JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8'))) as { creators: Array<{ key: string; stories: Array<{ kind: string; text: string }>; products: Array<{ key: string; name: string; offer?: string; facts: Array<{ field: string; value: string }> }>; answers: Record<string, string> }>; requests: Array<{ creator: string; note: string; product?: string; goal: string }> }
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
  type Hist = Array<{ slot_id: string; outcome: string; wording: string; created_at: string }>
  /** THE decision, as the edge takes it: one plan, one count after every cut, then ask or write. */
  const step = (o: { skip?: boolean; askedHere?: number; closedKeys?: string[]; history?: Hist } = {}) => finalGapStep({ req: { ...fo, angle: null }, knowledgeRows: rows.map((r) => ({ ...r, basis: 'stated' })), savedRows: [], history: o.history ?? [], products: products.map((p) => ({ id: p.id, name: p.name })), closedKeys: o.closedKeys ?? [], items, ledger, storyKinds: STORY_KINDS, skip: o.skip, askedHere: o.askedHere ?? 0 })
  const plan = (o: Parameters<typeof step>[0] = {}) => step(o).plan
  return { req, rows, storyRows, items, sel, lead, fo, plan, step, ledger }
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

// Owner, 4 Dec: the rules that forbade a second question are replaced. Up to 3
// questions per request; the decision is taken once, from the count after every cut.
describe('question rules on the proof set', () => {
  it('skip is honoured on every request: no question after a skip', () => {
    for (const n of PROOF) expect(setup(n).plan({ skip: true }).action, `request ${n}`).not.toBe('ask')
    expect(finalMayAsk({ skip: true })).toBe(false)
    expect(finalMayAsk()).toBe(true)
  })
  it(`up to ${FINAL_MAX_QUESTIONS} questions in one request: an answer may be followed by another question, the fourth never is`, () => {
    for (const n of PROOF) {
      expect(setup(n).plan({ askedHere: FINAL_MAX_QUESTIONS }).action, `request ${n}`).not.toBe('ask')
      const p = setup(n).plan({ askedHere: 2 })
      if (p.action === 'ask') expect(p.questions.length, `request ${n}`).toBeLessThanOrEqual(1)
    }
    expect(finalMayAsk({ askedHere: 1 })).toBe(true)
    expect(finalMayAsk({ askedHere: FINAL_MAX_QUESTIONS })).toBe(false)
  })
  it('tiers: enough material writes with no question; a story that fits is deepened, never asked for again (requests 5, 6, 8, 10, 16, 18)', () => {
    for (const n of [5, 6, 8, 10, 16, 18]) {
      const s = setup(n)
      expect(s.lead, `request ${n} has a lead story`).not.toBeNull()
      const g = s.step()
      if (g.planWords >= FINAL_ENOUGH_WORDS && !g.gap) { expect(g.plan.action, `request ${n}`).toBe('write'); continue }
      expect(g.plan.action, `request ${n}`).toBe('ask')
      if (g.plan.action !== 'ask') continue
      expect(g.plan.questions.length).toBeLessThanOrEqual(2)
      // A story question deepens the lead, or (owner, 10 Dec rule 7) asks for the moment the request names ("launch") when none is on file.
      for (const q of g.plan.questions) if (q.kind === 'story') expect(q.key).toMatch(/^mn:fo:(?:piece:|request:.*:moment:)/)
    }
  })
  it('no story question for a story already on file (requests 6 and 18 asked "what actually happened?")', () => {
    for (const n of PROOF) {
      const s = setup(n)
      if (!s.lead) continue
      for (const o of [{}, { closedKeys: ['x'] }]) {
        const p = s.plan(o)
        if (p.action !== 'ask') continue
        for (const q of p.questions) if (q.kind === 'story') expect(q.key, `request ${n}`).toMatch(/^mn:fo:(?:piece:|request:.*:moment:)/)
      }
    }
  })
  it('up to 3 when there is little, never more; a request gap is asked first', () => {
    for (const n of PROOF) {
      const p = setup(n).plan()
      if (p.action === 'ask') expect(p.questions.length, `request ${n}`).toBeLessThanOrEqual(3)
    }
    const items: WriterItem[] = [
      { ref: 'F1', id: 's1', origin: 'her_story', layer: 'fact', text: 'I once drove a van across the country to deliver a single order.' },
      { ref: 'F2', id: 'f1', origin: 'her_fact', layer: 'fact', text: 'Pricing is the part most makers avoid.' },
      { ref: 'N', id: 'note', origin: 'her_answer', layer: 'fact', text: 'how to prove my pricing works: the numbers' },
    ]
    const p = gapOf({ note: 'how to prove my pricing works: the numbers' }, items).plan
    expect(p.action).toBe('ask')
    if (p.action === 'ask') { expect(p.tier).toBe('gaps'); expect(p.questions[0]!.key).toMatch(/^mn:fo:request:/); expect(p.questions.length).toBeLessThanOrEqual(3) }
  })
  it('no generic fallback, and never about profile, niche or audience', () => {
    for (const n of PROOF) {
      const p = setup(n).plan()
      if (p.action !== 'ask') continue
      for (const q of p.questions) {
        expect(GENERIC_QUESTION.test(q.question), q.question).toBe(false)
        expect(QUESTION_BANNED.test(q.question), q.question).toBe(false)
        expect(q.key).not.toMatch(/mn:fo:story:thin:/)
      }
    }
  })
  it('never a repeat: a question shown before is not shown again, and a request never gets a fourth', () => {
    for (const n of PROOF) {
      const s = setup(n)
      const history: Array<{ slot_id: string; outcome: string; wording: string; created_at: string }> = []
      for (let round = 0; round < 8; round++) {
        const p = s.plan({ history, askedHere: history.length })
        if (p.action !== 'ask') break
        for (const q of p.questions) {
          expect(history.map((h) => h.slot_id), `request ${n}`).not.toContain(q.key)
          history.push({ slot_id: q.key, outcome: 'skipped', wording: q.question, created_at: String(history.length) })
        }
      }
      expect(history.length, `request ${n}`).toBeLessThanOrEqual(FINAL_MAX_QUESTIONS)
    }
  })
  it('a piece she already answered (its key is closed) is not asked again; the next missing piece is', () => {
    const s = setup(6)
    const first = s.plan()
    if (first.action !== 'ask') return
    const again = s.plan({ closedKeys: [first.questions[0]!.key] })
    if (again.action === 'ask') expect(again.questions[0]!.key).not.toBe(first.questions[0]!.key)
  })
})

describe('no-story creators (Quiet Loom, requests 28 and 29)', () => {
  it('asked instead of stopped: up to 3 specific, skippable questions, the first one names the request', () => {
    for (const n of [28, 29]) {
      const s = setup(n)
      expect(s.storyRows).toHaveLength(0)
      const p = s.plan()
      expect(p.action).toBe('ask')
      if (p.action !== 'ask') continue
      expect(p.questions.length).toBeGreaterThanOrEqual(1)
      expect(p.questions.length).toBeLessThanOrEqual(3)
      expect(p.questions[0]!.question).toMatch(new RegExp(s.req.note.split(' ').slice(-2).join(' '), 'i'))
      for (const q of p.questions) expect(GENERIC_QUESTION.test(q.question)).toBe(false)
    }
  })
  it('skipped: a product request with no story of hers stops with a note (owner, 10 Dec rule 3); a creator with nothing at all gets a message saying what is missing', () => {
    // Owner, 10 Dec (rule 3): no lead story and only product lines left is a question, never a spec script; skipped, it stops with a note.
    const sell = setup(29).plan({ skip: true })
    expect(sell.action).toBe('stop')
    const p = gapOf({ note: 'how I started weaving' }, [{ ref: 'N', id: 'note', origin: 'her_answer', layer: 'fact', text: 'how I started weaving' }], { skip: true }).plan
    expect(p.action).toBe('stop')
  })
  it('once the story question was shown, it is not shown again', () => {
    const s = setup(28)
    const q = firstStoryQuestion(s.fo)!
    const p = s.plan({ history: [{ slot_id: q.key, outcome: 'skipped', wording: q.question, created_at: '1' }], closedKeys: [q.key], askedHere: 1 })
    if (p.action === 'ask') expect(p.questions.map((x) => x.key)).not.toContain(q.key)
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
describe('the edge question path (finalGapStep), with rows as the database stores them', () => {
  function edge(n: number, o: { skip?: boolean; history?: Array<{ slot_id: string; outcome: string; wording: string }>; savedExtra?: Array<{ id: string; text: string; source_ref: string }>; recent?: Map<string, number> } = {}) {
    const s = setup(n)
    const knowledgeRows = s.rows.map((r) => ({ ...r, basis: 'stated', source: 'asked' }))
    // Exactly what the edge reads: EVERY row with source 'asked', her stories included (source_ref null).
    const savedRows = [...knowledgeRows.map((r) => ({ id: r.id, text: r.text, source_ref: null })), ...(o.savedExtra ?? [])]
    return finalGapStep({ req: s.fo, knowledgeRows, savedRows, history: o.history ?? [], closedKeys: (o.savedExtra ?? []).map((x) => x.source_ref.slice('asked:'.length)), items: s.items, ledger: s.ledger, storyKinds: STORY_KINDS, recent: o.recent, skip: o.skip })
  }
  it('requests 5, 6, 8, 10, 16, 18: enough material writes with no question; otherwise the lead story is deepened', () => {
    for (const n of [5, 6, 8, 10, 16, 18]) {
      const g = edge(n)
      expect(g.sel.lead, `request ${n}`).not.toBeNull()
      if (g.planWords >= FINAL_ENOUGH_WORDS && !g.gap) { expect(g.plan.action, `request ${n}`).toBe('write'); continue }
      expect(g.plan.action, `request ${n}`).toBe('ask')
      if (g.plan.action === 'ask') { expect(g.plan.questions.length).toBeLessThanOrEqual(2); for (const q of g.plan.questions) if (q.kind === 'story' && !/:moment:/.test(q.key)) expect(q.key).toContain(`mn:fo:piece:${g.sel.lead}:`) }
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
    expect(['write', 'stop']).toContain(edge(6, { skip: true }).plan.action)
    if (edge(6, { skip: true }).plan.action === 'stop') expect((edge(6, { skip: true }).plan as { missing?: string[] }).missing?.length ?? 0).toBeGreaterThan(0)
    expect(edge(6, { skip: true }).flow).toBe('skipped')
  })
  it('Quiet Loom (no story on file): one first-story question; flow is reported', () => {
    const g = edge(28)
    expect(g.plan).toMatchObject({ action: 'ask', tier: 'first_story' })
    expect(g.flow).toBe('first_build')
  })
})

describe('FINAL_WRITER=all: every creator, with the old writer as the rollback', () => {
  // trialOn: true = test account (heartbeat, panel, canary); false = real creator.
  const grid: Array<[string | undefined, boolean, boolean]> = [
    ['all', true, true], ['all', false, true],
    ['on', true, true], ['on', false, false],
    ['off', true, false], ['off', false, false],
    [undefined, true, false], [undefined, false, false],
  ]
  for (const [flag, test, want] of grid) {
    it(`${flag ?? 'unset'} × ${test ? 'test' : 'real'} account → ${want ? 'final writer' : 'old path'}`, () => {
      expect(finalWriterOn(flag, test)).toBe(want)
      // The rollback turns it off for that request wherever the rollback is allowed.
      const old = writerOldAllowed(flag, test, 'old')
      expect(finalWriterOn(flag, test) && !old).toBe(false)
    })
  }
  it("writer: 'old' is allowed for test accounts always, and for real creators only while the flag is all", () => {
    expect(writerOldAllowed('all', false, 'old')).toBe(true)
    expect(writerOldAllowed('on', false, 'old')).toBe(false)
    expect(writerOldAllowed('off', false, 'old')).toBe(false)
    expect(writerOldAllowed(undefined, true, 'old')).toBe(true)
    expect(writerOldAllowed('all', true, 'old')).toBe(true)
    for (const w of ['new', 'OLD', true, undefined, null]) expect(writerOldAllowed('all', false, w)).toBe(false)
  })
  it("'all' is exact (trimmed); other spellings are off", () => {
    expect(finalWriterOn(' all ', false)).toBe(true)
    for (const f of ['ALL', 'All', 'all,on', 'yes', '1']) expect(finalWriterOn(f, false)).toBe(false)
  })
})
