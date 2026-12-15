// WHERE EACH SCENE IS FILMED, FROM scene.setup ONLY (owner, 11-12 Dec 2026: one
// flow, no old paths). scene.setup is always filled, by the server and by the
// recording-script adapter (packages/shared/src/script/sceneSetup.ts), and it
// already says whether a scene keeps the set-up before it (`same_as_last`) or
// what changes (`changes`). This groups the spoken scenes into places from that,
// so the script editor's strip, the script page's place dots and the recorder's
// card all read the same thing. It replaced setupPlan.ts, which re-derived the
// places from the free-text background and framing a second way.
import type { RecordingScene } from '@twinai/shared'

export interface Place {
  /** 'A', 'B', 'C'… in script order. */
  id: string
  /** Sit or stand, and where (setup.place). */
  where: string
  /** Phone height, distance, framing (setup.phone). */
  phone: string
  /** Every spoken scene filmed here, in script order. */
  sceneNumbers: number[]
}

export interface PlacePlan {
  places: Place[]
  /** The place of each scene; null for a silent insert or a scene with no set-up. */
  placeOf: Record<number, string | null>
}

type PlaceScene = Pick<RecordingScene, 'scene_number' | 'dialogue' | 'setup'>
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const clean = (s: string | null | undefined) => String(s ?? '').trim()

/** A new place starts at the first spoken scene and wherever the set-up changes. */
export function planPlaces(scenes: ReadonlyArray<PlaceScene>): PlacePlan {
  const places: Place[] = []
  const placeOf: Record<number, string | null> = {}
  let current: Place | null = null
  for (const s of [...scenes].sort((a, b) => a.scene_number - b.scene_number)) {
    const setup = s.setup
    if (clean(s.dialogue) === '' || !setup) { placeOf[s.scene_number] = null; continue }
    const keeps = current !== null && (setup.same_as_last || setup.changes.length === 0)
    if (!keeps) {
      current = { id: LETTERS[places.length] ?? `S${places.length + 1}`, where: clean(setup.place), phone: clean(setup.phone), sceneNumbers: [] }
      places.push(current)
    }
    current!.sceneNumbers.push(s.scene_number)
    placeOf[s.scene_number] = current!.id
  }
  return { places, placeOf }
}

/** The place of the first spoken scene: what the strip says before any scrolling. */
export function openingPlaceId(plan: PlacePlan): string | null {
  for (const n of Object.keys(plan.placeOf).map(Number).sort((a, b) => a - b)) {
    const id = plan.placeOf[n]
    if (id != null) return id
  }
  return null
}

/** True on the first scene of each place, where the strip has to change. */
export function startsPlace(plan: PlacePlan, sceneNumber: number): boolean {
  const id = plan.placeOf[sceneNumber]
  if (id == null) return false
  return plan.places.find((p) => p.id === id)?.sceneNumbers[0] === sceneNumber
}

/** The compact strip: "Setup A · Sit at a table near a window · Eye level". */
export function placeStrip(p: Place): string[] {
  const where = p.where.replace(/\.$/, '')
  const phone = p.phone.replace(/\.$/, '')
  return [`Setup ${p.id}`, ...(where ? [where] : []), ...(phone ? [phone] : [])]
}
