// LIVE-38 RUN 4 (10 Dec, after #1446): 9 scripts of 38, against 25 in run 3. Two causes, one test block each.
// Every story and name here is fictional and only copies the shape of the live defect.
//  1. "No material" stops: her answer to the moment question ("tell your launch") did not count as the moment, because
//     her words did not repeat the word "launch". The answer to that very question IS the moment.
//  2. "Repeat" stops: with no question left, a plan that repeats one of her last 3 scripts was written and paid for,
//     and only then stopped by the after-check. It now stops at the plan, before any paid call.
import { describe, it, expect } from 'vitest'
import { buildBeatPlan, selectStories, finalGapStep, scriptFromPlan, scriptRepeatsRecent } from '../finalWriter'
import type { WriterItem } from '../factsOnly'

const BUDGET = { words: 140, min: 119, max: 154 }
const story = (id: string, text: string): WriterItem => ({ ref: id, id, origin: 'her_story', layer: 'fact', text })
const answer = (key: string, text: string): WriterItem => ({ ref: key, id: `answer:${key}`, origin: 'her_answer', layer: 'fact', text } as WriterItem)
const note = (text: string): WriterItem => ({ ref: 'N', id: 'note', origin: 'her_answer', layer: 'fact', text } as WriterItem)
const planOf = (items: WriterItem[], text: string) => {
  const stories = items.filter((it) => it.origin === 'her_story')
  const sel = selectStories(stories.map((s) => ({ id: s.id, text: s.text })), text, {})
  return buildBeatPlan(items, { sel, note: text, budget: BUDGET, goal: null, product: null, products: [] })
}

describe('1. her answer to the moment question is the moment', () => {
  const REQ = 'how the Calm Cream launch went'
  const ANSWER = 'Before Calm Cream went on sale I patch-tested every version on my inner arm for three days and kept a paper chart of any redness, and the first forty jars sold out in a weekend.'
  it('without her answer the launch is missing (it is asked for)', () => {
    const items = [story('s1', 'A customer emailed me a photo of her empty jar with a note saying it finally did not sting.'), note(REQ)]
    expect(planOf(items, REQ).momentMissing).toBeTruthy()
  })
  it('her answer under the moment key counts, even when it never says the word "launch"', () => {
    const items = [story('s1', 'A customer emailed me a photo of her empty jar with a note saying it finally did not sting.'), note(REQ),
      answer('mn:fo:request:how-the-calm-cream-launch-went:moment:launch', ANSWER)]
    expect(planOf(items, REQ).momentMissing ?? null).toBeNull()
  })
  it('an answer to another question does not stand in for the moment', () => {
    const items = [story('s1', 'A customer emailed me a photo of her empty jar with a note saying it finally did not sting.'), note(REQ),
      answer('mn:fo:piece:s1:when', 'Every new version, for the whole first year.')]
    expect(planOf(items, REQ).momentMissing).toBeTruthy()
  })
})

describe('2. a repeat of her last 3 scripts stops at the plan, before the paid write', () => {
  const S1 = 'One winter I built the first version of FlowDesk at our kitchen table. My partner and I kept answering the same customer email twice, sometimes three times. By spring the two of us had stopped double replying, and that tiny tool was the whole product.'
  const S2 = 'We counted every email for a month. Forty percent of our own support email was the same five questions. So we wrote five saved replies that weekend, and the inbox went quiet by Tuesday.'
  const items = [story('s1', S1), story('s2', S2), note('how FlowDesk started')]
  const base = { req: { note: 'how FlowDesk started', goal: 'educate', product: null }, knowledgeRows: [{ id: 's1', kind: 'experience', text: S1 }, { id: 's2', kind: 'experience', text: S2 }], savedRows: [], history: [], closedKeys: [], items, storyKinds: new Set(['experience']) }
  it('the recent lines do repeat the plan (the shape of the live stop)', () => {
    expect(scriptRepeatsRecent(scriptFromPlan(planOf(items, 'how FlowDesk started')), [S1, S2])).toBe(true)
  })
  it('skipped, with her last scripts saying the same: a free stop at the plan, never a write', () => {
    const g = finalGapStep({ ...base, skip: true, usedLately: [S1, S2], recentLines: [S1, S2] })
    expect(g.plan.action).toBe('stop')
    if (g.plan.action === 'stop') expect(g.plan.reason).toBe('repeat_after_skip')
  })
  it('skipped, with nothing repeated: it writes as before', () => {
    const g = finalGapStep({ ...base, skip: true, usedLately: [], recentLines: [] })
    expect(g.plan.action).toBe('write')
  })
})
