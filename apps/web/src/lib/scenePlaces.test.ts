import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SceneSetup } from '@twinai/shared'
import { planPlaces, openingPlaceId, startsPlace, placeStrip } from './scenePlaces'

const setup = (o: Partial<SceneSetup> = {}): SceneSetup => ({
  place: 'Sit at a table near a window', behind_you: 'A plain wall', light: 'Face the window', phone: 'Eye level',
  in_frame: null, wear: 'One solid colour', camera: 'front', same_as_last: true, changes: [], why: '', ...o,
})
const scene = (n: number, s: SceneSetup | null, dialogue: string | null = 'Words.') => ({ scene_number: n, dialogue, setup: s })

describe('places come from scene.setup only', () => {
  it('a new place starts where the set-up changes; silent scenes join none', () => {
    const plan = planPlaces([
      scene(1, setup({ same_as_last: false })),
      scene(2, setup()),
      scene(3, setup(), null),
      scene(4, setup({ same_as_last: false, changes: ['Stand by the shelf'], place: 'Stand by the shelf' })),
    ])
    expect(plan.places.map((p) => [p.id, p.sceneNumbers])).toEqual([['A', [1, 2]], ['B', [4]]])
    expect(plan.placeOf[3]).toBeNull()
    expect(openingPlaceId(plan)).toBe('A')
    expect(startsPlace(plan, 1)).toBe(true)
    expect(startsPlace(plan, 2)).toBe(false)
    expect(startsPlace(plan, 4)).toBe(true)
    expect(placeStrip(plan.places[1])).toEqual(['Setup B', 'Stand by the shelf', 'Eye level'])
  })

  it('scenes in any order are read in script order', () => {
    const plan = planPlaces([scene(2, setup()), scene(1, setup({ same_as_last: false }))])
    expect(plan.places).toHaveLength(1)
    expect(plan.places[0].sceneNumbers).toEqual([1, 2])
  })

  it('no screen reads the old set-up paths', () => {
    const root = join(__dirname, '..')
    for (const f of ['components/ScriptEditor.tsx', 'pages/Result.tsx', 'pages/v2/V2Capture.tsx']) {
      const src = readFileSync(join(root, f), 'utf8')
      expect(src, f).not.toMatch(/\b(planSetups|preRollChecklist|setupStrip|openingSetupId|startsSetup)\b/)
    }
  })
})
