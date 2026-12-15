// ITEM 28: the generic CTA question is not asked when the product has one on
// record; the value is shown, editable, instead.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { assessReadiness } from '../generationReadiness'

const ROOT = join(__dirname, '..', '..', '..', '..')
const EDGE = readFileSync(join(ROOT, 'supabase/functions/generate-blueprint/index.ts'), 'utf8')

describe('the generic CTA question', () => {
  const base = { goal: 'sell', angle: 'x', offer: 'The Serum', relationship: 'OWN_PRODUCT', productFacts: ['a'] }
  it('is never asked, even on a commercial video with nothing on record (owner, 13 Dec)', () => {
    const v = assessReadiness({ ...base, cta: null } as never)
    expect(v.fields.find((f) => f.field === 'cta')?.state).toBe('INFERRED_BUT_SAFE')
  })
  it('is not asked when the product CTA is supplied', () => {
    const v = assessReadiness({ ...base, cta: 'Shop the spring drop' } as never)
    expect(v.fields.find((f) => f.field === 'cta')?.state).toBe('RESOLVED')
  })
  it('the server never asks the generic CTA question (owner, 13 Dec)', () => {
    expect(EDGE).not.toMatch(/readyMissing\.push\(\{ field: 'cta'/)
  })
})
