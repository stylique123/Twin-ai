// §2.5 REGRESSION GUARD — "What should viewers do after watching?" came back four
// times after being reported fixed. These pin every path that decides it, so the
// next regression fails CI instead of reaching a creator.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..', '..', '..')
const EDGE = readFileSync(join(ROOT, 'supabase/functions/generate-blueprint/index.ts'), 'utf8')

describe('the generic CTA question never returns', () => {
  it('the generic CTA question is gone from the server (owner, 13 Dec: her CTAs come from her videos)', () => {
    expect(EDGE).not.toMatch(/question: 'What should viewers do after watching\?'/)
    expect(EDGE).not.toMatch(/brief\.defaultCta/)
    expect(EDGE).toMatch(/herCtasOf\(/)
  })
})
