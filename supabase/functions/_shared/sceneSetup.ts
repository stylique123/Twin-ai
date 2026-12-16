// GENERATED FROM packages/shared/src/script/sceneSetup.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
/**
 * SET UP THIS SCENE (owner, 10 Dec 2026: "before every scene tell them about the
 * background, the sitting posture, the lighting and colours, the objects and
 * the angle, learned from the corpus and the internet").
 *
 * ⚠️ MEASURED BEFORE THIS EXISTED (prod, 8-10 Dec, 155 scripts, 704 scenes):
 *   - only 299 scenes (42%) said where to film, and 296 of those said the same
 *     sentence ("Clean neutral wall, facing the brightest window"), copied from
 *     an example in the writer's instructions;
 *   - no scene said sit or stand, phone height, distance, framing or colour.
 *
 * What this does: gives EVERY scene a `setup`, built by code, $0, no model call:
 *   1. Filming rules that hold in any room (face the light, phone at eye level,
 *      an arm's length away, ~1 m from the wall, nothing bright or moving behind
 *      you, solid colours). Sources: university and creator filming guides
 *      (Columbia Law, Queen's Smith, Waterloo, Victoria Education).
 *   2. How the top videos of her niche look, when the playbook has 10+ of them
 *      (niche_playbooks.playbook.set, from the corpus deep read's frames).
 *   3. What is in frame comes ONLY from the beat's own `in_frame` (her saved
 *      product, set by productShots). Nothing about her room, furniture or
 *      clothes is assumed: a place is described as a kind of spot to look for.
 *
 * It never touches a spoken line, so it cannot change a script's score.
 *
 * Pure: no I/O. The Deno copy is GENERATED.
 */

export interface SceneSetup {
  /** Sit or stand, and where. */
  place: string
  /** What is behind her and what to clear away. */
  behind_you: string
  /** Where the light comes from. */
  light: string
  /** Phone height, distance, framing; or where to point the back camera. */
  phone: string
  /** Her product or object in shot, only from the beat. Null = just her. */
  in_frame: string | null
  /** What to wear: a colour rule, never a named garment. */
  wear: string
  camera: 'front' | 'back'
  /** Nothing changes from the scene before (always false on scene 1). */
  same_as_last: boolean
  /** The one or two things that change before this scene. Empty on scene 1. */
  changes: string[]
  /** One line on why, from the niche when we have enough top videos. */
  why: string
}

export interface SetShare { id: string; share: number }
/** niche_playbooks.playbook.set (worker/src/learning/setRead.ts). */
export interface NicheSet {
  videos: number
  posture?: SetShare[]
  framing?: SetShare[]
  behind?: SetShare[]
  light?: SetShare[]
  colour?: SetShare[]
  angle?: SetShare[]
  in_hands?: SetShare[]
}

export interface SetupBeat {
  camera?: string | null
  in_frame?: string | null
  set_up_first?: string | null
  /** Legacy: kept only so the old "where to film" text is not lost. */
  location?: string | null
}

export interface SetupContext {
  /** The niche's look, from its playbook. Null or thin = filming rules only. */
  nicheSet?: NicheSet | null
  /** Shown in "why" lines, e.g. "skincare". */
  nicheLabel?: string | null
  /** The arc row (arcShape.arcFor: goal and picked angle): sell, entertain, answer, story, teach. */
  row?: string | null
  /** The product this video is about, or '' for none. */
  productName?: string | null
}

/**
 * What is behind her, by the kind of video and whether a product is in it
 * (owner 16 Dec; reel-psychology 6a: a real place from her work, 1-2 m of
 * depth, one thing that ties to the topic; never a blank wall). Names no
 * furniture or room she has not told us: it describes a kind of spot to look for.
 */
