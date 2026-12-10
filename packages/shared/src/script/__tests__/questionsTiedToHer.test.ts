// QUESTIONS TIED TO HER MATERIAL (owner, 10 Dec): always about her idea, built from her own stories; a question with
// nothing of hers to tie it to is not asked; a request with no real words is never quoted back to her.
// Fictional material only.
import { describe, it, expect } from 'vitest'
import { requestPicture, improvingQuestions, qeQuestion, firstStoryQuestion, finalGapStep } from '../finalWriter'
import type { WriterItem } from '../factsOnly'

const LEAD = { id: 's1', text: 'I carved my first spoon from a fallen oak branch the winter my shop opened.' }

describe('QE questions name her story', () => {
  it('with a lead story, the improving question quotes her story, not only the request', () => {
    const p = requestPicture({ note: 'why oak spoons last', lead: LEAD, herTexts: [LEAD.text] })
    const q = qeQuestion(p, 'result')
    expect(q.question).toContain('your story "I carved my first spoon')
  })
  it('with no story of hers and no product, no improving question is asked', () => {
    const p = requestPicture({ note: 'why oak spoons last', lead: null, herTexts: [] })
    expect(improvingQuestions(p, { asked: new Set() })).toEqual([])
  })
  it('a product question names her product', () => {
    const p = requestPicture({ note: '', product: { id: 'p1', name: 'Oak Spoon' }, lead: null, herTexts: [] })
    const qs = improvingQuestions(p, { asked: new Set() })
    expect(qs.length).toBeGreaterThan(0)
    for (const q of qs) expect(q.question).toContain('Oak Spoon')
  })
})

describe('a request with no real words is never quoted back', () => {
  it('firstStoryQuestion: "mnmnmn" alone gives no question; with a product, the product names it', () => {
    expect(firstStoryQuestion({ note: 'mnmnmn', goal: 'educate', product: null })).toBeNull()
    const q = firstStoryQuestion({ note: 'mnmnmn', goal: 'sell', product: { id: 'p1', name: 'Oak Spoon' } })
    expect(q?.question).toContain('Oak Spoon')
    expect(q?.question).not.toContain('mnmnmn')
  })
  it('the gap step never asks a question that quotes "mnmnmn"', () => {
    const items: WriterItem[] = [{ ref: 'N', id: 'note', origin: 'her_answer', layer: 'fact', text: 'mnmnmn' } as WriterItem]
    const g = finalGapStep({ req: { note: 'mnmnmn', goal: 'educate', product: null }, knowledgeRows: [], savedRows: [], history: [], closedKeys: [], items, storyKinds: new Set(['experience']) })
    const qs = g.plan.action === 'ask' ? g.plan.questions : g.plan.action === 'stop' ? (g.plan as { retry?: Array<{ question: string }> }).retry ?? [] : []
    for (const q of qs) expect(q.question).not.toContain('mnmnmn')
  })
})
