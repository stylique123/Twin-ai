// HOW THE TOP VIDEOS OF A NICHE LOOK (owner, 10 Dec 2026: "before every scene
// tell them the background, the sitting posture, the lighting, the colours,
// what is in frame and the angle, learned from the corpus").
//
// The deep read already downloads two frames of each top-100 video to check it
// is a talking head. This asks the SAME call a few more questions about the
// set, so the extra cost is a few output words, not a second call.
//
// ⚠️ IT OBSERVES THE SET, NEVER THE PERSON OR THE CONTENT. No names, no brands,
// no text on screen. Every answer is an enum; anything else is dropped.
// ⚠️ The three early-look answers are read by the existing readEarlyAnswer, so
// the talking-head check behaves exactly as before.

import { EARLY_LOOK_FRAMES } from '../earlyLookRules.js'

export const POSTURES = ['sitting', 'standing', 'walking'] as const
export const FRAMINGS = ['face', 'chest_up', 'waist_up', 'wide'] as const
export const BEHINDS = ['plain_wall', 'shelf', 'desk_office', 'kitchen', 'living_room', 'bedroom', 'studio', 'outdoors', 'car', 'shop_or_workplace', 'other'] as const
export const LIGHTS = ['window_front', 'window_side', 'ring_or_lamp_front', 'overhead', 'outdoor_daylight', 'dark_moody', 'backlit'] as const
export const COLOURS = ['warm', 'cool', 'neutral', 'colourful'] as const
export const ANGLES = ['eye_level', 'above', 'below'] as const
export const HANDS = ['empty', 'product', 'phone_or_screen', 'prop', 'drink_or_food'] as const

export interface SetLook {
  posture: (typeof POSTURES)[number] | null
  framing: (typeof FRAMINGS)[number] | null
  behind: (typeof BEHINDS)[number] | null
  light: (typeof LIGHTS)[number] | null
  colour: (typeof COLOURS)[number] | null
  angle: (typeof ANGLES)[number] | null
  in_hands: (typeof HANDS)[number] | null
}

const list = (v: readonly string[]) => v.map((x) => `"${x}"`).join(', ')

export const SET_SYSTEM = `You answer questions about still frames from a video.

Answer only from what the frames show. If a frame does not settle a question,
answer "unsure". A wrong guess is worse than "unsure".`

/** The early-look prompt's three questions plus the set. One call, one JSON. */
export const SET_PROMPT = `You are shown ${EARLY_LOOK_FRAMES} still frames from one short video.

1. talking_to_camera: Is a real person facing the camera and speaking to whoever
   is watching? Answer "yes", "no" or "unsure".
2. people_on_camera: How many real people can you see? "none", "one", "multiple" or "unsure".
3. animated: Is this drawn or animated rather than filmed? "yes", "no" or "unsure".

Then describe only the SET, never the person, their words, brands or any text:
4. posture: ${list(POSTURES)}
5. framing (how much of the person fills the frame): ${list(FRAMINGS)}
6. behind (what is behind the person): ${list(BEHINDS)}
7. light (where the light on the face comes from): ${list(LIGHTS)}
8. colour (overall colour mood of the frame): ${list(COLOURS)}
9. angle (camera height against the eyes): ${list(ANGLES)}
10. in_hands: ${list(HANDS)}
Answer "unsure" for any of 4-10 the frames do not settle.

Reply as JSON only: {"talking_to_camera":"...","people_on_camera":"...","animated":"...","posture":"...","framing":"...","behind":"...","light":"...","colour":"...","angle":"...","in_hands":"..."}`

const pick = <T extends string>(v: unknown, l: readonly T[]): T | null =>
  typeof v === 'string' && (l as readonly string[]).includes(v) ? (v as T) : null

/** Untrusted model answer → enums only. All-unsure is null, not an empty look. */
export function readSet(raw: unknown): SetLook | null {
  const r = (raw && typeof raw === 'object') ? raw as Record<string, unknown> : {}
  const s: SetLook = {
    posture: pick(r.posture, POSTURES),
    framing: pick(r.framing, FRAMINGS),
    behind: pick(r.behind, BEHINDS),
    light: pick(r.light, LIGHTS),
    colour: pick(r.colour, COLOURS),
    angle: pick(r.angle, ANGLES),
    in_hands: pick(r.in_hands, HANDS),
  }
  return Object.values(s).some((v) => v !== null) ? s : null
}

export interface SetShare { id: string; share: number }
/** What a niche's top videos look like: shares of each answer, biggest first. */
export interface SetSummary {
  videos: number
  posture: SetShare[]
  framing: SetShare[]
  behind: SetShare[]
  light: SetShare[]
  colour: SetShare[]
  angle: SetShare[]
  in_hands: SetShare[]
}

export const MIN_SET_VIDEOS = 10

function shares(vals: ReadonlyArray<string | null>, n: number): SetShare[] {
  const m = new Map<string, number>()
  for (const v of vals) if (v) m.set(v, (m.get(v) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4)
    .map(([id, k]) => ({ id, share: Math.round((k / n) * 100) / 100 }))
}

/** Null under MIN_SET_VIDEOS: a "most top videos…" line needs enough videos. */
export function summariseSet(looks: ReadonlyArray<SetLook | null | undefined>): SetSummary | null {
  const ls = looks.filter((l): l is SetLook => !!l)
  const n = ls.length
  if (n < MIN_SET_VIDEOS) return null
  return {
    videos: n,
    posture: shares(ls.map((l) => l.posture), n),
    framing: shares(ls.map((l) => l.framing), n),
    behind: shares(ls.map((l) => l.behind), n),
    light: shares(ls.map((l) => l.light), n),
    colour: shares(ls.map((l) => l.colour), n),
    angle: shares(ls.map((l) => l.angle), n),
    in_hands: shares(ls.map((l) => l.in_hands), n),
  }
}

/** The set as stored inside corpus_deep_reads.look (jsonb), or null. */
export function setFromLook(look: unknown): SetLook | null {
  const s = (look && typeof look === 'object') ? (look as Record<string, unknown>).set : null
  return s ? readSet(s) : null
}
