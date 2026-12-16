import { describe, it, expect, vi } from 'vitest'

vi.mock('../db.js', () => ({ db: {} }))
vi.mock('../media.js', () => ({ readReferenceVideoFacts: vi.fn() }))
vi.mock('../env.js', () => ({ env: {} }))

import { factsRow } from '../galleryFacts.js'

// The gallery (0338) shows a row only when its length is KNOWN and <= 90 s.
// A read that finds no length must be stored as a failure, never as a pass.
describe('gallery facts', () => {
  it('stores a read length and the declared language', () => {
    expect(factsRow('a', { durationSec: 41.2, language: 'en' })).toEqual({
      gallery_item_id: 'a', duration_sec: 41.2, language: 'en', failure: null,
    })
  })
  it('a read with no length is a failure with a reason, not a pass', () => {
    const r = factsRow('b', { durationSec: null })
    expect(r.duration_sec).toBeNull()
    expect(r.failure).toBe('no_length')
  })
})
