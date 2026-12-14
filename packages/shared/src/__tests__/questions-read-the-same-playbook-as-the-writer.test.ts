import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Full-path harness, 14 Dec: the questions step logged niche:false / playbook:false with playbooks seeded,
// because it read only the scrubbed voice niche and never the bucket fallback the write step uses.
const EDGE = readFileSync(join(__dirname, '..', '..', '..', '..', 'supabase/functions/generate-blueprint/index.ts'), 'utf8')

describe('the questions step reads the playbook the way the write step does', () => {
  const start = EDGE.indexOf('const qLabels = resolveNicheLabels(')
  const region = EDGE.slice(start, start + 2500)
  it('resolves the same niche labels (voice, dna, raw and scrubbed)', () => {
    expect(start).toBeGreaterThan(0)
    expect(region).toMatch(/rawVoice:[\s\S]*rawDna:/)
  })
  it('uses the niche key plus the bucket fallback keys', () => {
    expect(region).toMatch(/qPlaybookKeys\(qLabels\.lookupKey, qGoal, null\)/)
    expect(region).toMatch(/qLabels\.lookupBucket/)
  })
})
