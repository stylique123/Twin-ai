import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { findPost, groupByVoice, type DuePostView } from './postViewsParse.js'

const ROOT = join(__dirname, '..', '..', '..')
const due = (o: Partial<DuePostView>): DuePostView => ({
  post_id: 'p1', owner_id: 'o1', platform: 'tiktok', external_url: 'https://www.tiktok.com/@amna/video/7400000000000000001',
  day: 1, voice_id: 'v1', handle: 'amna', ...o,
})
const post = (url: string, plays: number | null) => ({ text: 'x', likes: 3, plays, hashtags: [], url })

describe('Home views: one read per voice, matched by video id', () => {
  it('groups due posts by the voice that is read', () => {
    const g = groupByVoice([due({}), due({ post_id: 'p2' }), due({ post_id: 'p3', voice_id: 'v2' })])
    expect(g.map((x) => x.map((d) => d.post_id))).toEqual([['p1', 'p2'], ['p3']])
  })
  it('finds the post by video id even when the link form differs', () => {
    const posts = [post('https://www.tiktok.com/@amna/video/7400000000000000001?lang=en', 420)]
    expect(findPost('https://tiktok.com/@amna/video/7400000000000000001', posts)?.plays).toBe(420)
    expect(findPost('https://www.instagram.com/reel/AbC123/', [post('https://www.instagram.com/amna/reel/AbC123/', 9)])?.plays).toBe(9)
  })
  it('a post not among her latest is not read, never zero', () => {
    expect(findPost('https://www.tiktok.com/@amna/video/1', [post('https://www.tiktok.com/@amna/video/2', 5)])).toBeNull()
  })
})

describe('0319 wiring', () => {
  const sql = readFileSync(join(ROOT, 'supabase/migrations/0319_post_views_and_comments_due.sql'), 'utf8')
  it('checks on days 1, 3 and 7 only, and the owner can read the checks', () => {
    expect(sql).toMatch(/day in \(1, 3, 7\)/)
    expect(sql).toMatch(/post_view_checks_owner_read[\s\S]*owner_id = auth\.uid\(\)/)
  })
  it('a failed comment read is retried after a day, not a month', () => {
    expect(sql).toMatch(/r\.failure is not null and r\.read_at < now\(\) - interval '1 day'/)
  })
  it('the comment read is a capped creator read, not a batch job', () => {
    const job = readFileSync(join(ROOT, 'worker/src/nicheBrain/commentMining.ts'), 'utf8')
    expect(job).toMatch(/tier: 'creator', capUsd: COMMENTS_RUN_CAP_USD/)
    const sweep = readFileSync(join(ROOT, 'worker/src/nicheBrain/sweep.ts'), 'utf8')
    expect(sweep).toMatch(/step\('post_views', runPostViewsCheck\)/)
  })
})
