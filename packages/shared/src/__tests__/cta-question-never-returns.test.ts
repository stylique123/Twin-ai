// §2.5 REGRESSION GUARD — "What should viewers do after watching?" came back four
// times after being reported fixed. These pin every path that decides it, so the
// next regression fails CI instead of reaching a creator.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { brandCtaOnRecord, productCtaOnRecord } from '../cta'

const ROOT = join(__dirname, '..', '..', '..', '..')
const EDGE = readFileSync(join(ROOT, 'supabase/functions/generate-blueprint/index.ts'), 'utf8')

describe('the CTA question is never asked when a CTA is on record (§2.5)', () => {
  const usable = { knowledge: [{ field: 'cta', value: 'Shop the drop', trust: 'usable' }] }

  it('product level: a usable extracted CTA is the answer', () => {
    expect(productCtaOnRecord(usable)).toBe('Shop the drop')
  })

  it('brand level: any product under the brand answers it; other brands do not', () => {
    const products = [{ brandId: 'b2', ...usable }, { brandId: 'b1', knowledge: [] }, { brandId: 'b1', offer: 'Join the list' }]
    expect(brandCtaOnRecord('b1', products)).toBe('Join the list')
    expect(brandCtaOnRecord('b3', products)).toBeNull()
    expect(brandCtaOnRecord(null, products)).toBeNull()
  })

  it('the generic CTA question is gone from the server (owner, 13 Dec: her CTAs come from her videos)', () => {
    expect(EDGE).not.toMatch(/question: 'What should viewers do after watching\?'/)
    expect(EDGE).not.toMatch(/brief\.defaultCta/)
  })
})
