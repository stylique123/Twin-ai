import { describe, it, expect } from 'vitest'
import { passageStoreOn, storyClassifyOn } from '../passageStoreGate.js'

describe('passage store: one flow (owner, 11 Dec)', () => {
  it('stores for every owner unless switched off', () => {
    expect(passageStoreOn('a', '')).toBe(true)
    expect(passageStoreOn('a', 'all')).toBe(true)
    // An old id list no longer narrows it to test owners.
    expect(passageStoreOn('a', 'b, c')).toBe(true)
    expect(passageStoreOn('a', 'off')).toBe(false)
    expect(passageStoreOn('a', ' FALSE ')).toBe(false)
  })
})

describe('story classifier: on for everyone', () => {
  it('runs unless STORY_CLASSIFY=off', () => {
    expect(storyClassifyOn(undefined)).toBe(true)
    expect(storyClassifyOn('')).toBe(true)
    expect(storyClassifyOn('on')).toBe(true)
    expect(storyClassifyOn('off')).toBe(false)
  })
})
