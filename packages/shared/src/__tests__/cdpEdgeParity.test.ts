// THE CERTIFICATION EXISTS TWICE, AND THE ONE THAT RUNS IS THE INLINED ONE.
//
// ⚠️ `creativeDecisionPlan.ts` HAS THE RULE AND ITS TESTS; `generate-blueprint`
// HAS THE COPY THAT DECIDES WHETHER A CREATOR IS CHARGED. Deno cannot import the
// shared package at deploy time, so a rule proved correct in one file and absent
// from the other is worth nothing to anybody using the product — which is how a
// module can be built, tested and green while production behaviour is unchanged.
//
// ⚖️ SO THIS EXECUTES THE EDGE'S CONDITION RATHER THAN GREPPING FOR IT. A test
// that only matches text passes on a rule that is written and unreachable.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { blankPlan, validateCreativeDecisionPlan, sellWithoutCommercialTarget, SELL_WITHOUT_TARGET } from '../creativeDecisionPlan'
import { assembleCreatorProfile, toPlannerView } from '../profileAssembler'
import type { VideoGoal } from '../videoIntent'
import { VIDEO_GOALS } from '../videoIntent'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const EDGE = readFileSync(join(REPO, 'supabase/functions/generate-blueprint/index.ts'), 'utf8')

/** The edge's decision is `sellWithoutCommercialTarget` itself (one copy since
 *  the clean-up of 10 Dec), with the edge's own offer-presence test. */
type EdgeInput = {
  goal: string
  ownedEntity: unknown
  entities: readonly { relationship?: string | null }[]
  offer?: string | null
}
const present = (x: unknown) =>
  typeof x === 'string' ? x.trim() !== '' && x.trim().toLowerCase() !== 'unspecified' : x != null
const edgeRefuses = (i: EdgeInput): boolean =>
  sellWithoutCommercialTarget({ goal: i.goal, ownedEntity: i.ownedEntity, entities: i.entities, offerPresent: present(i.offer) })

// ⚠️ THIS BUILT A NINE-FIELD LITERAL AND CALLED IT A PLAN. `CreativeDecisionPlan`
//  has eighteen fields; the eight it omitted -- `audienceLevel`, `topic`, `angle`,
//  `format`, `targetSeconds`, `structure`, `hookStrategy`, `productRole`,
//  `restrictions` -- were `undefined` on the object the validator was handed. The
//  parity this file asserts was measured against a shape production cannot hold,
//  and `PRODUCT_ROLE_WITHOUT_PRODUCT` reads `productRole`.
//
//  ⚖️ `blankPlan` IS THE PRODUCTION BUILDER, so the fixture is plan-shaped by
//  construction rather than by my remembering eighteen field names. And `goal`
//  is now a `VideoGoal`, not a `string` laundered through `as never`.
const shared = (goal: VideoGoal, products: string[]) =>
  validateCreativeDecisionPlan(
    { ...blankPlan(goal), products },
    toPlannerView(assembleCreatorProfile({ answers: {} as never, now: '2026-08-17T00:00:00.000Z' })),
  ).map((v) => v.code).includes('SELL_WITHOUT_COMMERCIAL_TARGET')

describe('the edge refuses exactly what the shared validator refuses', () => {
  it('agrees on every goal when there is nothing to sell', () => {
    for (const goal of VIDEO_GOALS) {
      const edge = edgeRefuses({ goal, ownedEntity: null, entities: [] })
      expect(edge, goal).toBe(shared(goal, []))
    }
  })

  it('agrees on every goal when there is something to sell', () => {
    for (const goal of VIDEO_GOALS) {
      const edge = edgeRefuses({ goal, ownedEntity: { name: 'Thing' }, entities: [] })
      expect(edge, goal).toBe(shared(goal, ['p1']))
    }
  })
})

