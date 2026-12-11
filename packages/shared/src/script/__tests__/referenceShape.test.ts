import { describe, it, expect } from 'vitest'
import { referenceTopicNote, topicHits, referenceMoves, shapePlanToReference, renderReferenceShape, referenceLead } from '../referenceShape.ts'
import type { BeatPlan, PlanBeat } from '../finalWriter.ts'

const beat = (n: number, role: PlanBeat['role'], text: string, extra: Partial<PlanBeat> = {}): PlanBeat => ({ n, role, source: `s${n}`, ref: `F${n}`, origin: 'her_fact', text, must: !extra.optional, ...extra })
const plan = (beats: PlanBeat[], shape: 'list' | 'story' | null = null): BeatPlan => ({ beats, words: 0, budget: { words: 140, min: 120, max: 155 }, lead: null, support: null, shape })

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
  it('keeps only the move names, never the reference content', () => {
    const m = referenceMoves({ beats: [{ beat: 'Hook: promises a short list of mistakes', goal: 'curiosity', at_sec: 0 }, { beat: 'Mistake one: answering in the order emails arrive', at_sec: 3 }] })
    expect(m.map((x) => x.move)).toEqual(['Hook', 'Mistake one'])
    expect(renderReferenceShape({ beats: [{ beat: 'Mistake one: answering in the order emails arrive', at_sec: 3 }] }, { topic: 'inboxes', seconds: 60, hasCta: false })).not.toMatch(/order emails arrive/)
  })
  it('drops her lines that are off the topic and the answers of a story that left', () => {
    const p = plan([
      beat(1, 'lead', 'I wove my first scarf in bright dyed yarn.', { story: 'a' }),
      beat(2, 'answer', 'Me, and the friend I gave it to.', { story: 'a' }),
      beat(3, 'fact', 'Beginner weaving: warping takes longer than weaving.', { item: 1 }),
      beat(4, 'fact', 'Tension matters more than pattern when weaving.', { item: 2 }),
      beat(5, 'support', 'Our candle shop sold out.', { optional: true }),
    ], 'list')
    const out = shapePlanToReference(p, { format: 'wish_knew', shape: 'list', count: 3, hookPromise: null, beats: [] }, { beats: [{ beat: 'Hook: x' }, { beat: 'Lesson one: y' }, { beat: 'Close: z' }] }, 'beginner weaving')
    expect(out.beats.map((b) => b.text)).toEqual(['Beginner weaving: warping takes longer than weaving.', 'Tension matters more than pattern when weaving.'])
    expect(out.pacing).toEqual(['Hook', 'Lesson one', 'Close'])
  })
  it('leads with the story that touches the topic when the word match found none', () => {
    const sel = referenceLead({ lead: null, support: null, link: null, others: ['a', 'b'] }, [{ id: 'a', text: 'My calendar was double booked.' }, { id: 'b', text: 'I tested three AI summarizers.' }], 'AI summaries')
    expect(sel.lead).toBe('b')
  })
})
