// T41 (owner, 10 Dec): after a skip, never deliver a repeat or a script that does not answer the request; cut lines that
// repeat meaning inside a script; a yes-or-no request is answered plainly from her facts (or she is told it is not yet).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { finalNoAskStop, repeatsMeaning, yesNoRequest, answersYesNo, buildBeatPlan, finishScript, finalMayAsk, scriptRepeatsRecent, type BeatPlan, type PlanBeat } from '../finalWriter'
import type { WriterItem } from '../factsOnly'

const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const item = (id: string, text: string, origin = 'her_fact'): WriterItem => ({ ref: id, id, origin, text, layer: 'fact' })
const pb = (n: number, role: PlanBeat['role'], source: string, text: string): PlanBeat => ({ n, role, source, ref: source, origin: role === 'product' ? 'product_fact' : 'her_story', text, story: null, must: role === 'lead' })
const planOf = (beats: PlanBeat[]): BeatPlan => ({ beats, words: 0, budget: { words: 140, min: 119, max: 154 }, lead: beats.find((b) => b.role === 'lead')?.source ?? null, support: null })

describe('1. after a skip: no repeat, no unanswered request, a plain message instead', () => {
  const skipped = finalMayAsk({ skip: true, askedHere: 1 })
  it('a skip means no more asking', () => expect(skipped).toBe(false))
  it('a script that does not answer the request stops and says what is missing', () => {
    const s = finalNoAskStop({ mayAsk: skipped, offRequest: true, repeats: false, words: 60 }, 'can a Moss Bowl go in the microwave')
    expect(s?.reason).toBe('request_unanswered_after_skip')
    expect(s?.missing).toContain('can a Moss Bowl go in the microwave')
    expect(s?.missing).toMatch(/Add the answer in your own words/)
  })
  it('a script that repeats one of her last 3 stops and says what is missing', () => {
    const recent = ['The first scarf took a whole winter.', 'I unpicked it twice.', 'Slowly, it came right.']
    const beats = recent.map((line) => ({ section: 'Body', line }))
    const repeats = scriptRepeatsRecent(beats, recent)
    expect(repeats).toBe(true)
    const s = finalNoAskStop({ mayAsk: skipped, offRequest: false, repeats, words: 15 }, 'how I started weaving')
    expect(s?.reason).toBe('repeat_after_skip')
    expect(s?.missing).toMatch(/last 3 scripts/)
  })
  it('while asking is still allowed, or for a fresh script that answers, nothing changes', () => {
    expect(finalNoAskStop({ mayAsk: true, offRequest: true, repeats: true, words: 60 }, 'x')).toBeNull()
    expect(finalNoAskStop({ mayAsk: false, offRequest: false, repeats: false, words: 60 }, 'x')).toBeNull()
  })
  it('the edge stops (refunded) instead of delivering, final path only, with the last-3 lines', () => {
    const at = EDGE.indexOf('const fwNoAsk = finalNow()')
    const block = EDGE.slice(at, EDGE.indexOf("if (finalNow() && fwAsk) console.log(JSON.stringify({ event: 'final_after_check_ask'"))
    expect(block).toContain('fwRecentLines3')
    expect(block).toContain('if (finalNow() && fwNoAsk) {')
    expect(block).toContain("await refundOnce('facts_only_thin')")
    expect(block).toContain('finalStopBody(')
    expect(block).toContain('missing: [fwNoAsk.missing]')
    // Before the thin stop and before the short-delivery branch.
    expect(at).toBeLessThan(EDGE.indexOf("bpo.final_note = { short: true"))
  })
})

