import { describe, it, expect } from 'vitest'
import { optionsBlock, isHidden } from '../productOptions'

const rows = [
  { label: '8 oz', price_text: '$12.50', enabled: true },
  { label: '16 oz', price_text: '$20', enabled: true },
  { label: 'Gift set', price_text: '$40', enabled: false },
]
describe('options and prices for the writer', () => {
  it('names each option with its own price, skips switched-off rows', () => {
    const b = optionsBlock(rows, [])
    expect(b).toContain('- 8 oz: $12.50')
    expect(b).toContain('- 16 oz: $20')
    expect(b).not.toContain('Gift set')
  })
  it('price off keeps the names, options off gives nothing', () => {
    expect(optionsBlock(rows, ['price'])).not.toContain('$')
    expect(optionsBlock(rows, ['options'])).toBe('')
  })
  it('no rows, or all off, gives nothing', () => {
    expect(optionsBlock([], [])).toBe('')
    expect(optionsBlock([{ label: 'x', enabled: false }], [])).toBe('')
    expect(isHidden(null, 'price')).toBe(false)
  })
})