describe('what counts as something to sell', () => {
  it('an affiliate tie counts, because an affiliate may say "go and get it"', () => {
    // ⚠️ READING ONLY THE OWNED ROW WOULD REFUSE A VIDEO THEY ARE ENTITLED TO.
    // An affiliate may not say "ours" and may absolutely point at the thing;
    // those are two different permissions and only one is in question here.
    expect(edgeRefuses({ goal: 'sell', ownedEntity: null, entities: [{ relationship: 'AFFILIATE' }] }))
      .toBe(false)
    expect(edgeRefuses({ goal: 'sell', ownedEntity: null, entities: [{ relationship: 'SPONSOR' }] }))
      .toBe(false)
  })

  it('a review-only tie does not', () => {
    expect(edgeRefuses({ goal: 'sell', ownedEntity: null, entities: [{ relationship: 'REVIEW_ONLY' }] }))
      .toBe(true)
  })

  it('a stated offer counts even with an empty library', () => {
    // ⚖️ THE LIBRARY IS NOT THE ONLY PLACE A PRODUCT CAN LIVE. A creator who
    // typed their offer at onboarding has told us what they sell; refusing them
    // for not having also filled in a second screen would be the system asking
    // to be told twice.
    expect(edgeRefuses({ goal: 'sell', ownedEntity: null, entities: [], offer: 'The Course' }))
      .toBe(false)
  })

  it('and "unspecified" is not an offer', () => {
    expect(edgeRefuses({ goal: 'sell', ownedEntity: null, entities: [], offer: 'unspecified' }))
      .toBe(true)
    expect(edgeRefuses({ goal: 'sell', ownedEntity: null, entities: [], offer: '  ' })).toBe(true)
  })

  it('getting leads never needs one', () => {
    // ⚠️ THE TRAP. "DM me" and "book a call" need no product entity, and a
    // commercial-flag gate would block every coach, consultant and realtor.
    expect(edgeRefuses({ goal: 'leads', ownedEntity: null, entities: [] })).toBe(false)
  })
})

describe('the refusal is placed and worded like the others', () => {
  it('sits above spend_credits, so nothing is charged for our own contradiction', () => {
    const check = EDGE.indexOf("code: 'SELL_WITHOUT_COMMERCIAL_TARGET'")
    const spend = EDGE.indexOf("admin.rpc('spend_credits'")
    expect(check).toBeGreaterThan(-1)
    expect(spend).toBeGreaterThan(-1)
    expect(check).toBeLessThan(spend)
  })

  it('carries the shared validator\'s message and remedies, from one constant', () => {
    const v = validateCreativeDecisionPlan(
      blankPlan('sell'),
      toPlannerView(assembleCreatorProfile({ answers: {} as never, now: '2026-08-17T00:00:00.000Z' })),
    ).find((x) => x.code === 'SELL_WITHOUT_COMMERCIAL_TARGET')!
    expect(v.message).toBe(SELL_WITHOUT_TARGET.message)
    expect(v.remedies).toEqual([...SELL_WITHOUT_TARGET.remedies])
    expect(EDGE).toContain('error: SELL_WITHOUT_TARGET.message,')
    expect(EDGE).toContain('remedies: [...SELL_WITHOUT_TARGET.remedies],')
  })

  it('is logged, because a refusal nobody can count cannot be measured', () => {
    expect(EDGE).toMatch(/event: 'cdp_refused'/)
  })

  it('and the edge runs the shared check, not a copy of it', () => {
    expect(EDGE).toContain("import { sellWithoutCommercialTarget, SELL_WITHOUT_TARGET } from '../_shared/creativeDecisionPlan.ts'")
    expect(EDGE).toContain('if (sellWithoutCommercialTarget({ goal: String(body.goal ?? \'\'), ownedEntity, entities: csEntities, offerPresent: readyPresent(brief.offer) })) {')
    expect(EDGE).not.toContain('CDP_COMMERCIAL_RELATIONSHIPS')
  })
})
