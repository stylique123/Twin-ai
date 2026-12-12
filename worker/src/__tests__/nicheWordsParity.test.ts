import { describe, expect, it } from 'vitest'

process.env.SUPABASE_URL ||= 'http://localhost'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test'

describe('every niche bucket has words for the moments search (clash map F5)', () => {
  it('NICHE_WORDS covers exactly the buckets nicheBucketOf can return', async () => {
    const { BUCKET_PATTERNS } = await import('../generated/nicheBucket.js')
    const { NICHE_WORDS } = await import('../nicheBrain/momentsParse.js')
    const buckets = [...new Set(BUCKET_PATTERNS.map((b) => b.bucket))].sort()
    expect(Object.keys(NICHE_WORDS).sort()).toEqual(buckets)
  })
})
