import { describe, expect, it } from 'vitest'
import { fillBeatShots } from '../shotCraft'

const FIELDS = ['camera', 'device', 'action_posing', 'gesture', 'in_frame', 'set_up_first'] as const
type B = Record<string, unknown>
const script = (): B[] => [
  { section: 'Hook', line: 'I stopped losing sales in one week.' },
  { section: 'Body', line: 'It started with one bad order.' },
  { section: 'Body', line: 'Then I changed the box.' },
  { section: 'Body', line: 'Here is the tin.', camera: 'back' },
  { section: 'Body', line: 'That was the whole fix.' },
  { section: 'CTA', line: 'Try it this week.' },
  { section: 'Body', line: '' },
]

describe('fillBeatShots: every spoken beat carries the full shot', () => {
  for (const row of ['sell', 'entertain', 'answer', 'story', 'teach'] as const) {
    for (const prod of ['', 'Melt Balm']) {
      it(`${row}, ${prod ? 'with' : 'without'} a product: 100% of spoken beats complete`, () => {
        const r = fillBeatShots(script(), { row, productName: prod, kind: prod ? 'in_hand' : null })
        expect(r.spoken).toBe(6)
        expect(r.complete).toBe(6)
        for (const b of r.script.filter((x) => x.line)) for (const f of FIELDS) expect(String(b[f] ?? '')).not.toBe('')
        expect(r.script[6]).toEqual(script()[6]) // an empty beat is left alone
      })
    }
  }
  it('never changes a line and keeps a field that was already set', () => {
    const s = script(); s[1] = { ...s[1], action_posing: 'Her own move.', in_frame: 'Her desk.' }
    const r = fillBeatShots(s, { row: 'story' })
    expect(r.script.map((b) => b.line)).toEqual(s.map((b) => b.line))
    expect(r.script[1].action_posing).toBe('Her own move.')
    expect(r.script[1].in_frame).toBe('Her desk.')
  })
  it('the shot changes with the mode', () => {
    const f = (row: string) => fillBeatShots(script(), { row }).script
    expect(f('teach')[1].action_posing).toMatch(/fingers/)
    expect(f('story')[1].action_posing).toMatch(/remember/)
    expect(f('sell')[1].action_posing).not.toBe(f('teach')[1].action_posing)
    expect(f('story')[0].action_posing).toMatch(/motion/)
  })
  it('a product with a second screen films the screen on the back camera, a held one the product', () => {
    const screen = fillBeatShots(script(), { row: 'sell', productName: 'FlowDesk', kind: 'second_screen' }).script[3]
    expect(screen.device).toBe('back_camera_screen')
    expect(screen.action_posing).toMatch(/off-angle/)
    const hand = fillBeatShots(script(), { row: 'sell', productName: 'Melt Balm', kind: 'in_hand' }).script[3]
    expect(hand.device).toBe('back_camera_hand')
    expect(hand.in_frame).toBe('The Melt Balm up close.')
  })
  it('her own show_action leads on a back-camera beat, and no product is invented', () => {
    const r = fillBeatShots(script(), { row: 'sell', productName: '', kind: null, showAction: 'Press the lid until it clicks.' }).script[3]
    expect(r.action_posing).toMatch(/Press the lid until it clicks/)
    expect(JSON.stringify(fillBeatShots(script(), { row: 'sell' }).script)).not.toMatch(/Melt Balm/)
  })
  it('a camera flip is said in set_up_first', () => {
    const r = fillBeatShots(script(), { row: 'sell' }).script
    expect(r[3].set_up_first).toMatch(/Flip to the back camera/)
    expect(r[4].set_up_first).toMatch(/Flip back to the front camera/)
  })
})
