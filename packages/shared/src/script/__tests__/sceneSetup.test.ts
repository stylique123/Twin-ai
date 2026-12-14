import { describe, it, expect } from 'vitest'
import { buildSceneSetups, attachSceneSetups, readSceneSetup, type NicheSet } from '../sceneSetup'
import { buildRecordingScript } from '../../recordingScriptAdapter'

const beats = [
  { camera: 'front' },
  { camera: 'front' },
  { camera: 'back', in_frame: 'The Melt Balm up close in your hands.', set_up_first: 'Have the Melt Balm within reach.' },
  { camera: 'front' },
]

describe('set up this scene', () => {
  it('gives every scene place, behind you, light, phone and wear', () => {
    const s = buildSceneSetups(beats)
    expect(s).toHaveLength(4)
    for (const x of s) for (const k of ['place', 'behind_you', 'light', 'phone', 'wear', 'why'] as const) expect(x[k].length).toBeGreaterThan(10)
  })

  it('scene 1 is the full set-up; later scenes say only what changes', () => {
    const s = buildSceneSetups(beats)
    expect(s[0].same_as_last).toBe(false)
    expect(s[1].same_as_last).toBe(true)
    expect(s[1].changes).toEqual([])
    expect(s[2].camera).toBe('back')
    expect(s[2].changes.join(' ')).toMatch(/Flip to the back camera/)
    expect(s[2].changes.join(' ')).toMatch(/Melt Balm/)
    expect(s[3].changes.join(' ')).toMatch(/Flip back to the front camera/)
    expect(s[3].changes.join(' ')).toMatch(/Put the product down/)
  })

  it('never names a thing that is not in the beat (no invented room or clothes)', () => {
    const s = buildSceneSetups([{ camera: 'front' }])
    expect(s[0].in_frame).toBeNull()
    expect(s[0].place).not.toMatch(/your (sofa|desk|kitchen|lamp|chair)/i)
    expect(s[0].wear).not.toMatch(/sweater|shirt|apron/i)
  })

  it('uses the niche look only with 10+ top videos and a clear majority', () => {
    const niche: NicheSet = { videos: 40, posture: [{ id: 'standing', share: 0.7 }], behind: [{ id: 'kitchen', share: 0.6 }], light: [{ id: 'window_side', share: 0.55 }], framing: [{ id: 'waist_up', share: 0.5 }], colour: [{ id: 'warm', share: 0.6 }] }
    const s = buildSceneSetups([{}], { nicheSet: niche, nicheLabel: 'baking' })[0]
    expect(s.place).toMatch(/^Stand .*kitchen counter if you have one, or any plain wall/)
    expect(s.light).toMatch(/side-on to a window/)
    expect(s.phone).toMatch(/waist-up/)
    expect(s.why).toMatch(/From 40 top baking videos: most are filmed standing/)
    const thin = buildSceneSetups([{}], { nicheSet: { ...niche, videos: 9 } })[0]
    expect(thin.place).toMatch(/^Sit or stand/)
    const split = buildSceneSetups([{}], { nicheSet: { videos: 40, posture: [{ id: 'standing', share: 0.4 }] } })[0]
    expect(split.place).toMatch(/^Sit or stand/)
  })

  it('attaches to a blueprint and reads back', () => {
    const bp = { script: beats.map((b) => ({ ...b, line: 'x' })) }
    expect(attachSceneSetups(bp)).toBe(4)
    expect(readSceneSetup((bp.script[2] as Record<string, unknown>).setup)?.camera).toBe('back')
    expect(readSceneSetup({ place: 'x' })).toBeNull()
  })

  it('the recorder gets a set-up on every spoken scene, also for old scripts', () => {
    const bp = {
      hook_options: ['A hook line here'],
      script: [
        { section: 'Hook', line: 'A hook line here', direction: '' },
        { section: 'Body', line: 'The middle of the story goes here.', direction: '' },
        { section: 'CTA', line: 'Follow for part two.', direction: '' },
      ],
    }
    const rs = buildRecordingScript({ generationId: 'g1', blueprint: bp as never })
    const spoken = rs.scenes.filter((s) => s.show_in_teleprompter)
    expect(spoken.length).toBeGreaterThan(0)
    for (const s of spoken) {
      expect(s.setup?.light).toBeTruthy()
      expect(s.background).toBe(s.setup?.place)
    }
  })
})
