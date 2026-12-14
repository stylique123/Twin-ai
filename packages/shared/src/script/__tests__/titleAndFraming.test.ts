// live38-6 defects (10 Dec): a title cut mid-phrase, and a framing that named both cameras.
import { describe, it, expect } from 'vitest'
import { titleFromHook } from '../planner/spineContract'
import { framingFor, carryBeatActions } from '../shotListSync'

describe('a title cut from a long hook ends on a word that can end it', () => {
  it('never ends on "in my"', () => {
    const t = titleFromHook('I made the first jar of the moisturizer in my kitchen at two in the morning.')
    expect(t === null || !/\b(?:in|my|the|of)$/i.test(t)).toBe(true)
  })
  it('a short hook stays whole', () => {
    expect(titleFromHook('Nobody told me the kiln would crack.')).toBe('Nobody told me the kiln would crack')
  })
})

describe('the framing names the beat camera once', () => {
  it('front beat: no "Back camera" prefix, no other camera named', () => {
    expect(framingFor('front', 'Back camera · Medium close up, front camera')).toBe('Medium close up')
  })
  it('back beat: one prefix, never twice', () => {
    expect(framingFor('back', 'Back camera · Wide shot')).toBe('Back camera · Wide shot')
    expect(framingFor('back', 'Close up on the hands, front camera')).toBe('Back camera · Close up on the hands')
  })
  it('a second resync after the camera moved front clears the old prefix', () => {
    const script = [{ line: 'Hi there friends.', camera: 'back' }]
    const once = carryBeatActions([{ spoken_text: 'Hi there friends.', framing: 'Medium close up' }], script)
    expect(once[0]!.framing).toBe('Back camera · Medium close up')
    const twice = carryBeatActions(once, [{ line: 'Hi there friends.', camera: 'front' }])
    expect(twice[0]!.framing).toBe('Medium close up')
  })
})
