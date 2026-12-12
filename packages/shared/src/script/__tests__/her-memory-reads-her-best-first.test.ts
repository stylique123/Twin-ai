import { describe, it, expect } from 'vitest'
import {
  readHerMemory, pickStories, audiencePhrasesFrom, gapFillerViolations, storyPrompt,
  MAX_AUDIENCE_PHRASES, LOW_STORY_RUNWAY, type KnowledgeRow,
} from '../herMemory'

const NOW = new Date('2026-12-12T12:00:00Z')
const k = (id: string, kind: string, text: string, extra: Partial<KnowledgeRow> = {}): KnowledgeRow =>
  ({ id, kind, text, source: 'transcript', confidence: 0.6, times_seen: 1, used_count: 0, ...extra })

describe('her memory: best first, never newest first', () => {
  const knowledge = [
    k('weak', 'experience', 'I made mugs.', { created_at: '2026-12-12T00:00:00Z' }),
    k('strong', 'experience', 'The first market day I sold nothing, and 2 weeks later I sold out by noon.', { creator_confirmed_at: '2026-12-01T00:00:00Z', times_seen: 3 }),
    k('answer', 'experience', 'When I opened the studio I spent 300 on clay I could not use.', { source: 'asked' }),
    k('used', 'experience', 'I threw 40 cups in one evening for a cafe order.', { used_count: 1, last_used_at: '2026-12-10T00:00:00Z' }),
    k('hidden', 'experience', 'A story she hid from scripts.', { creator_excluded_at: '2026-12-02T00:00:00Z' }),
    k('belief', 'opinion', 'Blue glaze hides bad throwing.'),
    k('offer', 'product', 'Mug set, 4 mugs, ships in a week.'),
  ]
  const m = readHerMemory({ knowledge, now: NOW })

  it('puts her strongest unused story first and the weak one after', () => {
    expect(m.stories[0].id).toBe('strong')
    expect(m.stories.findIndex((s) => s.id === 'weak')).toBeGreaterThan(m.stories.findIndex((s) => s.id === 'answer'))
  })
  it('puts used stories last and never picks one a recent script used', () => {
    expect(m.stories.at(-1)?.id).toBe('used')
    expect(pickStories(m, 10).map((s) => s.id)).not.toContain('used')
  })
  it('never shows a story she hid', () => {
    expect(m.stories.map((s) => s.id)).not.toContain('hidden')
  })
  it('keeps beliefs and offers apart from stories', () => {
    expect(m.beliefs.map((b) => b.id)).toEqual(['belief'])
    expect(m.offers.map((o) => o.id)).toEqual(['offer'])
  })
  it('says she is running low under the runway', () => {
    expect(m.unusedStories).toBe(3)
    expect(m.runningLow).toBe(3 < LOW_STORY_RUNWAY)
    expect(storyPrompt(m, ['market days', 'glazing'])?.ask).toBe(true)
  })
})

describe('story passages fold into one story list', () => {
  it('adds a passage story and drops one that repeats a story she has', () => {
    const m = readHerMemory({
      knowledge: [k('a', 'experience', 'The first market day I sold nothing at all and went home with every mug.')],
      passages: [
        { id: 'p1', kind: 'story', complete: true, text: 'The first market day I sold nothing at all, it rained and nobody stopped.' },
        { id: 'p2', kind: 'story', complete: true, text: 'Last spring a cafe owner asked me for 40 cups in a week and I said yes.' },
        { id: 'p3', kind: 'process', text: 'First I wedge the clay, then I centre it.' },
      ],
      now: NOW,
    })
    expect(m.stories.map((s) => s.id).sort()).toEqual(['a', 'passage:p2'])
  })
})

describe('gap-fillers: audience words, never her facts', () => {
  const reddit = [
    { kind: 'complaint', text: 'Handmade mugs cost too much for what they are', threads: 5 },
    { kind: 'question', text: 'How do you know a mug is food safe?', threads: 3 },
    { kind: 'question', text: 'I bought a mug and it cracked, what do I do?', threads: 9 },
    { kind: 'buying', text: 'Which kiln brand is best', threads: 9 },
    { kind: 'complaint', text: 'A very long complaint that goes on and on about prices and shipping and quality and more words', threads: 8 },
  ]
  it('keeps short complaint and question phrases with no first person, capped', () => {
    const out = audiencePhrasesFrom(reddit)
    expect(out).toEqual(['Handmade mugs cost too much for what they are', 'How do you know a mug is food safe?'])
    expect(out.length).toBeLessThanOrEqual(MAX_AUDIENCE_PHRASES)
  })
  it('flags an audience phrase outside hook and bridge lines', () => {
    const phrases = ['Handmade mugs cost too much for what they are']
    const lines = [
      { role: 'hook', text: 'Handmade mugs cost too much? Here is why.' },
      { role: 'story', text: 'The first market day I sold nothing.' },
      { role: 'payoff', text: 'People say handmade mugs cost too much for what they are.' },
    ]
    expect(gapFillerViolations(lines, phrases)).toEqual([2])
  })
})
