import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { answerNeeded, oneAnswerQuestion } from '../finalWriter'

const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')

describe('no write without an answer (owner, 12 Dec)', () => {
  it('holds directions and write with no real answer', () => {
    expect(answerNeeded({ step: 'directions', regenerate: false, answers: {} })).toBe(true)
    expect(answerNeeded({ step: 'write', regenerate: false, answers: { 'mn:fo:piece:x:result': '  ' } })).toBe(true)
    expect(answerNeeded({ step: 'write', regenerate: false, answers: { 'mn:fo:piece:x:result': 'Keep it general' } })).toBe(true)
    expect(answerNeeded({ step: 'directions', regenerate: false, answers: { other: 'a real answer' } })).toBe(true)
  })
  it('lets one real answer, a regenerate and the old single request through', () => {
    expect(answerNeeded({ step: 'directions', regenerate: false, answers: { 'mn:fo:piece:x:result': 'We sold 40 in a day' } })).toBe(false)
    expect(answerNeeded({ step: 'write', regenerate: true, answers: {} })).toBe(false)
    expect(answerNeeded({ step: undefined, regenerate: false, answers: {} })).toBe(false)
  })
  it('always gives exactly one question', () => {
    const req = { note: 'Why I roast on Mondays', goal: 'teach', product: null }
    const own = { key: 'mn:fo:request:abc:steps', kind: 'steps' as const, question: 'Your steps?' }
    expect(oneAnswerQuestion({ action: 'ask', questions: [own] }, req, null)).toBe(own)
    expect(oneAnswerQuestion({ action: 'stop', retry: [own] }, req, null)).toBe(own)
    const lead = oneAnswerQuestion({ action: 'write' }, req, { id: 'u1', text: 'Last spring I burned a whole batch on a Monday.' })
    expect(lead.key).toBe('mn:fo:piece:u1:more')
    const none = oneAnswerQuestion({ action: 'write' }, req, null)
    expect(none.key).toMatch(/^mn:fo:/)
    expect(none.question.length).toBeGreaterThan(10)
  })
  it('the edge holds before the directions and before any charge', () => {
    const guard = EDGE.indexOf('const fwNeedAnswer = answerNeeded(')
    expect(guard).toBeGreaterThan(0)
    expect(guard).toBeLessThan(EDGE.indexOf("if (fwStep === 'directions') {"))
    expect(guard).toBeLessThan(EDGE.indexOf("rpc('spend_credits'") > 0 ? EDGE.indexOf("rpc('spend_credits'") : Infinity)
    expect(EDGE).toContain("code: 'NEEDS_ANSWER'")
  })
})
