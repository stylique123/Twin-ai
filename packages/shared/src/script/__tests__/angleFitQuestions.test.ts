import { describe, it, expect } from 'vitest'
import { pickAngleCards, angleCardsRecord, ANGLE_IDS, ANGLE_SPECS, GOAL_ANGLES, angleCandidates } from '../angleFit'
import { isForbiddenPiece } from '../questionUsefulness'
import { HOOK_SHAPE_IDS } from '../hooks/hookShapes'
import { needCheck } from '../itemFormat'

// Fictional fixture: Juniper Candle Co., a made-up candle maker.
const material = [
  { id: 'k1', slot: 'story' as const, text: 'I burned my first batch in a cold garage.' },
  { id: 'k2', slot: 'stance' as const, text: 'Cheap wicks ruin good wax.' },
  { id: 'p1', slot: 'what_it_is' as const, text: 'A soy candle in a tin.' },
]

describe('angle fit', () => {
  it('uses the eight existing angle kinds and real hook shapes, never the timely shape', () => {
    expect(ANGLE_IDS).toHaveLength(8)
    for (const a of ANGLE_IDS) for (const s of ANGLE_SPECS[a].shapes) {
      expect(HOOK_SHAPE_IDS).toContain(s)
      expect(s).not.toBe('timely')
    }
  })
  it('never offers an off-goal angle', () => {
    expect(GOAL_ANGLES.entertain).not.toContain('offer')
    const cards = pickAngleCards({ goal: 'entertain', hasProduct: true, material })
    for (const c of cards) expect(GOAL_ANGLES.entertain).toContain(c.angle)
  })
  it('three cards, three different shapes, fewest gaps first', () => {
    const cards = pickAngleCards({ goal: 'sell', hasProduct: true, material })
    expect(cards).toHaveLength(3)
    expect(new Set(cards.map((c) => c.shape)).size).toBe(3)
    const gaps = cards.map((c) => c.gaps.length)
    expect([...gaps].sort((a, b) => a - b)).toEqual(gaps)
  })
  it('opening is her words verbatim or a slot marker', () => {
    const cards = pickAngleCards({ goal: 'personal_brand', hasProduct: false, material })
    const texts = material.map((m) => m.text)
    for (const c of cards) {
      if (c.opening.source === 'material') expect(texts).toContain(c.opening.text)
      else expect(c.opening.marker).toMatch(/^\[[A-Z_]+\]$/)
    }
    const empty = pickAngleCards({ goal: 'educate', hasProduct: false, material: [] })
    for (const c of empty) expect(c.opening.source).toBe('slot')
  })
  it('product angles drop when there is no product; record carries no text', () => {
    expect(angleCandidates('sell', false)).not.toContain('offer')
    const rec = JSON.stringify(angleCardsRecord(pickAngleCards({ goal: 'sell', hasProduct: true, material })))
    for (const m of material) expect(rec).not.toContain(m.text)
  })
})

