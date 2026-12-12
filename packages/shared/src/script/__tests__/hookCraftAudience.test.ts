import { describe, it, expect } from 'vitest'
import { hookMovesFor, doubtLine, endingWriterPrompt } from '../hookCraft'

const plan = { beats: [{ ref: 'A1', role: 'story', text: 'I threw out forty jars.' }, { ref: 'C1', role: 'cta', text: 'The balm is at the link.' }], words: 0, budget: { words: 0, min: 0, max: 0 }, lead: null, support: null } as any

describe('persona choices (awareness, doubt): choices only, no audience text', () => {
  it('awareness moves come after the direction and before the goal defaults', () => {
    expect(hookMovesFor(null, 'personal_brand', 4, null, 'problem_aware').slice(0, 2)).toEqual(['buyer_callout', 'question_answered'])
    expect(hookMovesFor(null, 'sell', 4, 'feeling_story', 'solution_aware').slice(0, 3)).toEqual(['cold_open', 'confession', 'contrarian_order'])
  })
  it('no awareness = exactly today\'s moves', () => {
    for (const g of ['sell', 'leads', 'educate', 'entertain']) expect(hookMovesFor(null, g, 4, null, null)).toEqual(hookMovesFor(null, g, 4, null))
  })
  it('an unknown awareness value changes nothing', () => {
    expect(hookMovesFor(null, 'sell', 4, null, 'banana')).toEqual(hookMovesFor(null, 'sell', 4, null))
  })
  it('the doubt is offered only for sell and leads, and only when it is a real line', () => {
    expect(doubtLine('sell', 'Will it sting on broken skin?')).toBe('Will it sting on broken skin?')
    expect(doubtLine('educate', 'Will it sting on broken skin?')).toBeNull()
    expect(doubtLine('sell', 'ok')).toBeNull()
    const withD = endingWriterPrompt({ note: 'n', goal: 'sell', plan, script: ['a', 'b', 'c', 'd'], doubt: 'Will it sting on broken skin?' })
    const without = endingWriterPrompt({ note: 'n', goal: 'sell', plan, script: ['a', 'b', 'c', 'd'] })
    expect(withD).toContain('Will it sting on broken skin?')
    expect(without).not.toContain('doubt')
    expect(endingWriterPrompt({ note: 'n', goal: 'educate', plan, script: ['a', 'b', 'c', 'd'], doubt: 'Will it sting on broken skin?' })).toBe(endingWriterPrompt({ note: 'n', goal: 'educate', plan, script: ['a', 'b', 'c', 'd'] }))
  })
})
