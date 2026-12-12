import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The product-scene direction table (productScenes.ts) was removed 12 Dec: nothing
// read it after productShots.ts replaced it. What stays is the B-roll prompt check.

describe('the prompt no longer argues both sides of B-roll', () => {
  const repo = join(import.meta.dirname, '..', '..', '..', '..')
  const bp = readFileSync(
    join(repo, 'supabase', 'functions', 'generate-blueprint', 'index.ts'), 'utf8')
  // Only the INSTRUCTION text matters; the rules that REJECT a reference for
  // leaning on b-roll are correct and must survive.
  const instructions = bp.split('\n').filter((l) =>
    !l.includes("add(dimension") && !l.trimStart().startsWith('//'))
    .join('\n')

  it('does not ask for cutaways or inserts', () => {
    expect(instructions).not.toMatch(/name 2 to 3 concrete cutaways/)
    expect(instructions).not.toMatch(/at least one b-roll or insert shot/)
  })

  // ⚠️ THE SECTION HEADER PROMISED B-ROLL one line above the rule forbidding it.
  it('the shot-list header no longer promises it', () => {
    expect(instructions).not.toMatch(/SHOT LIST & ASSET SPECIFICATION \(B-ROLL/)
  })

  it('and the rule that there is no third shot type still stands', () => {
    expect(bp).toMatch(/There is no third option/)
  })
})
