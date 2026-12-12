import { describe, it, expect } from 'vitest'
import { parseRoleModel, withRoleModels, roleModelSummary, allowedFields, type RoleModelRow, type PlaybookLike } from '../roleModelMerge'

const niche: PlaybookLike = {
  key: 'skincare#teach', videos: 40,
  playbook: {
    goal: 'teach', hook: { median_sec: 3, moves: [{ id: 'question', share: 0.6 }, { id: 'bold_claim', share: 0.4 }] },
    opening: [{ id: 'question', share: 0.6 }], close: [{ id: 'summary', share: 1 }],
    pace: { median_wpm: 150, median_duration_sec: 40 },
  },
}
const rm = (over: Partial<RoleModelRow> = {}, pb: RoleModelRow['playbook'] = {}): RoleModelRow => ({
  raw: '@idol', handle: 'idol', status: 'ready', match: 'same', videos_read: 12,
  playbook: {
    hook: { median_sec: 1, moves: [{ id: 'bold_claim', share: 1 }] }, opening: [{ id: 'bold_claim', share: 1 }],
    story: { share: 0.8, median_at_sec: 2, median_at_pct: 10 }, close: [{ id: 'punchline', share: 1 }],
    pace: { median_wpm: 190, median_duration_sec: 30 }, ...pb,
  },
  ...over,
})

describe('parseRoleModel', () => {
  it('reads handles and profile links', () => {
    expect(parseRoleModel('@Jane.Doe')).toEqual({ platform: null, handle: 'Jane.Doe' })
    expect(parseRoleModel('https://www.tiktok.com/@jane_doe?lang=en')).toEqual({ platform: 'tiktok', handle: 'jane_doe' })
    expect(parseRoleModel('instagram.com/jane.doe/')).toEqual({ platform: 'instagram', handle: 'jane.doe' })
    expect(parseRoleModel('https://youtube.com/@JaneDoe')).toEqual({ platform: 'youtube', handle: 'JaneDoe' })
  })
  it('refuses video links, sentences and junk', () => {
    expect(parseRoleModel('https://www.tiktok.com/@jane/video/123')).toBeNull()
    expect(parseRoleModel('https://www.instagram.com/reel/abc/')).toBeNull()
    expect(parseRoleModel('https://youtu.be/abc')).toBeNull()
    expect(parseRoleModel('someone like Mel Robbins')).toBeNull()
    expect(parseRoleModel('')).toBeNull()
  })
})

describe('withRoleModels', () => {
  it('changes nothing without a usable role model', () => {
    expect(withRoleModels(niche, []).row).toBe(niche)
    expect(withRoleModels(niche, [rm({ status: 'not_enough' })]).row).toBe(niche)
    expect(withRoleModels(niche, [rm({ videos_read: 9 })]).row).toBe(niche)
  })
  it('same niche: her niche keeps the bigger weight; gaps are filled', () => {
    const { row, used } = withRoleModels(niche, [rm()])
    const p = row!.playbook!
    expect(p.goal).toBe('teach')
    expect(p.hook!.moves![0]).toEqual({ id: 'bold_claim', share: 0.61 }) // 0.65*0.4 + 0.35*1
    expect(p.pace!.median_wpm).toBe(164) // 0.65*150 + 0.35*190
    expect(p.story!.share).toBe(0.8) // her niche had no story read: filled
    expect(used).toContainEqual({ field: 'story', how: 'fill' })
    expect(used).toContainEqual({ field: 'hook', how: 'blend' })
  })
  it('a different niche only shapes pace and set', () => {
    const { row, used } = withRoleModels(niche, [rm({ match: 'far' })])
    expect(used.map((u) => u.field)).toEqual(['pace'])
    expect(row!.playbook!.hook).toEqual(niche.playbook!.hook)
    expect(row!.playbook!.close).toEqual(niche.playbook!.close)
  })
  it('a near niche never touches hooks or openings', () => {
    expect(allowedFields('near')).not.toContain('hook')
    expect(allowedFields('near')).not.toContain('opening')
    const { used } = withRoleModels(niche, [rm({ match: 'near' })])
    expect(used.map((u) => u.field)).not.toContain('hook')
  })
  it('two role models: blend when they agree, else the closer one', () => {
    const a = rm({ raw: '@a', handle: 'a', match: 'near' }, { close: [{ id: 'punchline', share: 1 }] })
    const b = rm({ raw: '@b', handle: 'b', match: 'same' }, { close: [{ id: 'cliffhanger', share: 1 }] })
    const { row } = withRoleModels(null, [a, b])
    expect(row!.playbook!.close).toEqual([{ id: 'cliffhanger', share: 1 }]) // disagree → the same-niche one
    const c = rm({ raw: '@c', handle: 'c', match: 'same' }, { pace: { median_wpm: 170, median_duration_sec: 30 } })
    const both = withRoleModels(null, [rm(), c]).row!.playbook!
    expect(both.pace!.median_wpm).toBe(180) // both "fast": averaged
  })
  it('never carries more than 2 role models', () => {
    const r = withRoleModels(null, [rm({ raw: '1', handle: '1' }), rm({ raw: '2', handle: '2' }), rm({ raw: '3', handle: '3' })])
    expect(r.models).toEqual(['1', '2'])
  })
})

describe('roleModelSummary', () => {
  it('says it plainly', () => {
    expect(roleModelSummary(rm().playbook)).toBe('fast hooks, bold openers, story first')
    expect(roleModelSummary(null)).toBeNull()
  })
})
