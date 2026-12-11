// DISCONNECT TEST, ledger row 8: outside minimum relevance (#1273). Kill switch OUTSIDE_MIN_RELEVANCE=false.
// Fictional fixture only (a made-up support tool and event). No model call.
import { describe, it, expect } from 'vitest'
import { pickOutsideForWriter } from '../../outsideSelect'
import { EDGE, edgeAfter } from './edge'

const REQUEST = 'how to stop answering the same customer email twice'
const lists = { notes: [], trends: [], moments: [], research: [{ name: 'Customer Summit', detail: 'support leaders meet in a fictional city' }], reddit: [] }

/** The edge call (index.ts ~9811): the request floor is passed only under `outsideFloorOn`. */
const pickFor = (on: boolean) => pickOutsideForWriter(lists, [REQUEST, 'software'], on ? { requestTexts: [REQUEST] } : {})

describe('OUTSIDE_MIN_RELEVANCE disconnect', () => {
  it('one path: the switch is gone, so every account gets the floor', () => {
    expect(EDGE).not.toContain("Deno.env.get('OUTSIDE_MIN_RELEVANCE')")
    expect(EDGE).not.toMatch(/\boutsideFloorOn\b/)
  })
  it('the one-word-overlap outside item is cut', () => {
    const on = pickFor(true)
    expect(on.lists.research).not.toEqual(pickFor(false).lists.research)
    expect(on.lists.research).toEqual([])
    expect(on.record).toMatchObject({ offered: 1, kept: 0, cut_below_min: 1 })
  })
  it('the edge always passes the floor', () => {
    expect(edgeAfter('const sel = pickOutsideForWriter(', 300)).toContain('{ requestTexts: outsideRequest })')
  })
})

describe('the angle reaches the outside-material picker as words, never "[object Object]"', () => {
  it('an angle object gives its kind and gist', async () => {
    const { angleRequestText } = await import('../../outsideSelect')
    expect(angleRequestText({ kind: 'contrarian_claim', gist: 'the belief that skincare has to tingle to work', offered: [] })).toBe('contrarian claim the belief that skincare has to tingle to work')
    expect(angleRequestText({ kind: 'contrarian_claim' })).toBe('contrarian claim')
    expect(angleRequestText('my own angle')).toBe('my own angle')
    expect(angleRequestText(null)).toBe('')
    expect(angleRequestText(undefined)).toBe('')
    expect(angleRequestText({ kind: 3, gist: {} })).toBe('')
    expect(String({ kind: 'x' })).toBe('[object Object]')
    expect(angleRequestText({ kind: 'x' })).not.toContain('[object')
  })
  it('the edge passes the angle through it, and never the raw object', () => {
    const line = EDGE.split('\n').find((l) => l.includes('const outsideRequest = ['))!
    expect(line).toContain('angleRequestText(body.angle)')
    expect(line).not.toMatch(/,\s*body\.angle\s*,/)
  })
})
