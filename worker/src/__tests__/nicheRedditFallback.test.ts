import { beforeEach, describe, expect, it, vi } from 'vitest'

const upserts: Array<Record<string, unknown>> = []
const apifyCalls: Array<Record<string, unknown>> = []
let apifyAnswers: Array<Array<Record<string, unknown>>> = []
let geminiAnswers: unknown[] = []

vi.mock('../env.js', () => ({ env: { apifyToken: 't', apifyRedditActor: 'actor', geminiKey: 'k' } }))
vi.mock('../db.js', () => ({
  db: {
    rpc: async () => ({ data: [{ niche_key: 'fragrance free skincare', sub_niche: 'fragrance-free skincare for sensitive skin', niche: 'Skincare' }], error: null }),
    from: () => ({ upsert: async (row: Record<string, unknown>) => { upserts.push(row); return { error: null } } }),
  },
}))
vi.mock('../media.js', () => ({
  apifyDataset: async (_actor: string, input: Record<string, unknown>) => { apifyCalls.push(input); return apifyAnswers.shift() ?? [] },
}))
vi.mock('../gemini.js', () => ({ geminiJson: async () => geminiAnswers.shift() ?? null }))

const posts = (community: string, k: number) => Array.from({ length: k }, (_, i) => ({
  dataType: 'post', id: `${community}${i}`, title: `A real question number ${i}`, body: 'body text', parsedCommunityName: community, upVotes: 100 - i,
}))

describe('niche Reddit widens when her communities find nothing', () => {
  beforeEach(() => { upserts.length = 0; apifyCalls.length = 0; vi.resetModules(); process.env.NICHE_REDDIT_ENABLED = 'true' })

  it('falls back to a search by sub-niche and broad niche, and saves those items', async () => {
    geminiAnswers = [{ subreddits: ['SensitiveSkin'] }, { items: [{ kind: 'complaint', text: 'Every cream burns my face', weight: 5, threads: 3 }] }]
    apifyAnswers = [posts('SensitiveSkin', 1), posts('SkincareAddiction', 5)]
    const { runNicheReddit } = await import('../nicheBrain/nicheReddit.js')
    await runNicheReddit(() => {})
    expect(apifyCalls).toHaveLength(2)
    expect(apifyCalls[1].searches).toEqual(['fragrance-free skincare for sensitive skin', 'Skincare'])
    expect(upserts.at(-1)?.failure).toBeNull()
    expect((upserts.at(-1)?.items as unknown[]).length).toBe(1)
  })

  it('never saves an empty read as a success', async () => {
    geminiAnswers = [{ subreddits: ['SensitiveSkin'] }, { items: [] }, { items: [] }]
    apifyAnswers = [posts('SensitiveSkin', 5), posts('SkincareAddiction', 5)]
    const { runNicheReddit } = await import('../nicheBrain/nicheReddit.js')
    await runNicheReddit(() => {})
    expect(upserts.at(-1)?.failure).toBe('no items')
  })
})

describe('a failed Reddit run retries in 12 hours, a real empty answer waits a week', () => {
  it('matches niche_reddit_due (0325)', async () => {
    const { redditDue } = await import('../nicheBrain/nicheReddit.js')
    const now = Date.parse('2026-12-11T14:00:00Z')
    const h = (n: number) => now - n * 3_600_000
    expect(redditDue(h(13), 'apify refused: daily_limit', now)).toBe(true)
    expect(redditDue(h(13), 'This operation was aborted', now)).toBe(true)
    expect(redditDue(h(13), 'apify trudax~reddit-scraper-lite returned 400', now)).toBe(true)
    expect(redditDue(h(11), 'apify refused: daily_limit', now)).toBe(false)
    expect(redditDue(h(13), null, now)).toBe(false)
    expect(redditDue(h(13), 'no items', now)).toBe(false)
    expect(redditDue(h(13), 'only 2 threads', now)).toBe(false)
    expect(redditDue(h(24 * 7 + 1), 'no items', now)).toBe(true)
    expect(redditDue(h(24 * 7 + 1), null, now)).toBe(true)
  })
})
