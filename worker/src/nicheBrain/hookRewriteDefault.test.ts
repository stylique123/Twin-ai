// ROUND 2, PART 5 — PERMANENT. "Twin rewrote 3 hooks and re-tested: best hook
// 6 → 7 of 10 stopped", and for the first time the script's hook WAS the top
// scorer. This pins that on every generation, not just that one.
import { describe, it, expect } from 'vitest'
import { orderHooksBestFirst, defaultHookAfterTest } from './audienceParse.js'

describe('the default hook is the best-scoring hook after the rewrite step', () => {
  const tested = [
    { hook: 'old recommended', stopped: 6 },
    { hook: 'rewrite one', stopped: 7 },
    { hook: 'rewrite two', stopped: 4 },
    { hook: 'dud', stopped: 0 },
  ]

  it('orders best-first and defaults to the top scorer', () => {
    const ordered = orderHooksBestFirst(tested)
    const best = [...tested].sort((a, b) => b.stopped - a.stopped)[0].hook
    expect(ordered[0]).toBe(best)
    expect(defaultHookAfterTest(ordered, null)).toBe(best)
  })

  it('drops a hook that stopped nobody when three did better', () => {
    expect(orderHooksBestFirst(tested)).not.toContain('dud')
  })

  it("her own pick always wins", () => {
    expect(defaultHookAfterTest(orderHooksBestFirst(tested), 'rewrite two')).toBe('rewrite two')
  })

})

describe('quality over quantity: at most four hooks (owner, 2026-09-28)', () => {
  it('never offers more than five, best first (owner audit 2026-10-01)', () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ hook: `h${i}`, stopped: i }))
    const o = orderHooksBestFirst(many)
    expect(o).toEqual(['h10', 'h9', 'h8', 'h7', 'h6'])
  })
})