function behindFor(row: string, product: string): string {
  const clear = 'Clear away anything moving, messy or bright: no window, lamp or TV behind you.'
  const p = clean(product).replace(/\s*\([^)]*\)\s*/g, ' ').trim()
  switch (row) {
    case 'sell':
      return `${clear} Film where the ${p || 'thing you sell'} lives or gets used (a shelf, a counter, your work spot), with one or two tidy things from it behind you.`
    case 'teach':
      return `${clear} Film where you do this for real, or at a tidy desk with the one tool you teach with in reach. One thing behind you that fits the lesson.`
    case 'story':
      return `${clear} Film somewhere that feels like the story: a place from it if you have one, or a calm, lived-in corner with warm light.`
    case 'entertain':
      return `${clear} A real, lived-in spot is better than a tidy one. Nothing staged.`
    case 'answer':
      return `${clear} A calm, plain spot so the answer is what people watch, with one small thing behind you that fits the question.`
    default:
      return `${clear} One or two tidy things that fit your topic are fine.`
  }
}

export const MIN_NICHE_VIDEOS = 10
/** A niche habit is quoted only when most of its top videos share it. */
const MOST = 0.5

const top = (l: SetShare[] | undefined): SetShare | null => {
  const t = (l ?? [])[0]
  return t && t.share >= MOST ? t : null
}

const BEHIND_SPOT: Record<string, string> = {
  plain_wall: 'a plain wall',
  shelf: 'a tidy shelf',
  desk_office: 'a desk or work table',
  kitchen: 'a kitchen counter',
  living_room: 'a sofa or living-room corner',
  bedroom: 'a tidy corner of a bedroom',
  studio: 'a clean, simple corner',
  outdoors: 'outside, in open shade',
  car: 'a parked car',
  shop_or_workplace: 'the place you work',
}

const LIGHT_LINE: Record<string, string> = {
  window_front: 'Face a window so daylight falls on your face.',
  window_side: 'Sit side-on to a window so daylight falls across your face.',
  ring_or_lamp_front: 'Put a lamp or ring light in front of you, just above eye level.',
  outdoor_daylight: 'Film in open shade, not in direct sun.',
}

const FRAMING_LINE: Record<string, string> = {
  face: 'close, face and shoulders',
  chest_up: 'chest-up',
  waist_up: 'waist-up',
  wide: 'waist-up',
}

const COLOUR_LINE: Record<string, string> = {
  warm: 'warm, soft colours',
  cool: 'cool, clean colours',
  neutral: 'calm, neutral colours',
  colourful: 'bright, bold colours',
}

const clean = (s: unknown): string => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '')
const isBack = (b: SetupBeat): boolean => /back/i.test(clean(b.camera)) && !/front/i.test(clean(b.camera))
const sentence = (s: string): string => (s && !/[.!?]$/.test(s) ? `${s}.` : s)

interface NicheLook {
  posture: string | null
  behind: string | null
  light: string | null
  framing: string | null
  colour: string | null
  videos: number
}

function readNiche(ctx: SetupContext): NicheLook | null {
  const s = ctx.nicheSet
  if (!s || !(s.videos >= MIN_NICHE_VIDEOS)) return null
  return {
    posture: top(s.posture)?.id ?? null,
    behind: top(s.behind)?.id ?? null,
    light: top(s.light)?.id ?? null,
    framing: top(s.framing)?.id ?? null,
    colour: top(s.colour)?.id ?? null,
    videos: s.videos,
  }
}

/** The set that stays the same for the whole video (front camera). */
function baseSetup(ctx: SetupContext): Omit<SceneSetup, 'in_frame' | 'camera' | 'same_as_last' | 'changes' | 'phone'> & { frontPhone: string } {
  const n = readNiche(ctx)
  const spot = n?.behind ? BEHIND_SPOT[n.behind] : undefined
  const posture = n?.posture === 'standing' ? 'Stand' : n?.posture === 'sitting' ? 'Sit' : 'Sit or stand, whichever feels natural,'
  const place = spot && spot !== 'a plain wall'
    ? `${posture} about 1 m in front of ${spot} if you have one, or any plain wall. Keep the same spot for every scene.`
    : `${posture} about 1 m in front of a plain wall or a tidy shelf. Keep the same spot for every scene.`
  const behind_you = behindFor(clean(ctx.row), clean(ctx.productName))
  const nicheLight = n?.light ? LIGHT_LINE[n.light] : undefined
  const light = `${nicheLight ?? 'Face a window or a lamp so light falls on your face.'} No window or bright lamp behind you. If the ceiling light puts shadows under your eyes, switch it off.`
  const framing = (n?.framing && FRAMING_LINE[n.framing]) || 'chest-up'
  const frontPhone = `Front camera. Prop the phone at eye level or a little above, about an arm's length away, ${framing}, with a little space above your head. Wipe the lens.`
  const wear = 'A solid colour that stands out from what is behind you. No fine stripes, small checks or big logos.'
  const label = clean(ctx.nicheLabel)
  const why = n
    ? `From ${n.videos} top ${label ? `${label} ` : ''}videos: ${[
      n.posture ? `most are filmed ${n.posture === 'standing' ? 'standing' : n.posture === 'sitting' ? 'sitting' : 'on the move'}` : null,
      n.framing ? `${FRAMING_LINE[n.framing]}` : null,
      n.light && LIGHT_LINE[n.light] ? 'with light in front of the face' : null,
      n.colour ? `in ${COLOUR_LINE[n.colour]}` : null,
    ].filter(Boolean).join(', ') || 'light on the face and a steady phone'}.`
    : 'Light on your face and a steady phone at eye level are what make a phone video look professional.'
  return { place, behind_you, light, wear, why, frontPhone }
}

