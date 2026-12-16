import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Owner, 16 Dec: role models were saved at onboarding and read by nothing.
const edge = readFileSync(new URL('../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const registry = readFileSync(new URL('../../../../scripts/ci/brief_consumers.json', import.meta.url), 'utf8')

describe('role models reach the writer', () => {
  it('the writer background carries her saved role models, style only', () => {
    expect(edge).toMatch(/Array\.isArray\(brief\.roleModels\)/)
    expect(edge).toMatch(/style only, never their words/)
  })
  it('the registry lists the writer as their reader', () => {
    expect(JSON.stringify(JSON.parse(registry).keys?.roleModels ?? registry)).toContain('generate-blueprint')
    expect(registry).not.toMatch(/"roleModels": \{\s*"readBy": \[\]/)
  })
})
