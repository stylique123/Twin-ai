import { describe, expect, it } from 'vitest'
import { leadsNextStepQuestion, NEXT_STEP_KEY, spokenCta, requestUnanswered, addedToBeat } from '../finalWriter.js'

describe('quality to 7 (offline blind live-38, 10 Dec)', () => {
  it('a leads request with no call to action asks for her next step, and her answer is keyed as one', () => {
    const q = leadsNextStepQuestion({ note: 'the kinds of shared inbox setups small teams pick', goal: 'leads' })
    expect(NEXT_STEP_KEY.test(q.key)).toBe(true)
    expect(q.question).toMatch(/what should a viewer do next/i)
  })
  it('the call to action on file is said as a sentence with her words only', () => {
    expect(spokenCta('Calm Cream, 50 ml jar, link in bio', 'Calm Cream')).toBe('Calm Cream is at the link in my bio.')
    expect(spokenCta('Tide Mug, next batch drops in the shop, link in bio', 'Tide Mug')).toBe('The next batch drops in the shop, and Tide Mug is at the link in my bio.')
    expect(spokenCta('FlowDesk free 14-day trial, link in bio', 'FlowDesk')).toBe("FlowDesk's free 14-day trial is at the link in my bio.")
    expect(spokenCta('Book a call at the link', null)).toBe('Book a call at the link')
  })
  it('a topic question her material does not answer is unanswered; a story request about her is not a question', () => {
    const items = [{ ref: 'F1', id: 'a', origin: 'her_fact', text: 'When I read a label, I look for fragrance first.', layer: 'fact' as const }]
    expect(requestUnanswered('what the latest shared inbox update means for small teams', items)).not.toBeNull()
    expect(requestUnanswered('how I started weaving', items)).toBeNull()
  })
  it('a number said in words, and a past form, are hers', () => {
    expect(addedToBeat('It is twenty-eight dollars for a fifty milliliter jar.', ['Calm Cream is $28 for a 50 ml jar.']).numbers).toEqual([])
    expect(addedToBeat('I had to throw out forty jars.', ['I threw out forty jars.']).words).toEqual([])
  })
})
