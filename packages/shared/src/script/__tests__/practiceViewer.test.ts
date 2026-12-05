// Lane C step 0: the practice-viewer scoring sheet. Fictional lines only.
import { describe, it, expect } from 'vitest'
import { viewerSheet, ladderParts, VIEWER_WEIGHTS } from '../practiceViewer'

const strong = ['I almost lost the shop in my first year.', 'Every mug cracked in the kiln.', 'But then I slowed the cool down to 12 hours.', 'Now the shop sells 40 mugs a fair.', 'Link in bio for the glaze guide.']
const flat = ['Hello everyone.', 'This is a product.', 'It is good.', 'Buy it.']

describe('practice viewer sheet', () => {
  it('is deterministic and on the 1..5 scale', () => {
    const a = viewerSheet({ lines: strong, support: strong.map(() => 0.9) })
    expect(viewerSheet({ lines: strong, support: strong.map(() => 0.9) })).toEqual(a)
    expect(a.raw).toBeGreaterThanOrEqual(1); expect(a.raw).toBeLessThanOrEqual(5)
    expect(a.overall * 2).toBe(Math.round(a.overall * 2))
  })
  it('scores a laddered, traced script above a flat untraced one', () => {
    expect(viewerSheet({ lines: strong, support: strong.map(() => 0.9) }).raw)
      .toBeGreaterThan(viewerSheet({ lines: flat, support: flat.map(() => 0) }).raw)
  })
  it('reads the ladder: rise, turn, pay-off, close', () => {
    expect(ladderParts(strong)).toEqual({ rise: true, turn: true, payoff: true, close: true })
    expect(ladderParts(flat).turn).toBe(false)
  })
  it('trace counts lines at or above the support bar', () => {
    expect(viewerSheet({ lines: strong, support: [1, 1, 0, 0, null] }).trace).toBe(0.5)
  })
  it('weights sum to 1 and an empty script scores 1', () => {
    expect(Object.values(VIEWER_WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1)
    expect(viewerSheet({ lines: [] }).overall).toBe(1)
  })
})