/**
 * One `setup` per beat, in order. Scene 1 always gets the full set-up; each
 * later scene says what changes, or `same_as_last`.
 */
export function buildSceneSetups(beats: readonly SetupBeat[], ctx: SetupContext = {}): SceneSetup[] {
  const base = baseSetup(ctx)
  const out: SceneSetup[] = []
  let prev: { camera: 'front' | 'back'; in_frame: string | null } | null = null
  for (const b of beats) {
    const camera: 'front' | 'back' = isBack(b) ? 'back' : 'front'
    const inFrame = clean(b.in_frame) || null
    const first = clean(b.set_up_first)
    const phone = camera === 'back'
      ? `Back camera. Hold the phone steady, close to ${inFrame ? 'what is in frame' : 'what this line is about'}, and let it fill most of the shot.`
      : base.frontPhone
    const changes: string[] = []
    if (prev) {
      if (camera !== prev.camera) changes.push(camera === 'back' ? 'Flip to the back camera.' : 'Flip back to the front camera.')
      if (inFrame && inFrame !== prev.in_frame) changes.push(sentence(`In frame: ${inFrame.replace(/\.$/, '')}`))
      if (!inFrame && prev.in_frame) changes.push('Put the product down, out of shot.')
    }
    if (first && !changes.some((c) => c.includes(first))) changes.push(sentence(first))
    out.push({
      place: base.place,
      behind_you: base.behind_you,
      light: base.light,
      phone,
      in_frame: inFrame,
      wear: base.wear,
      camera,
      same_as_last: prev !== null && changes.length === 0,
      changes: prev === null ? (first ? [sentence(first)] : []) : changes,
      why: base.why,
    })
    prev = { camera, in_frame: inFrame }
  }
  return out
}

/**
 * Writes `setup` onto every beat of a blueprint's script, in place, and returns
 * how many beats got one. Call it once, after the last clean-up and before save.
 */
export function attachSceneSetups(blueprint: { script?: unknown } | null | undefined, ctx: SetupContext = {}): number {
  const beats = Array.isArray(blueprint?.script) ? blueprint!.script as Array<Record<string, unknown>> : []
  if (beats.length === 0) return 0
  const setups = buildSceneSetups(beats as SetupBeat[], ctx)
  beats.forEach((b, i) => { if (b && typeof b === 'object') b.setup = setups[i] })
  return setups.length
}

/** A stored `setup`, or null when the beat has none (scripts made before it). */
export function readSceneSetup(v: unknown): SceneSetup | null {
  if (!v || typeof v !== 'object') return null
  const s = v as Record<string, unknown>
  const str = (k: string) => (typeof s[k] === 'string' ? (s[k] as string) : '')
  if (!str('place') || !str('light') || !str('phone')) return null
  return {
    place: str('place'),
    behind_you: str('behind_you'),
    light: str('light'),
    phone: str('phone'),
    in_frame: str('in_frame') || null,
    wear: str('wear'),
    camera: s.camera === 'back' ? 'back' : 'front',
    same_as_last: s.same_as_last === true,
    changes: Array.isArray(s.changes) ? (s.changes as unknown[]).filter((c): c is string => typeof c === 'string') : [],
    why: str('why'),
  }
}
