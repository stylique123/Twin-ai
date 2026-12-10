// Audit 2026-09-29 batch 4: one decider per value on the "before I write this" screens.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const B = readFileSync(resolve(__dirname, 'V2Building.tsx'), 'utf8')

describe('#12 the purpose she picked does not revert', () => {
  it('her pick is kept by the idea itself, and wins over the guess', () => {
    expect(B).toMatch(/twin\.purposeFor\./)
    const at = B.indexOf('const hers = pickedFor(')
    expect(at).toBeGreaterThan(0)
    expect(at).toBeLessThan(B.indexOf("prefill('video_goal', guess.value, true)"))
  })
  it("only her own change of objective drops the old objective's answers", () => {
    expect(B).toMatch(/const switched = !auto && field === 'video_goal'/)
    expect(B).toMatch(/prefill\('video_goal', standingGoal, true\)/)
    expect(B).toMatch(/prefill\('video_goal', state\.goal, true\)/)
  })
})

describe('#17 one clock decides "Twin stopped waiting"', () => {
  it('the hard timeout stands down while the rescue poll runs', () => {
    const at = B.indexOf('const t2 = setTimeout(')
    expect(B.slice(at, at + 600)).toMatch(/if \(rescuingRef\.current\) return/)
  })
})

describe('#15 one read of the picked product', () => {
  it('every site reads the pick through productChoice', () => {
    expect(B.match(/PRODUCT_CHOICE_FIELD\] \?\? state\.selected_product_id/g) ?? []).toHaveLength(1)
    // Create flow v5 removed the pre-check's own reads (it asks nothing now).
    expect((B.match(/productChoice\(/g) ?? []).length).toBeGreaterThanOrEqual(5)
  })
})

describe('#14 each objective keeps its own answers', () => {
  it('switching stores the old objective\'s answers and restores the new one\'s', () => {
    expect(B).toMatch(/answersByGoal\.current\[a\.video_goal!\] = /)
    expect(B).toMatch(/const restored = switched \? \(answersByGoal\.current\[value\] \?\? \{\}\) : \{\}/)
  })
})
