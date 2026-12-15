import { describe, it, expect } from 'vitest'
import { messageForOwnAccount, ENOUGH_TO_SOUND_LIKE_YOU } from '../talkingHeadFit'
import { judgeFit, type EarlyLook } from '../../script/referenceGate'

const look = (o: Partial<EarlyLook>): EarlyLook => ({
  someoneTalkingToCamera: null, peopleOnCamera: null, looksAnimated: null, framesLookedAt: 4, ...o,
})

// ⚠️ THIS FIXTURE SAYS 4 AND PRODUCTION SENDS 2. `EARLY_LOOK_FRAMES` in
// worker/src/earlyLookRules.ts is 2, so every real verdict rests on two still
// pictures. The fixture is not wrong -- judgeFit must work at any count -- but
// nobody reading only this file would learn how thin the real evidence is.

describe('judgeFit — what was actually seen', () => {
  it('a person talking to camera fits', () => {
    expect(judgeFit(look({ someoneTalkingToCamera: true, peopleOnCamera: 'one' })))
      .toEqual({ verdict: 'fits', reason: 'TALKING_TO_CAMERA', framesLookedAt: 4 })
  })

  // ⚖️ THE PODCAST CASE. Excluding `multiple` outright would refuse interviews
  // to catch sketches; what makes a skit a skit is that nobody addresses camera.
  it('two people talking to camera still fits', () => {
    expect(judgeFit(look({ someoneTalkingToCamera: true, peopleOnCamera: 'multiple' })).verdict).toBe('fits')
  })

  it('a skit — people on camera, none of them addressing it — does not fit', () => {
    expect(judgeFit(look({ someoneTalkingToCamera: false, peopleOnCamera: 'multiple' })))
      .toEqual({ verdict: 'does_not_fit', reason: 'NOBODY_TALKING_TO_CAMERA', framesLookedAt: 4 })
  })

  it('nobody on camera does not fit', () => {
    expect(judgeFit(look({ peopleOnCamera: 'none', someoneTalkingToCamera: true })).reason).toBe('NOBODY_ON_CAMERA')
  })

  // ⚠️ ORDER IS THE RULE. Animation is checked before anything else, because a
  // cartoon can appear to talk to camera all day and there is still no person.
  it('animation beats an apparent talking-to-camera answer', () => {
    expect(judgeFit(look({ looksAnimated: true, someoneTalkingToCamera: true, peopleOnCamera: 'one' })))
      .toEqual({ verdict: 'does_not_fit', reason: 'ANIMATED', framesLookedAt: 4 })
  })
})

describe('judgeFit — not knowing is not a no', () => {
  it('all-null is unsure, never does_not_fit', () => {
    expect(judgeFit(look({}))).toEqual({ verdict: 'unsure', reason: 'CANNOT_TELL', framesLookedAt: 4 })
  })

  // ⚠️ ABSENT IS NOT ZERO. If `looksAnimated: null` were read as false the
  // verdict would be unchanged here, but if `peopleOnCamera: null` were read as
  // 'none' this would wrongly say does_not_fit. That is the mistake being pinned.
  it('an unknown people count does not become "nobody"', () => {
    expect(judgeFit(look({ peopleOnCamera: null, someoneTalkingToCamera: null })).verdict).toBe('unsure')
  })

  it('zero frames is unsure however confident the other fields read', () => {
    expect(judgeFit(look({ framesLookedAt: 0, someoneTalkingToCamera: false, peopleOnCamera: 'none' })))
      .toEqual({ verdict: 'unsure', reason: 'NOTHING_LOOKED_AT', framesLookedAt: 0 })
  })

  // ⚠️ NaN < 1 IS FALSE, so a bare `< 1` test would let NaN through as a look.
  it('a NaN frame count is nothing looked at, not a look', () => {
    expect(judgeFit(look({ framesLookedAt: Number.NaN, someoneTalkingToCamera: false })).reason)
      .toBe('NOTHING_LOOKED_AT')
  })
})

