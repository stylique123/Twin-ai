// DISCONNECT TEST, ledger row 2: ANGLE_FIT in generation (#1268).
// Fictional fixture only (Juniper Candle Co., made up). No model call.
import { describe, it, expect } from 'vitest'
import { pickAngleCards, angleCardsRecord } from '../../angleFit'
import { EDGE, edgeAfter } from './edge'

const material = [
  { id: 'k1', slot: 'story' as const, text: 'I burned my first batch in a cold garage.' },
  { id: 'k2', slot: 'stance' as const, text: 'Cheap wicks ruin good wax.' },
  { id: 'p1', slot: 'what_it_is' as const, text: 'A soy candle in a tin.' },
]

/** What the edge writes to the blueprint (index.ts: `if (angleFitOn) angleCardsRec = ...`; `if (angleCardsRec) bp.angle_cards = ...`). */
function blueprintFor(on: boolean): Record<string, unknown> {
  const bp: Record<string, unknown> = {}
  const cards = pickAngleCards({ goal: 'sell', hasProduct: true, material })
  const rec = on ? angleCardsRecord(cards) : null
  if (rec) bp.angle_cards = rec
  return bp
}

describe('ANGLE_FIT disconnect', () => {
  it('one path: no env switch and no request field turns it off', () => {
    expect(EDGE).not.toContain('ANGLE_FIT_KILL')
    expect(EDGE).not.toMatch(/\bangleFitOn\b/)
    expect(EDGE).not.toContain('angle_fit?:')
  })
  it('the blueprint carries three angle cards', () => {
    const on = blueprintFor(true)
    expect(Array.isArray(on.angle_cards)).toBe(true)
    expect((on.angle_cards as unknown[]).length).toBe(3)
  })
  it('the edge always makes the call and saves the record', () => {
    expect(EDGE).toContain('angleCardsRec = angleCardsRecord(cards)')
    expect(EDGE).toContain('if (angleCardsRec) bp.angle_cards = angleCardsRec')
  })
})
