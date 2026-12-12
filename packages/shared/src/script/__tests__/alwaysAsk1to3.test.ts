// OWNER, 10 Dec: "Every [script] should ask 1 to 3 questions. Those questions should be answered." On the Create v1
// Questions step she is always asked at least one question (never one she answered), at most 3; the write that follows
// her answers does not ask again. Every story here is fictional.
import { describe, it, expect } from 'vitest'
import { finalGapStep } from '../finalWriter'
import { haveMissing, withV1Stop } from '../createFlowV1'
import type { WriterItem } from '../factsOnly'

const S1 = 'One winter I built the first version of FlowDesk at our kitchen table. My partner and I kept answering the same customer email twice, sometimes three times. By spring the two of us had stopped double replying, and that tiny tool was the whole product.'
const S2 = 'We counted every email for a month. Forty percent of our own support email was the same five questions. So we wrote five saved replies that weekend, and the inbox went quiet by Tuesday.'
const story = (id: string, text: string): WriterItem => ({ ref: id, id, origin: 'her_story', layer: 'fact', text })
const items = [story('s1', S1), story('s2', S2), { ref: 'N', id: 'note', origin: 'her_answer', layer: 'fact', text: 'how FlowDesk started' } as WriterItem]
const base = { req: { note: 'how FlowDesk started', goal: 'educate', product: null }, knowledgeRows: [{ id: 's1', kind: 'experience', text: S1 }, { id: 's2', kind: 'experience', text: S2 }], savedRows: [], history: [], closedKeys: [], items, storyKinds: new Set(['experience']) }

describe('the Questions step always asks 1 to 3', () => {
  // The live gap: she was asked lately (the nag guard), so the step wrote with 0 questions.
  const qe = { request: { note: 'how FlowDesk started', product: null, referenceUrl: null, angle: null }, objectiveAskedHere: false, nag: true }
  it('where it used to write with 0 questions, the Questions step asks at least one', () => {
    expect(finalGapStep({ ...base, qe }).plan.action).toBe('write')
    const g = finalGapStep({ ...base, qe, questionsStep: true })
    expect(g.plan.action).toBe('ask')
    if (g.plan.action === 'ask') {
      expect(g.plan.questions.length).toBeGreaterThanOrEqual(1)
      expect(g.plan.questions.length).toBeLessThanOrEqual(3)
    }
  })
  it('never re-asks a question she already closed', () => {
    const g = finalGapStep({ ...base, questionsStep: true })
    if (g.plan.action !== 'ask') throw new Error('expected ask')
    const keys = g.plan.questions.map((q) => q.key)
    const again = finalGapStep({ ...base, questionsStep: true, closedKeys: keys })
    if (again.plan.action === 'ask') for (const q of again.plan.questions) expect(keys).not.toContain(q.key)
  })
  it('after her answers (or a skip, or a new version) the step does not ask again', () => {
    expect(finalGapStep({ ...base, qe, questionsStep: true, answeredHere: true, askedHere: 1 }).plan.action).toBe('write')
    expect(finalGapStep({ ...base, qe, questionsStep: true, skip: true }).plan.action).toBe('write')
    expect(finalGapStep({ ...base, qe, questionsStep: true, regenerate: true }).plan.action).toBe('write')
  })
})

describe('contract shapes (spec create-flow-final.md)', () => {
  it('have/missing name the four ingredients', () => {
    expect(haveMissing([{ key: 'mn:fo:request:x:result', kind: 'number' }])).toEqual({ have: ['hook', 'problem', 'payoff'], missing: ['proof'] })
  })
  it('a stop carries flow_step, reason, missing, questions and refunded', () => {
    const b = withV1Stop({ stop_reason: 'no_material', missing: ['a story'], next_steps: [{ kind: 'question', field: 'mn:fo:story:x', suggestion: 'Tell one moment.' }, { kind: 'add_story' }] }, true)
    expect(b).toMatchObject({ flow_step: 'stop', reason: 'no_material', missing: ['a story'], refunded: true, questions: [{ key: 'mn:fo:story:x', field: 'mn:fo:story:x', ingredient: 'problem', question: 'Tell one moment.', can_skip: true }] })
  })
})
