import { describe, it, expect, vi } from 'vitest'

vi.mock('../db.js', () => ({ db: { from: vi.fn(), rpc: vi.fn() } }))
vi.mock('../env.js', () => ({ env: { geminiKey: 'fake' } }))
import { playbookRows, FLOW_PLAYBOOK_GOALS, type TopDoneRow } from './playbooks.js'
import { BUCKET_PATTERNS } from '../generated/nicheBucket.js'
import { dailyCallCap, DEFAULT_DAILY_CALLS } from './spend.js'
import { goalHint, pickByNeed, shortfall } from './goalNeed.js'

const base = {
  format: 'talking_head', goal: 'educate', opening: 'question', hook_move: 'question', hook_sec: 2, has_story: true, story_at_sec: 8,
  proof_at_sec: 20, cta_type: 'follow', cta_at_sec: 40, close: 'cta', title_shape: 'how_to', beats: [], duration_sec: 45, words_per_min: 170,
}
const rows = (n: number, niche: string, goal: string): TopDoneRow[] =>
  Array.from({ length: n }, () => ({ ...base, goal, niche_key: niche, niche } as unknown as TopDoneRow))

describe('pooled playbook fallbacks', () => {
  it('gives every bucket a row for a goal that is deep enough across all niches, and marks it pooled', () => {
    // 4 sell reads in each of 3 different niches: none reaches 10 alone, 12 pooled do.
    const all = [...rows(4, 'bookkeeping business', 'sell'), ...rows(4, 'handmade candles', 'sell'), ...rows(4, 'ai news', 'sell')]
    const out = playbookRows(all, 'T')
    for (const { bucket } of BUCKET_PATTERNS) {
      const r = out.find((o) => o.key === `bucket:${bucket}#sell`)
      expect(r, bucket).toBeTruthy()
      expect(r!.videos).toBe(12)
    }
    expect(out.filter((o) => o.key.endsWith('#sell') && o.key.startsWith('bucket:')).every((o) => (o.playbook as { pooled?: boolean }).pooled)).toBe(true)
  })
  it("a bucket's own playbook wins over the pool", () => {
    const all = [...rows(11, 'bookkeeping business', 'sell'), ...rows(10, 'ai news', 'sell')]
    const out = playbookRows(all, 'T')
    const own = out.find((o) => o.key === 'bucket:business#sell')!
    expect(own.videos).toBe(11)
    expect((own.playbook as { pooled?: boolean }).pooled).toBeUndefined()
    expect(out.find((o) => o.key === 'bucket:food#sell')!.videos).toBe(21)
  })
  it('still says nothing when even the pool is under the minimum', () => {
    const out = playbookRows(rows(9, 'bookkeeping business', 'sell'), 'T')
    expect(out.find((o) => o.key === 'bucket:food#sell')).toBeUndefined()
  })
  it('covers every goal the Create flow asks for', () => {
    expect([...FLOW_PLAYBOOK_GOALS].sort()).toEqual(['conversations', 'educate', 'leads', 'personal_brand', 'sell'])
  })
})

describe('reading the short goals first', () => {
  it('hints a goal from a title cue, and null with no cue', () => {
    expect(goalHint('Free checklist: comment GUIDE')).toBe('leads')
    expect(goalHint('Unpopular opinion about pricing')).toBe('conversations')
    expect(goalHint('How I quit my job')).toBe('personal_brand')
    expect(goalHint('3 tips for sourdough')).toBeNull()
  })
  it('counts what each goal still needs', () => {
    expect(shortfall({ sell: 3, educate: 90 })).toMatchObject({ sell: 7, educate: 0, leads: 10 })
  })
  it('moves videos of a short goal first and keeps rank order otherwise', () => {
    const c = [{ title: 'tips' }, { title: 'new drop, shop now' }, { title: 'more tips' }, { title: 'my story' }]
    expect(pickByNeed(c, { sell: 3, personal_brand: 9, educate: 90 }, 2).map((x) => x.title)).toEqual(['new drop, shop now', 'my story'])
    expect(pickByNeed(c, { sell: 20, personal_brand: 20, leads: 20, conversations: 20, educate: 20 }, 2).map((x) => x.title)).toEqual(['tips', 'new drop, shop now'])
  })
})

describe('the daily call budget on a free-tier key', () => {
  it('defaults to a small slice, accepts a number, ignores junk', () => {
    expect(dailyCallCap(undefined)).toBe(DEFAULT_DAILY_CALLS)
    expect(DEFAULT_DAILY_CALLS).toBeLessThan(10)
    expect(dailyCallCap('200')).toBe(200)
    expect(dailyCallCap('0')).toBe(0)
    expect(dailyCallCap('lots')).toBe(DEFAULT_DAILY_CALLS)
    expect(dailyCallCap('-3')).toBe(DEFAULT_DAILY_CALLS)
  })
})
