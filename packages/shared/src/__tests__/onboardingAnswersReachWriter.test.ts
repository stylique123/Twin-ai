import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Owner, 16 Dec: every onboarding answer must be saved AND read. These two were saved and read by nothing.
const edge = readFileSync(new URL('../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const registry = JSON.parse(readFileSync(new URL('../../../../scripts/ci/brief_consumers.json', import.meta.url), 'utf8'))

describe('onboarding answers reach the writer', () => {
  it('who her videos are for reaches the writer background', () => {
    expect(edge).toMatch(/brief\.audienceFace === 'learners'/)
    expect(JSON.stringify(registry)).toContain('"audienceFace"')
  })
  it('what stops her audience, in her words, reaches the writer background', () => {
    expect(edge).toMatch(/What stops her audience \(her words\): \$\{brief\.audienceBlocker/)
  })
  it('both are registered as read, not unwired', () => {
    const keys = JSON.stringify(registry).match(/"audience(Face|Blocker)":\{"readBy":\[[^\]]+\]/g) ?? []
    expect(keys.length).toBe(2)
  })
})
