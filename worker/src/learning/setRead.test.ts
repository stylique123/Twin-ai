import { describe, it, expect, vi } from 'vitest'
vi.mock('../db.js', () => ({ db: { from: vi.fn(), rpc: vi.fn() } }))
vi.mock('../env.js', () => ({ env: { geminiKey: 'fake' } }))
import { readSet, summariseSet, setFromLook, SET_PROMPT, MIN_SET_VIDEOS, type SetLook } from './setRead.js'
import { readEarlyAnswer } from '../earlyLookRules.js'
import { withSets } from './playbooks.js'

const look: SetLook = { posture: 'sitting', framing: 'chest_up', behind: 'shelf', light: 'window_front', colour: 'warm', angle: 'eye_level', in_hands: 'empty' }

describe('corpus set read', () => {
  it('asks the three early questions and the set in one prompt', () => {
    for (const k of ['talking_to_camera', 'people_on_camera', 'animated', 'posture', 'framing', 'behind', 'light', 'colour', 'angle', 'in_hands']) expect(SET_PROMPT).toContain(k)
  })
  it('one answer feeds both the talking-head check and the set', () => {
    const raw = { talking_to_camera: 'yes', people_on_camera: 'one', animated: 'no', ...look }
    expect(readEarlyAnswer(raw, 2).someoneTalkingToCamera).toBe(true)
    expect(readSet(raw)).toEqual(look)
  })
  it('drops anything not in the lists; all unsure is null', () => {
    expect(readSet({ posture: 'lying', behind: 'Nike store', light: 'unsure' })).toBeNull()
    expect(readSet({ posture: 'standing', behind: 'Nike store' })?.behind).toBeNull()
  })
  it('summarises only with enough videos', () => {
    expect(summariseSet(Array(MIN_SET_VIDEOS - 1).fill(look))).toBeNull()
    const s = summariseSet([...Array(7).fill(look), ...Array(3).fill({ ...look, posture: 'standing' })])
    expect(s?.videos).toBe(10)
    expect(s?.posture[0]).toEqual({ id: 'sitting', share: 0.7 })
    expect(setFromLook({ someoneTalkingToCamera: true, set: look })).toEqual(look)
    expect(setFromLook({ someoneTalkingToCamera: true })).toBeNull()
  })
  it('adds the set to niche playbooks and pools niches into their bucket', () => {
    const rows = [
      { key: 'n1', scope: 'niche' as const, scope_key: 'n1', bucket: 'beauty', playbook: { goal: null, videos: 12 } },
      { key: 'n1#sell', scope: 'niche' as const, scope_key: 'n1', bucket: 'beauty', playbook: { goal: 'sell', videos: 10 } },
      { key: 'n2', scope: 'niche' as const, scope_key: 'n2', bucket: 'beauty', playbook: { goal: null, videos: 12 } },
      { key: 'bucket:beauty', scope: 'bucket' as const, scope_key: 'bucket:beauty', bucket: 'beauty', playbook: { goal: null, videos: 24 } },
    ]
    const out = withSets(rows, new Map([['n1', Array(6).fill(look)], ['n2', Array(6).fill(look)]]))
    expect((out[0].playbook as { set?: unknown }).set).toBeUndefined() // 6 < 10
    expect((out[3].playbook as { set?: { videos: number } }).set?.videos).toBe(12)
  })
})
