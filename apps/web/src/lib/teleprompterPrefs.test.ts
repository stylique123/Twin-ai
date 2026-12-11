// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { loadTextSize, saveTextSize, TEXT_SIZES, SPEED_LABEL } from './teleprompterPrefs'

beforeEach(() => localStorage.clear())
describe('teleprompter text size', () => {
  it('starts at M and remembers the last size', () => {
    expect(TEXT_SIZES[loadTextSize(1)]).toBe('M')
    saveTextSize(3)
    expect(TEXT_SIZES[loadTextSize(1)]).toBe('XL')
  })
  it('ignores a broken value', () => {
    localStorage.setItem('twin.rec.textSize', '9')
    expect(loadTextSize(1)).toBe(1)
  })
  it('speeds read Slower / Natural / Faster', () => {
    expect(Object.values(SPEED_LABEL)).toEqual(['Slower', 'Natural', 'Faster'])
  })
})
