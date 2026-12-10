import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { combineMetrics, compactNumber, firstDaysBars, postedLabel } from './Results'

const m = (o: Partial<Record<string, number | null>>) => ({ views: null, likes: null, comments: null, shares: null, saves: null, impressions: null, ...o })

describe('Results only shows numbers the server stored', () => {
  it('sums platforms, but a metric one platform never reported stays unknown', () => {
    const all = combineMetrics([m({ views: 100, likes: 5, saves: 2 }), m({ views: 50, likes: 1, saves: null })])
    expect(all.views).toBe(150)
    expect(all.likes).toBe(6)
    expect(all.saves).toBeNull()
    expect(all.comments).toBeNull()
  })

  it('draws bars only up to the last real reading', () => {
    const at = '2026-12-01T00:00:00Z'
    const h = (hrs: number, views: number) => ({ taken_at: new Date(Date.parse(at) + hrs * 3_600_000).toISOString(), views })
    expect(firstDaysBars(at, [])).toEqual([])
    expect(firstDaysBars(at, [h(3, 40), h(9, 100), h(14, 130)])).toEqual([40, 60, 30])
  })

  it('writes the board formats', () => {
    expect(compactNumber(24800)).toBe('24.8k')
    expect(compactNumber(312)).toBe('312')
    expect(compactNumber(2000)).toBe('2k')
    const posted = new Date(2026, 11, 3, 19, 30)
    expect(postedLabel(posted.toISOString(), new Date(2026, 11, 6, 20, 0))).toBe('Posted Thu 7:30 pm · 3 days ago')
  })

  it('has no retention or comment-idea copy (the server stores neither)', () => {
    const src = readFileSync(new URL('./Results.tsx', import.meta.url), 'utf8')
    expect(src).not.toMatch(/watched to the end/)
    expect(src).not.toMatch(/Write this next/)
  })
})
