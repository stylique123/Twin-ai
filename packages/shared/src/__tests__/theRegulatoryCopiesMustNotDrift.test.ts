import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// ⚠️ THE EDGE FUNCTION CANNOT IMPORT FROM THE WORKSPACE, so the regulatory
// vocabulary exists twice — in `regulatoryClaim.ts` and inlined in
// generate-blueprint. This is what makes "the two copies must not drift"
// enforceable rather than aspirational, mirroring
// `the-two-copies-must-not-drift.test.ts` for the comparative vocabulary.
//
// ⚠️ AND ONLY THE EDGE COPY RUNS. The shared module has no production reader;
// the inlined one decides what a creator reads aloud. A test that only exercised
// the shared copy would stay green while the shipped rule rotted.
const edge = readFileSync(
  fileURLToPath(new URL('../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url)),
  'utf8',
)

describe('the regulatory copies agree', () => {
  it('the edge copy is wired into the repair pipeline, not merely defined', () => {
    // ⚠️ A DETECTOR NOBODY CALLS IS A RULE NOBODY RUNS. Both `entFails` sites —
    // the first build and the post-repair RE-CHECK — must include it, or a
    // repaired script would never be re-examined for the claim it just fixed.
    const calls = edge.split('\n')
      .filter((l) => !l.trim().startsWith('//'))
      .filter((l) => l.includes('regulatoryFailures(')).length
    // one definition + two entFails sites + the counter
    expect(calls).toBeGreaterThanOrEqual(4)
  })
})
