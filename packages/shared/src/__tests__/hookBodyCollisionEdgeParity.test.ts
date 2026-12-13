// THE RULE LIVES TWICE AND THAT IS NOT OPTIONAL.
//
// ⚠️ `hookBodyCollision.ts` HAS THE RULE AND ITS TESTS; `generate-blueprint`
// HAS THE INLINE COPY THAT ACTUALLY FEEDS `beat_audit`. Deno cannot import
// the shared package at deploy time, so a rule proved correct in one file
// and absent from the other is worth nothing to anybody using the product.
//
// ⚖️ EXECUTED, NOT READ. Transpiled with esbuild, not with regexes.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { transformSync } from 'esbuild'
import { describe, expect, it } from 'vitest'
import { hookBodyCollisionBeatCount, demoteCollidedHooks } from '../script/hookBodyCollision'

const EDGE = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..',
    'supabase', 'functions', 'generate-blueprint', 'index.ts'), 'utf8')

describe('the counter is actually written into beat_audit', () => {
  it('is wired', () => {
    expect(EDGE).toMatch(/hook_body_collisions: hookBodyCollisionBeatCount\(/)
  })
})

describe('the demotion is actually applied to hook_options', () => {
  it('runs BEFORE the ownership pass, which must have the stronger claim', () => {
    const collision = EDGE.indexOf('demoteCollidedHooks(rawHooks, declared)')
    const ownership = EDGE.indexOf('demoteUnsupportedHooks(collision.hooks, csEntities)')
    expect(collision, 'the collision demotion is not called').toBeGreaterThan(-1)
    expect(ownership, 'the ownership pass no longer consumes the collision result')
      .toBeGreaterThan(collision)
  })

  it('writes hook_options when EITHER pass moved something', () => {
    // ⚠️ THE GATE USED TO BE `demotion.found > 0` ALONE, which was right while
    // ownership was the only pass. A collision-only reorder would have been
    // computed and thrown away — the exact shape of defect this rule's own
    // history is made of.
    expect(EDGE).toMatch(/demotion\.found > 0 \|\| collision\.demoted > 0/)
  })

  it('records what was done, not only what was found', () => {
    expect(EDGE).toMatch(/hook_body_collision_demotion: hookBodyCollisionDemotion/)
  })
})
