import { describe, it, expect } from 'vitest'
import { showKindOf, showScenesFor, applyProductShots, productShotBrief, proofShot, heroShot } from '../productShots'

// Shapes taken from production scripts, 7-10 Dec 2026 (read-only).
const balm = [
  { section: 'Hook', line: 'The first time I poured Melt Balm into tins, every tin set with a crack.', camera: 'front', action_posing: 'Lean in toward the lens and hold eye contact.' },
  { section: 'Problem', line: 'My sister scrubbed her mascara off every night and her skin paid for it.', camera: 'front', action_posing: 'Open both hands, palms up.' },
  { section: 'Product Introduction', line: 'Melt Balm is a cleansing balm that rinses off with warm water.', camera: 'back', action_posing: 'Pick up the tin and hold it steady at chest height, angled slightly toward the lens.' },
  { section: 'CTA', line: 'The link is in my bio.', camera: 'front', action_posing: 'Point down.' },
]
const flowdesk = [
  { section: 'Hook', line: 'Our first paying customer found a bug in forty minutes.', camera: 'front', action_posing: 'Lean in toward the lens and hold eye contact.' },
  { section: 'Story', line: 'I fixed it live while she watched, inside FlowDesk.', camera: 'front', action_posing: 'Open both hands, palms up.' },
  { section: 'Result', line: 'FlowDesk now shows who is answering on every card.', camera: 'front', action_posing: 'Nod once.' },
  { section: 'CTA', line: 'Try it free, link below.', camera: 'front', action_posing: 'Point down.' },
]

describe('showKindOf: one table for how a product is shown', () => {
  it('maps types the way they are filmed (a course is a screen, not an object)', () => {
    expect(showKindOf('PHYSICAL_PRODUCT', 'UNKNOWN').kind).toBe('in_hand')
    expect(showKindOf('SAAS', 'SOMETIMES')).toEqual({ kind: 'second_screen', device: 'laptop', from: 'type' })
    expect(showKindOf('APP', 'UNKNOWN').device).toBe('second_phone')
    expect(showKindOf('COURSE', 'UNKNOWN').kind).toBe('second_screen')
    expect(showKindOf('COMMUNITY', 'ALWAYS').kind).toBe('second_screen')
    expect(showKindOf('BUSINESS', 'ALWAYS').kind).toBe('at_work')
    expect(showKindOf('SERVICE', 'ALWAYS').kind).toBe('talk_only')
    expect(showKindOf('OTHER', 'ALWAYS').kind).toBe('talk_only')
  })
  it('a NEVER she gave keeps it off camera, and her answer at Create wins over everything', () => {
    expect(showKindOf('SAAS', 'NEVER').kind).toBe('talk_only')
    expect(showKindOf('SAAS', 'NEVER', 'second_phone')).toEqual({ kind: 'second_screen', device: 'second_phone', from: 'answer' })
    expect(showKindOf('PHYSICAL_PRODUCT', 'ALWAYS', 'cant_now').kind).toBe('talk_only')
    expect(showKindOf('PHYSICAL_PRODUCT', 'ALWAYS', 'nonsense').kind).toBe('in_hand')
  })
  it('scenes by goal: sell shows it twice, every other goal once, talk-only never', () => {
    expect(showScenesFor('sell', 'in_hand')).toBe(2)
    expect(showScenesFor('educate', 'second_screen')).toBe(1)
    expect(showScenesFor('sell', 'talk_only')).toBe(0)
  })
})

