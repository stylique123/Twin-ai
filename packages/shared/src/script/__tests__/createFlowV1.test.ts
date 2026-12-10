import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { mapGoal, productRole, ENDING, ingredientOf, targetSecondsV1, validateV1, referenceUnreadStop, angleFromDirection, V1_OF } from '../createFlowV1'

const none = { hasProduct: false, hasStory: false }

describe('create flow v1: goal map', () => {
  it('maps the six goals the screen shows', () => {
    expect(mapGoal('sell', none)).toBe('sell')
    expect(mapGoal('leads', none)).toBe('leads')
    expect(mapGoal('teach', none)).toBe('educate')
    expect(mapGoal('story', none)).toBe('personal_brand')
    expect(mapGoal('conversation', none)).toBe('conversations')
    expect(mapGoal('nonsense', none)).toBeNull()
  })
  it('decide picks from what she gave', () => {
    expect(mapGoal('decide', { hasProduct: true, productHasOffer: true, hasStory: true })).toBe('sell')
    expect(mapGoal('decide', { hasProduct: true, productHasOffer: false, hasStory: true })).toBe('personal_brand')
    expect(mapGoal('decide', { hasProduct: false, hasStory: false, note: 'how I price my cakes' })).toBe('educate')
    expect(mapGoal('decide', none)).toBe('personal_brand')
  })
  it('round-trips to the goal she picked', () => {
    for (const g of ['sell', 'leads', 'teach', 'story', 'conversation']) expect(V1_OF[mapGoal(g, none)!]).toBe(g)
  })
})

describe('create flow v1: product role per goal', () => {
  it('sell is the offer, price only if saved; leads never shows a price', () => {
    expect(productRole('sell', true)).toMatchObject({ role: 'offer', price: 'only_saved', pitch: true, disclosure: true, claimRules: true })
    expect(productRole('leads', true)).toMatchObject({ role: 'signup', price: 'never', pitch: true })
  })
  it('teach and story never pitch; conversation does not name it', () => {
    expect(productRole('educate', true)).toMatchObject({ role: 'tool', pitch: false, price: 'never' })
    expect(productRole('personal_brand', true)).toMatchObject({ role: 'tool', pitch: false })
    expect(productRole('conversations', true).role).toBe('none')
  })
  it('disclosure and claim rules are always on', () => {
    for (const g of ['sell', 'leads', 'educate', 'personal_brand', 'conversations'] as const) {
      expect(productRole(g, true).disclosure).toBe(true)
      expect(productRole(g, true).claimRules).toBe(true)
    }
  })
  it('one ending per goal; conversation ends on one viewer question', () => {
    expect(ENDING.conversations).toBe('one_viewer_question')
    expect(ENDING.educate).toBe('save_this')
  })
})

describe('create flow v1: request', () => {
  it('sell and leads need her product', () => {
    expect(validateV1({ goal: 'sell' })?.field).toBe('selected_product_id')
    expect(validateV1({ goal: 'leads', selected_product_id: 'p1' })).toBeNull()
    expect(validateV1({ goal: 'teach' })).toBeNull()
  })
  it('rejects a bad start, goal or length', () => {
    expect(validateV1({ start: 'tv' })?.field).toBe('start')
    expect(validateV1({ goal: 'win' })?.field).toBe('goal')
    expect(validateV1({ target_seconds: 45 })?.field).toBe('target_seconds')
    expect(validateV1({ target_seconds: 'same' })).toBeNull()
  })
  it('"same" follows the reference length', () => {
    expect(targetSecondsV1('same', 28)).toBe(30)
    expect(targetSecondsV1('same', 62)).toBe(60)
    expect(targetSecondsV1('same', 140)).toBe(90)
    expect(targetSecondsV1('same', null)).toBe(60)
    expect(targetSecondsV1(90, null)).toBe(90)
  })
  it('an unread reference is a stop with no charge', () => {
    expect(referenceUnreadStop()).toMatchObject({ flow_step: 'stop', reason: 'reference_unread', refunded: false })
  })
  it('the picked direction becomes the angle', () => {
    expect(angleFromDirection({ kind: 'feeling_story', gist: 'the night I almost quit' })).toEqual({ kind: 'feeling_story', gist: 'the night I almost quit' })
    expect(angleFromDirection({})).toBeNull()
  })
  it('questions map to the 4 ingredients', () => {
    expect(ingredientOf({ key: 'mn:fo:request:x:moment:almost_quit' })).toBe('problem')
    expect(ingredientOf({ kind: 'steps' })).toBe('proof')
    expect(ingredientOf({ kind: 'opinion' })).toBe('payoff')
    expect(ingredientOf({ key: 'hook' })).toBe('hook')
  })
})

const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
describe('create flow v1: the edge', () => {
  const spendAt = EDGE.indexOf("await admin.rpc('spend_credits'")
  it('checks the fields and maps the goal before anything is spent', () => {
    const v = EDGE.indexOf('const v1Err = validateV1(')
    const g = EDGE.indexOf('if (goalResolved) body.goal = goalResolved')
    expect(v).toBeGreaterThan(0); expect(g).toBeGreaterThan(v); expect(g).toBeLessThan(spendAt)
    // The goal is mapped before the first reader of body.goal.
    expect(g).toBeLessThan(EDGE.indexOf('purposeOfGoal(body.goal)'))
  })
  it('an unread reference stops before the charge, and a replay charges nothing', () => {
    const ru = EDGE.indexOf('json({ ...referenceUnreadStop(), ...v1GoalOut })')
    const rp = EDGE.indexOf("json({ ...prior, flow_step: 'write', replayed: true, charged: 0 })")
    expect(ru).toBeGreaterThan(0); expect(ru).toBeLessThan(spendAt)
    expect(rp).toBeGreaterThan(0); expect(rp).toBeLessThan(spendAt)
  })
  it('"same" is resolved from the measured reference length', () => {
    expect(EDGE).toContain("body.target_seconds = targetSecondsV1('same', ref?.duration_sec ?? null)")
  })
})
