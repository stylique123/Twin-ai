import { describe, it, expect } from 'vitest'
import { selectOutside, type OutsideItem } from '../outsideSelect.js'

const it_ = (id: string, kind: string, text: string): OutsideItem => ({ id, kind, text, verification: kind === 'reddit' ? 'audience' : kind === 'research' ? 'sourced' : 'corpus' })

describe('outside items: tiered floor (thin data, 11 Dec)', () => {
  const req = ['why my glaze keeps crawling on stoneware mugs']
  const lane = ['handmade pottery', 'crafts']
  const items = [
    it_('a', 'note', 'Glaze crawling on mugs: wipe dust before dipping'), // 3 request words: tier 1
    it_('b', 'reddit', 'my glaze always runs off the pot'), // 1 request word, audience: tier 2
    it_('c', 'research', 'Glaze Expo 2026 opens in Denver'), // 1 request word, research: cut (outside fact)
    it_('d', 'reddit', 'beginner pottery feels like throwing money at clay'), // 0 request words, niche lane: tier 3
    it_('e', 'research', 'pottery wheel prices rose 12%'), // lane only, research: never by the lane
    it_('f', 'note', 'Open on the finished piece'), // nothing shared: cut
  ]
  it('keeps the strong match, audience items with one word, and fills from her niche lane', () => {
    const { kept, record } = selectOutside(items, [...req, ...lane], { requestTexts: req, laneTexts: lane })
    expect(kept.map((k) => k.id)).toEqual(['a', 'b', 'd'])
    expect(record).toMatchObject({ offered: 6, kept: 3, kept_strong: 1, kept_one_word: 1, kept_lane: 1 })
  })
  it('the lane fill stops once enough request matches are kept', () => {
    const many = Array.from({ length: 5 }, (_, i) => it_(`s${i}`, 'note', `glaze crawling fix number ${i}`))
    const { kept, record } = selectOutside([...many, items[3]!], req, { requestTexts: req, laneTexts: lane })
    expect(kept.some((k) => k.id === 'd')).toBe(false)
    expect(record.kept_lane).toBe(0)
  })
  it('zero is still a valid answer when nothing is in her lane or request', () => {
    const { kept } = selectOutside([items[5]!], req, { requestTexts: req, laneTexts: lane })
    expect(kept).toEqual([])
  })
})
