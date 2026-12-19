// 12 Dec real-creator test: 6 of 12 after-scan questions asked a creator for what
// they had already said on camera, because the extracted row kept the setup and
// dropped the ending. Both extraction prompts must ask for the outcome and the
// numbers inside the row text, and the version must move so the sweep re-reads.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EXTRACTOR_VERSION } from '../extractorVersion.js'

const VOICE = readFileSync(new URL('../voice.ts', import.meta.url), 'utf8')
const between = (a: string, b: string) => { const s = VOICE.slice(VOICE.indexOf(a)); return s.slice(0, s.indexOf(b)) }

describe('a story keeps its ending', () => {
  const general = between('const KNOWLEDGE_SYSTEM =', 'export interface RawKnowledgeItem')
  const targeted = between('const TARGETED_SYSTEM =', 'THE QUESTIONS:')

  it('both prompts ask for how it turned out, never an invented one', () => {
    for (const [name, p] of [['general', general], ['targeted', targeted]] as const) {
      expect(p, name).toMatch(/KEEP THE ENDING/)
      expect(p, name).toMatch(/HOW IT TURNED OUT/)
      expect(p, name).toMatch(/never the outcome/)
      expect(p, name).toMatch(/do not supply/)
    }
  })

  it('the general pass keeps every number and the reason behind a view', () => {
    expect(general).toMatch(/EVERY NUMBER they said/)
    expect(general).toMatch(/"opinion" item keeps the REASON/)
  })

  it('the version moved so every stored voice is re-read', () => {
    expect(EXTRACTOR_VERSION).toBeGreaterThanOrEqual(5)
  })
})

// 13 Dec rows-v5: 9 of 15 recurring_ctas were advice, a joke or a template.
describe('a CTA points the viewer at the creator', () => {
  it('both voice prompts define a CTA as an ask aimed at the creator', () => {
    const hits = VOICE.match(/recurring_ctas = only the asks they really repeat that point the viewer AT THEM/g) ?? []
    expect(hits.length).toBe(2)
    expect(VOICE).toMatch(/Advice to viewers .* are NOT CTAs/)
  })
})
