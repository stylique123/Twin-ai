// THE OLD WRITER IS GONE (owner, 10 Dec: one flow). finalNow(), factsOnlyNow(),
// fwClean and oldBrief() were always true / empty for every account, so the
// old-writer branches they guarded were removed from the edge. This test keeps
// them from coming back.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const EDGE = readFileSync(new URL('../../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')

describe('one writer: no switch routes to the old writer', () => {
  it('the final-path switches and the old-brief helper are gone from the edge', () => {
    for (const name of ['finalNow', 'factsOnlyNow', 'fwClean', 'oldBrief', 'writerOld']) expect(EDGE, name).not.toMatch(new RegExp(`\\b${name}\\b`))
  })
  it('the old hook engine, template skeleton and post-write Plan B never ran on the final path, and are gone', () => {
    for (const name of ['runHookEngine', 'renderHookCandidateRule', 'renderTemplateSkeleton', 'finishTemplate', 'planBOn']) expect(EDGE, name).not.toMatch(new RegExp(`\\b${name}\\b`))
  })
})