describe('the creator’s own account — option 3', () => {
  // ⚠️ THE WHOLE POINT OF OPTION 3. The account message is a FACT ABOUT THEIR
  // VIDEOS, not a verdict on them. "Twin isn't for you" must never appear while
  // we did find something usable.
  it('a thin account is told the count, not that Twin is not for them', () => {
    const m = messageForOwnAccount({ usable: 3, checked: 6 })
    expect(m.kind).toBe('thin')
    expect(m.headline).toBe('We could only read 3 of the 6 videos we looked at clearly enough to learn from')
    expect(m.detail).toBe('Twin will keep learning as you post.')
    expect(`${m.headline} ${m.detail}`.toLowerCase()).not.toContain('not for you')
  })

  // ⚠️ THE SAMPLE SIZE IS THE HONESTY. Twin does not watch every video on an
  // account — frames cost a download each. "We found 3 videos" told someone with
  // forty videos a fact about their whole account that nobody measured.
  it('names how many were actually looked at, never implying the whole account', () => {
    const m = messageForOwnAccount({ usable: 3, checked: 6 })
    expect(m.headline).toContain('6 videos we looked at')
    expect(m.headline).not.toMatch(/^We found/)
  })

  it('one video looked at reads as "video", not "videos"', () => {
    expect(messageForOwnAccount({ usable: 0, checked: 1 }).headline)
      .toBe('We could not read any of the 1 video we looked at clearly enough to learn from')
  })

  // ⚠️ THE DETECTOR IS WHAT FAILS, SO THE SENTENCE MUST NOT INSTRUCT HER.
  // "Post one video where you talk straight to the camera" was measured wrong
  // on 10 of 10 accounts, Hormozi included at 1 usable of 6 — an account that
  // is nothing BUT talking to camera. Telling a creator to fix Twin's false
  // negative reads as a permanent statement about her account, not a retryable
  // refusal. Every branch that speaks must locate the limit in OUR reading.
  it('never tells the creator to post, film, or scan again — on any branch', () => {
    for (const [usable, checked] of [[0, 1], [0, 6], [1, 6], [3, 6]] as const) {
      const m = messageForOwnAccount({ usable, checked })
      const said = `${m.headline} ${m.detail}`.toLowerCase()
      for (const blame of ['post one', 'scan again', 'straight to the camera', 'come back']) {
        expect(said).not.toContain(blame)
      }
      expect(said).toContain('we could')
    }
  })

  // ⚖️ AND IT STAYS TRUE AFTER THE DETECTOR IS FIXED. A better detector does
  // not make this sentence a lie; it makes it report a bigger number. That is
  // the test that the wording is a measurement and not a promise.
  it('the same sentence survives a better detector, reporting a better number', () => {
    expect(messageForOwnAccount({ usable: 1, checked: 6 }).headline)
      .toBe('We could only read 1 of the 6 videos we looked at clearly enough to learn from')
    expect(messageForOwnAccount({ usable: 4, checked: 6 }).headline)
      .toBe('We could only read 4 of the 6 videos we looked at clearly enough to learn from')
  })

  // ⚖️ THE ZERO CASE STILL SAYS NO — but as a measurement of what WE could
  // read, not a verdict on the person, and it names the sample it read.
  it('zero usable says no and names the sample, without naming a culprit', () => {
    const m = messageForOwnAccount({ usable: 0, checked: 6 })
    expect(m.kind).toBe('none')
    expect(m.headline).toBe('We could not read any of the 6 videos we looked at clearly enough to learn from')
    expect(m.detail).toBe('Twin will keep learning as you post.')
  })

  it('a healthy account is shown nothing at all', () => {
    const m = messageForOwnAccount({ usable: ENOUGH_TO_SOUND_LIKE_YOU, checked: 30 })
    expect(m).toEqual({ kind: 'fine', headline: '', detail: '' })
  })

  // ⚠️ A SCAN THAT CHECKED NOTHING IS NOT A SCAN THAT FOUND NOTHING. We have no
  // standing to tell somebody about videos we never looked at.
  it('checked zero is silent, NOT the zero-usable rejection', () => {
    expect(messageForOwnAccount({ usable: 0, checked: 0 }).kind).toBe('fine')
  })
})
