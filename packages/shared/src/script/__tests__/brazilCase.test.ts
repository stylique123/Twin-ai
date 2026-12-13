// Audit 2026-09-29, the Brazil case: a tapped-out fact reached the writer.
import { describe, expect, it } from 'vitest'
import { twinIds } from '../planUse.js'

describe('tapping a fact off takes its twin out too', () => {
  const rows = [
    { id: 'shown', text: 'Offers a signature Brazil roast geared toward espresso, roasted to order' },
    { id: 'twin', text: 'Uses Brazil green coffee roasted for espresso as her signature roast' },
    { id: 'other', text: 'Offers an Ethiopia light roast with blueberry and milk chocolate notes' },
  ]
  it('finds the near-duplicate the card hid', () => {
    const ids = twinIds(rows, 'shown')
    expect(ids).toContain('twin')
    expect(ids).not.toContain('other')
  })
})
