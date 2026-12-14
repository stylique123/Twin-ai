import { describe, it, expect } from 'vitest'
import { splitSentences, sentenceStats, petPhrases, verbatimOnly, voiceMinedFrom, buildBestLinesPrompt, parseBestLines } from '../voiceMined.js'
import { remineSweepEnabled } from '../nicheBrain/remineSweepParse.js'

const T = [
  "Here's the thing about glaze. I ruined forty mugs in one firing! Nobody tells you the kiln lies.",
  "Okay so here's the thing about clay. Wedge it longer than you think. My first bowl cracked in half.",
  "Here's the thing about pricing. I charged twelve dollars and lost money on every mug.",
  'Let me show you my studio. The wheel is old but it works.',
]

describe('her voice record from her own transcripts', () => {
  it('splits sentences and counts their length', () => {
    expect(splitSentences(T[0]!)).toEqual(["Here's the thing about glaze.", 'I ruined forty mugs in one firing!', 'Nobody tells you the kiln lies.'])
    const s = sentenceStats(T)
    expect(s.median).toBeGreaterThanOrEqual(4)
    expect(s.p75).toBeGreaterThanOrEqual(s.median)
  })

  it('finds the phrase she repeats across videos, longest form only', () => {
    const p = petPhrases(T)
    expect(p[0]).toEqual({ text: "here's the thing about", videos: 3 })
    expect(p.some((x) => x.text === "here's the thing")).toBe(false)
  })

  it('needs 3 videos and skips function-word-only grams', () => {
    expect(petPhrases(T.slice(0, 2))).toEqual([])
    expect(petPhrases(['it is in the box. ok go.', 'it is in the box. fine.', 'it is in the box. yes.']).map((x) => x.text)).not.toContain('it is in the')
  })

  it('keeps a best line only if it is word-for-word hers, returning her text', () => {
    const kept = verbatimOnly([
      { text: 'i ruined forty mugs in one firing', video: 0 }, // case/punctuation differ: kept as HER sentence
      { text: 'I ruined fifty mugs in one firing!', video: 0 }, // a changed number: dropped
      { text: 'The kiln always lies to beginners.', video: 0 }, // reworded: dropped
      { text: 'I charged twelve dollars and lost money on every mug.', video: 9 }, // wrong video hint: still found
      { text: 'Too short', video: 1 },
    ], T)
    expect(kept).toEqual([
      { text: 'I ruined forty mugs in one firing!', video: 0 },
      { text: 'I charged twelve dollars and lost money on every mug.', video: 2 },
    ])
  })

  it('keeps a clause exactly as she said it', () => {
    const kept = verbatimOnly([{ text: 'Wedge it longer than you think', video: 1 }], T)
    expect(kept).toEqual([{ text: 'Wedge it longer than you think.', video: 1 }])
  })

  it('builds the whole record; a failed model pick still keeps the counted parts', () => {
    const vm = voiceMinedFrom(T, [], new Date('2026-12-11T00:00:00Z'))
    expect(vm.version).toBe(1)
    expect(vm.transcripts).toBe(4)
    expect(vm.best_lines).toEqual([])
    expect(vm.pet_phrases.length).toBeGreaterThan(0)
  })

  it('numbers the transcripts in the prompt and parses the reply defensively', () => {
    expect(buildBestLinesPrompt(['a b c', '', 'd e f'])).toContain('[2] d e f')
    expect(parseBestLines(null)).toEqual([])
    expect(parseBestLines({ lines: [{ text: 'x', video: 1 }, 'junk'] })).toEqual([{ text: 'x', video: 1 }])
  })
})

describe('re-mine sweep switch', () => {
  it('is on unless REMINE_SWEEP=false', () => {
    expect(remineSweepEnabled(undefined)).toBe(true)
    expect(remineSweepEnabled('false')).toBe(false)
  })
})
