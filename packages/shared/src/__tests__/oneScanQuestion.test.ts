// THE MISCONCEPTION QUESTION. It was the one open question on the scan screen
// (2026-09-23); since 2026-12 nothing open is asked during the scan (the
// questions wait for it and name her own posts, `scanQuestions.ts`). It stays in
// the bank, and answers already given are still read by the writer as a hook.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CREATOR_QUESTIONS, MISCONCEPTION_SOURCE_REF, answerToKnowledge } from '../creatorQuestions'

const repo = join(import.meta.dirname, '..', '..', '..', '..')
const read = (...p: string[]) => readFileSync(join(repo, ...p), 'utf8')

describe('the misconception question', () => {
  it('is still in the bank', () => {
    const q = CREATOR_QUESTIONS.find((x) => x.id === 'keeps_explaining')!
    expect(q.ask).toBe("What's the thing you keep having to explain to people, over and over?")
  })

  it('stores through the asked path with a source_ref the writer recognises', () => {
    const q = CREATOR_QUESTIONS.find((x) => x.id === 'keeps_explaining')!
    const r = answerToKnowledge(q, 'People think handmade means slow; the slow part is actually the drying.')
    expect(r.ok && r.row.source).toBe('asked')
    expect(r.ok && r.row.source_ref).toBe(MISCONCEPTION_SOURCE_REF)
  })

  it('the writer reads source_ref and marks the row as a hook source', () => {
    const edge = read('supabase', 'functions', 'generate-blueprint', 'index.ts')
    expect(/const KNOWLEDGE_COLS_BASE = '([^']*)'/.exec(edge)?.[1]).toContain('source_ref')
    expect(edge).toContain(`=== '${MISCONCEPTION_SOURCE_REF}'`)
    expect(edge).toMatch(/most people think X, actually Y" hook\]/)
  })

  it('is no longer asked on the scan screen', () => {
    const onb = read('apps', 'web', 'src', 'pages', 'Onboarding.tsx')
    const building = onb.slice(onb.indexOf('function BuildingStep'), onb.indexOf('function StoryStep'))
    expect(building).not.toMatch(/<StoryInterview/)
    expect(building).not.toMatch(/keeps_explaining|keep having to explain/)
  })
})
