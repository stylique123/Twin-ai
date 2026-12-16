import { describe, expect, it } from 'vitest'
import { joinSpoken } from './joinSpoken'

describe('joinSpoken', () => {
  it('puts what was said after what was typed with one space', () => {
    expect(joinSpoken('I sold out ', 'on Saturday')).toBe('I sold out on Saturday')
  })
  it('starts from nothing', () => { expect(joinSpoken('', ' hello ')).toBe('hello') })
  it('keeps the typed text when nothing was said', () => { expect(joinSpoken('typed', '  ')).toBe('typed') })
})
