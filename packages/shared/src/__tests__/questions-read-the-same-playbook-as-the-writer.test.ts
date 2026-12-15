import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Full-path harness, 14 Dec: the questions step logged niche:false / playbook:false with playbooks seeded,
// because it read only the scrubbed voice niche and never the bucket fallback the write step uses.
// 15 Dec: every step now reads through ONE reader (herPlaybook → herMemory.readNichePlaybook) with ONE set of labels.
const EDGE = readFileSync(join(__dirname, '..', '..', '..', '..', 'supabase/functions/generate-blueprint/index.ts'), 'utf8')

describe('the questions step reads the playbook the way the write step does', () => {
  it('niche labels are resolved once, from voice and dna, raw and scrubbed', () => {
    expect(EDGE.match(/resolveNicheLabels\(\{/g)?.length).toBe(1)
    const start = EDGE.indexOf('const nicheLabels = resolveNicheLabels(')
    expect(EDGE.slice(start, start + 600)).toMatch(/rawVoice:[\s\S]*rawDna:/)
  })
  it('one reader with the bucket fallback keys, used by questions, directions and the write step', () => {
    expect(EDGE).toMatch(/nichePlaybookKeys\(\{ lookupKey: nicheLabels\.lookupKey, nicheKey: [^}]*lookupBucket: nicheLabels\.lookupBucket \}/)
    for (const step of ['questions', 'directions', 'plan']) expect(EDGE).toMatch(new RegExp(`herPlaybook\\([^\\n]*'${step}'\\)`))
    expect(EDGE).not.toMatch(/from\('niche_playbooks'\)/)
  })
})