describe('2. a line that repeats meaning inside a script is cut (at the plan)', () => {
  it('the rule', () => {
    expect(repeatsMeaning('I wrote the replies.', 'We wrote five saved replies and our inbox halved.')).toBe(true)
    expect(repeatsMeaning('I built the first version of FlowDesk over a winter because my partner and I kept answering the same customer email twice.', 'FlowDesk started because me and my partner kept answering the same customer email twice, and it was one winter, well, most of a winter, and I just built the thing.')).toBe(true)
    // New information stays.
    expect(repeatsMeaning('Inbox halved.', 'So we wrote five saved replies.')).toBe(false)
    expect(repeatsMeaning('My partner counted.', 'We counted.')).toBe(false)
    // A number the earlier line lacks is new.
    expect(repeatsMeaning('We wrote five replies in 2 days.', 'We wrote five replies.')).toBe(false)
    // The product's name is not meaning: a product fact is not her story again.
    expect(repeatsMeaning('Oak Spoon is carved by hand from fallen oak.', "I carved my first spoon from a fallen oak branch in my father's yard.", ['Oak Spoon'])).toBe(false)
  })
  it('the plan does not carry the repeated sentence', () => {
    const items = [
      item('s1', 'We wrote five saved replies and our inbox halved.', 'her_story'),
      item('f1', 'My partner counted. I wrote the replies.'),
      item('f2', 'Every new customer gets a call now.'),
    ]
    const plan = buildBeatPlan(items, { sel: { lead: 's1', support: null, link: null, others: [] }, note: 'saved replies', budget: { words: 140, min: 119, max: 154 }, anyTopic: true })
    const text = plan.beats.map((b) => b.text).join(' ')
    // Owner, 9 Dec rule 5: what is left ("My partner counted.") is a stand-alone beat under 6 words, so it is not planned either.
    expect(text).not.toContain('My partner counted.')
    expect(text).not.toContain('I wrote the replies.')
    expect(text).toContain('Every new customer gets a call now.')
    expect(plan.cuts?.repeat).toBeGreaterThanOrEqual(1)
  })
})

describe('3. a yes-or-no request is answered plainly from her facts, first', () => {
  const note = 'can a Moss Bowl go in the microwave'
  it('the rule', () => {
    expect(yesNoRequest(note)).toBe(true)
    expect(yesNoRequest('how I started weaving')).toBe(false)
    expect(answersYesNo(note, 'Moss Bowl is fine in the microwave for reheating.', ['Moss Bowl'])).toBe(true)
    expect(answersYesNo(note, 'It is dishwasher safe, with an unglazed foot.', ['Moss Bowl'])).toBe(false)
  })
  it('her answering line opens the script', () => {
    const plan = planOf([
      pb(1, 'product', 'p1', 'Moss Bowl is $46 per bowl.'),
      pb(2, 'product', 'p2', 'It is dishwasher safe, with an unglazed foot.'),
      pb(3, 'product', 'p3', 'Moss Bowl is fine in the microwave for reheating.'),
    ])
    const fin = finishScript(plan.beats.map((b) => ({ section: 'Body', line: b.text, source_ids: [b.source] })), plan, { productName: 'Moss Bowl', note })
    const first = fin.beats.map((b) => String(b.line ?? '')).find(Boolean)
    expect(first).toMatch(/^Moss Bowl is fine in the microwave/)
    expect(fin.record.answer_first).toBe(true)
  })
  it('when nothing of hers answers it, nothing is moved (and after a skip the edge says she has not said yet)', () => {
    const plan = { ...planOf([pb(1, 'product', 'p1', 'Moss Bowl is $46 per bowl.'), pb(2, 'product', 'p2', 'It is dishwasher safe.')]), unanswered: 'microwave' }
    const fin = finishScript(plan.beats.map((b) => ({ section: 'Body', line: b.text, source_ids: [b.source] })), plan, { productName: 'Moss Bowl', note })
    expect(fin.record.answer_first).toBeUndefined()
    expect(finalNoAskStop({ mayAsk: false, offRequest: true, repeats: false, words: 10 }, note)?.missing).toMatch(/not answered by anything you have told Twin yet/)
  })
})

describe('4. richer panel material', () => {
  const PANEL = JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')) as { creators: Array<{ key: string; stories: unknown[]; piece_answers: unknown[] }>; requests: Array<{ creator: string; lacks: string[] }> }
  it('quiet-loom has stories and story answers on file, and her requests no longer lack creator truth', () => {
    const q = PANEL.creators.find((c) => c.key === 'quiet-loom')!
    expect(q.stories.length).toBeGreaterThanOrEqual(10)
    expect(q.piece_answers.length).toBeGreaterThanOrEqual(5)
    for (const r of PANEL.requests.filter((x) => x.creator === 'quiet-loom')) expect(r.lacks).not.toContain('creator_truth')
  })
})
