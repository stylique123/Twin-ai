import { describe, it, expect } from 'vitest'
import { appendSpoken } from './MicButton'

describe('a spoken phrase joins what is typed', () => {
  it('adds with one space, trims, and ignores silence', () => {
    expect(appendSpoken('I roast on Mondays', ' and it smells great ')).toBe('I roast on Mondays and it smells great')
    expect(appendSpoken('', 'hello')).toBe('hello')
    expect(appendSpoken('keep', '   ')).toBe('keep')
  })
})
