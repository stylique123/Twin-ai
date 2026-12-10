// IN HER VOICE (owner, 11 Dec): her sentence length and her own phrases, measured, never a fact.
import { describe, it, expect } from 'vitest'
import { herVoice, petPhrasesFrom, renderHerVoice, voiceMatch } from '../herVoice'

const SAMPLES = [
  "Here's the thing about roast dates. Honestly, the date on the bag tells you more than the fancy name on the front.",
  "I check every batch by smell before it goes in a bag, which my neighbours find a bit odd. Honestly, it's the best test I've got.",
  "If your beans taste flat, here's the thing: they're probably just old. Keep them in a jar, away from the light, and use them within a month.",
  "You don't need a scale to start, you know. Honestly, a spoon and a little patience will get you most of the way.",
  "Here's the thing nobody tells you about light roast. It wants hotter water than you think, and it rewards you for it.",
]

describe('her voice', () => {
  it('counts phrases she says in several videos, never glue words', () => {
    const p = petPhrasesFrom(SAMPLES, 2).map((x) => x.text)
    expect(p).toContain("here's the thing")
    expect(p.every((x) => !/^(?:the|and|of the)$/.test(x))).toBe(true)
  })
  it('prefers the mined profile (PR 1500) when present', () => {
    const v = herVoice({ transcripts: 12, sentence_words: { median: 11, p75: 16 }, pet_phrases: [{ text: 'Real talk', videos: 5 }] }, SAMPLES)
    expect(v).toEqual({ sources: 12, median: 11, p75: 16, phrases: ['real talk'] })
  })
  it('fails open: nothing measured, nothing rendered', () => {
    expect(herVoice(null, [])).toBeNull()
    expect(renderHerVoice(null)).toBe('')
    expect(herVoice({}, ['One line only.'])).toBeNull()
  })
  it('never asks a clipped talker for fragments', () => {
    const t = renderHerVoice({ sources: 5, median: 4, p75: 5, phrases: [] })
    expect(t).toMatch(/full sentence with a subject and a verb/)
    expect(t).not.toMatch(/about 4 words, rarely/)
  })
  it('renders no fact of hers: only lengths and her phrases', () => {
    const t = renderHerVoice(herVoice(null, SAMPLES, { minVideos: 2 }))
    expect(t).toMatch(/HER RHYTHM/)
    expect(t).toMatch(/"here's the thing"/)
    expect(t).not.toMatch(/roast|beans|scale/)
  })
  it('measures a script against her rhythm', () => {
    const v = herVoice(null, SAMPLES, { minVideos: 2 })!
    const m = voiceMatch(["Here's the thing about stale beans.", 'Keep them in a jar and use them within a month.'], v)!
    expect(m.phrases_used).toContain("here's the thing")
    expect(m.drift).toBeGreaterThanOrEqual(0)
  })
})
