import { describe, expect, it } from 'vitest'
import { calendarPosts, checkMove, igInsights, moveRefusal, outstandAvgWatchSeconds, platformState, resultVideos, retentionPct, type PostRow } from '../postCalendar'

const NOW = Date.parse('2026-12-09T12:00:00Z')
const row = (o: Partial<PostRow>): PostRow => ({ id: 'p', platform: 'tiktok', status: 'scheduled', scheduled_for: '2026-12-10T09:00:00Z', ...o })

describe('calendar: state per platform', () => {
  it('maps every stored status onto the four screen states', () => {
    expect(platformState('scheduled', null, NOW)).toBe('scheduled')
    expect(platformState('posting', null, NOW)).toBe('publishing')
    expect(platformState('posted', null, NOW)).toBe('posted')
    expect(platformState('failed', null, NOW)).toBe('failed')
    expect(platformState('outstand_queued', '2026-12-10T00:00:00Z', NOW)).toBe('scheduled')
    expect(platformState('outstand_queued', '2026-12-09T11:00:00Z', NOW)).toBe('publishing')
  })
  it('groups one video at one time across platforms, with each platform\'s own state', () => {
    const posts = calendarPosts([
      row({ id: 'a', platform: 'tiktok', output_asset_id: 'v1', status: 'posted' }),
      row({ id: 'b', platform: 'instagram', output_asset_id: 'v1', status: 'failed', error: 'rejected' }),
      row({ id: 'c', platform: 'tiktok', output_asset_id: 'v2', scheduled_for: '2026-12-11T09:00:00Z' }),
    ], NOW)
    expect(posts).toHaveLength(2)
    expect(posts[0].post_ids).toEqual(['b', 'a'])
    expect(posts[0].platforms.map((p) => [p.platform, p.state])).toEqual([['instagram', 'failed'], ['tiktok', 'posted']])
    expect(posts[0].state).toBe('failed')
    expect(posts[0].movable).toBe(false)
    expect(posts[1].state).toBe('scheduled')
    expect(posts[1].movable).toBe(true)
  })
})

describe('calendar: moving a post', () => {
  const later = '2026-12-12T15:00:00Z'
  it('moves scheduled and failed rows, all together', () => {
    const r = checkMove([row({ id: 'a' }), row({ id: 'b', status: 'failed' })], ['a', 'b'], later, NOW)
    expect(r).toEqual({ ok: true, scheduled_for: '2026-12-12T15:00:00.000Z' })
  })
  it('refuses a post already posted or publishing, naming each platform', () => {
    const r = checkMove([row({ id: 'a', status: 'posted' }), row({ id: 'b', platform: 'instagram', status: 'posting' })], ['a', 'b'], later, NOW)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.code).toBe('NOT_MOVABLE')
      expect(r.refused).toEqual([{ post_id: 'a', platform: 'tiktok', reason: 'already_posted' }, { post_id: 'b', platform: 'instagram', reason: 'publishing' }])
    }
    expect(moveRefusal({ status: 'outstand_queued', scheduled_for: later }, NOW)).toBe('handed_to_platform')
  })
  it('refuses bad, past, too-far times and unknown posts', () => {
    expect(checkMove([row({})], ['p'], 'nope', NOW).ok).toBe(false)
    expect(checkMove([row({})], ['p'], '2026-12-09T12:01:00Z', NOW).ok).toBe(false)
    expect(checkMove([row({})], ['p'], '2028-01-01T00:00:00Z', NOW).ok).toBe(false)
    const nf = checkMove([row({})], ['p', 'q'], later, NOW)
    expect(!nf.ok && nf.code).toBe('NOT_FOUND')
  })
})

describe('results: views and retention', () => {
  it('computes retention only from real numbers', () => {
    expect(retentionPct(9, 30)).toBe(30)
    expect(retentionPct(40, 30)).toBe(100)
    expect(retentionPct(null, 30)).toBeNull()
    expect(retentionPct(5, 0)).toBeNull()
  })
  it('reads Instagram insights (watch time in ms)', () => {
    expect(igInsights({ data: [{ name: 'views', values: [{ value: 1200 }] }, { name: 'ig_reels_avg_watch_time', values: [{ value: 7345 }] }] }))
      .toEqual({ views: 1200, avg_watch_seconds: 7.3 })
    expect(igInsights({ error: {} })).toEqual({ views: null, avg_watch_seconds: null })
  })
  it('reads an Outstand watch time if present, else null', () => {
    expect(outstandAvgWatchSeconds({ data: { accounts: [{ metrics: { views: 3, averageWatchTime: 4.5 } }] } })).toBe(4.5)
    expect(outstandAvgWatchSeconds({ data: { views: 3 } })).toBeNull()
  })
  it('lists posted videos newest first and says where retention cannot exist', () => {
    const v = resultVideos([
      row({ id: 'a', status: 'posted', posted_at: '2026-12-01T00:00:00Z', views: 10 }),
      row({ id: 'b', platform: 'instagram', status: 'posted', posted_at: '2026-12-05T00:00:00Z', views: 50, avg_watch_seconds: 6, retention_pct: 40 }),
      row({ id: 'c', status: 'scheduled' }),
    ], { tiktok: 'native' })
    expect(v.map((x) => [x.post_id, x.retention_available])).toEqual([['b', true], ['a', false]])
    expect(v[0].retention_pct).toBe(40)
  })
})