describe('applyProductShots', () => {
  it('a held product: the selfie move leaves the back camera, the proof is a back-camera close-up, the hook holds it (sell)', () => {
    const r = applyProductShots(balm, { productName: 'Melt Balm', pick: showKindOf('PHYSICAL_PRODUCT', 'ALWAYS'), shape: 'jar', goal: 'sell' })
    expect(r.reason).toBe('shown')
    expect(r.shown).toEqual([0, 2])
    expect(r.script[2].camera).toBe('back')
    expect(r.script[2].action_posing).toMatch(/^Flip to the back camera\. Close to the lens, open the Melt Balm/)
    expect(r.script[2].action_posing).not.toMatch(/chest height/)
    expect(r.script[0].camera).toBe('front')
    expect(r.script[0].action_posing).toMatch(/Melt Balm already in your hand from the first word/)
    expect(r.script[3].camera).toBe('front')
    // never a spoken line changed
    expect(r.script.map((b) => b.line)).toEqual(balm.map((b) => b.line))
  })

  it('software with no saved screen: a back-camera laptop scene that names no screen it was not told', () => {
    const r = applyProductShots(flowdesk, { productName: 'FlowDesk', pick: showKindOf('SAAS', 'SOMETIMES'), goal: 'sell' })
    expect(r.shown).toEqual([1])
    const b = r.script[1] as Record<string, unknown>
    expect(b.camera).toBe('back')
    expect(b.action_posing).toMatch(/over your shoulder/)
    expect(b.set_up_first).toBe('Open FlowDesk on your laptop at the screen where you do what this line says before this take.')
    expect(String(b.action_posing)).not.toMatch(/screen record/i)
    // the second line about it stays her face (sell = 2 scenes, but a screen is never in the hook)
    expect(r.script[2].camera).toBe('front')
  })

  it('a saved screen is named, picked by the words of the line', () => {
    const r = applyProductShots(flowdesk, { productName: 'FlowDesk', pick: showKindOf('SAAS', 'ALWAYS'), goal: 'educate', screens: ['pricing page: three plans', 'live inbox: tickets you fixed while customers watched'] })
    expect((r.script[1] as Record<string, unknown>).set_up_first).toMatch(/at the live inbox before this take/)
  })

  it('an app on a second phone, with her own way to show it', () => {
    const shot = proofShot({ productName: 'RoastLog App', pick: showKindOf('APP', 'UNKNOWN'), showAction: 'log a roast and show the curve' })
    expect(shot.action).toMatch(/free hand/)
    expect(shot.action).toMatch(/log a roast and show the curve\./)
    expect(shot.set_up_first).toMatch(/your other phone or a tablet/)
  })

  it('talk only: every show direction about the product goes back to her face', () => {
    const s = [{ section: 'Hook', line: 'x' }, { section: 'Body', line: 'Melt Balm saved my skin.', camera: 'back', action_posing: 'Hold the tin of Melt Balm up close.' }, { section: 'CTA', line: 'y' }]
    const r = applyProductShots(s, { productName: 'Melt Balm', pick: showKindOf('PHYSICAL_PRODUCT', 'ALWAYS', 'cant_now'), goal: 'sell' })
    expect(r.reason).toBe('talk_only')
    expect(r.removed).toBe(1)
    expect(r.script[1].camera).toBe('front')
  })

  it('a back-camera show the writer already wrote is kept', () => {
    const s = [...balm]
    s[2] = { ...s[2], action_posing: 'Back camera close-up: twist the lid off the tin to reveal the balm.' }
    const r = applyProductShots(s, { productName: 'Melt Balm', pick: showKindOf('PHYSICAL_PRODUCT', 'ALWAYS'), goal: 'educate' })
    expect(r.script[2].action_posing).toBe('Back camera close-up: twist the lid off the tin to reveal the balm.')
    expect((r.script[2] as Record<string, unknown>).in_frame).toBe('The Melt Balm up close in your hands.')
  })

  it('the product never named in the body: nothing invented', () => {
    const s = [{ section: 'Hook', line: 'One thing I learned.' }, { section: 'Body', line: 'Rest more.' }, { section: 'CTA', line: 'Follow.' }]
    const r = applyProductShots(s, { productName: 'FlowDesk', pick: showKindOf('SAAS', 'ALWAYS'), goal: 'educate' })
    expect(r.reason).toBe('not_named')
    expect(r.shown).toEqual([])
  })
})

describe('productShotBrief (what the writer is told before writing)', () => {
  it('names the back-camera scene and the setup, and bans screen recording', () => {
    const t = productShotBrief({ productName: 'FlowDesk', pick: showKindOf('SAAS', 'SOMETIMES') }, 'sell')
    expect(t).toMatch(/SHOWING FLOWDESK \(2 scenes/)
    expect(t).toMatch(/BACK camera/)
    expect(t).toMatch(/never a screen recording or b-roll/)
    expect(t).not.toMatch(/First beat, front camera/) // a screen is never in the hook
  })
  it('sell with a held product opens with it in hand', () => {
    expect(productShotBrief({ productName: 'Melt Balm', pick: showKindOf('PHYSICAL_PRODUCT', 'ALWAYS') }, 'sell')).toContain(heroShot({ productName: 'Melt Balm', pick: showKindOf('PHYSICAL_PRODUCT', 'ALWAYS') }).action)
  })
  it('talk only says so', () => {
    expect(productShotBrief({ productName: 'Coaching', pick: showKindOf('SERVICE', 'NEVER') }, 'sell')).toMatch(/IS NOT SHOWN ON CAMERA/)
  })
})

describe('fillBeatCameras (live-38-3: 22 of 25 scripts shipped beats with no camera)', () => {
  it('a beat with no camera is her face, unless its own action is a back-camera move in the body', async () => {
    const { fillBeatCameras } = await import('../productShots')
    const r = fillBeatCameras([
      { section: 'Hook', line: 'a' },
      { section: 'Body', line: 'b', action_posing: 'Back camera close-up on the glaze.' },
      { section: 'Body', line: 'c', camera: 'back', action_posing: 'x' },
      { section: 'Body', line: '' },
      { section: 'CTA', line: 'd', action_posing: 'Back camera on the mug.' },
    ])
    expect(r.script.map((b) => b.camera)).toEqual(['front', 'back', 'back', undefined, 'front'])
    expect(r.filled).toBe(3)
  })
  it('applyProductShots also fills missing cameras, and counts a twisted lid as showing it', () => {
    const s = [{ section: 'Hook', line: 'Melt Balm hook.' }, { section: 'Body', line: 'Melt Balm is a cleansing balm.', camera: 'back', action_posing: 'Twist the lid off the tin of Melt Balm to reveal the balm inside.' }, { section: 'CTA', line: 'Link below.' }]
    const r = applyProductShots(s, { productName: 'Melt Balm', pick: showKindOf('PHYSICAL_PRODUCT', 'ALWAYS'), goal: 'educate' })
    expect(r.script[0].camera).toBe('front')
    expect(r.script[1].action_posing).toBe('Twist the lid off the tin of Melt Balm to reveal the balm inside.')
  })
})
