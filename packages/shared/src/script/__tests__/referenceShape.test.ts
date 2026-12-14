import { describe, it, expect } from 'vitest'
import { referenceTopicNote, topicHits, referenceLead } from '../referenceShape.ts'

describe('a reference gives the script its shape, never its content', () => {
  it('reads the topic after the format words', () => {
    expect(referenceTopicNote('remix this myth-busting format for coffee storage')).toBe('coffee storage')
    expect(referenceTopicNote('use this process reveal format for one of my mugs')).toBe('one of my mugs')
    expect(referenceTopicNote('remix this hot take structure about AI summaries')).toBe('AI summaries')
    expect(referenceTopicNote('copy the pacing of this rapid label check video for sensitive skin')).toBe('sensitive skin')
  })
  it('matches a topic across word forms', () => {
    expect(topicHits('I tested three AI summarizers on the same issue', 'AI summaries')).toBeGreaterThan(0)
    expect(topicHits('I wove my first scarf in bright dyed yarn', 'small shop support inboxes')).toBe(0)
  })
  it('leads with the story that touches the topic when the word match found none', () => {
    const sel = referenceLead({ lead: null, support: null, link: null, others: ['a', 'b'] }, [{ id: 'a', text: 'My calendar was double booked.' }, { id: 'b', text: 'I tested three AI summarizers.' }], 'AI summaries')
    expect(sel.lead).toBe('b')
  })
})
