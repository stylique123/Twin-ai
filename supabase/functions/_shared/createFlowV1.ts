// GENERATED FROM packages/shared/src/script/createFlowV1.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// CREATE FLOW v1 (owner-approved 10 Dec; spec /mnt/project-files/spec/create-flow-final.md, "## Contract").
//
// One flow for everyone: Start -> goal -> 1-3 questions -> 3 directions -> write.
// This module turns the v1 request body into what the writer already understands
// and holds the per-goal rules (product role, ending). It has no imports so the
// edge copy is generated, never retyped.

export const V1_GOALS = ['sell', 'leads', 'teach', 'story', 'conversation', 'decide'] as const
export type V1Goal = (typeof V1_GOALS)[number]
export const V1_STARTS = ['idea', 'reference', 'product', 'gallery'] as const
export type V1Start = (typeof V1_STARTS)[number]
export type WriterGoal = 'sell' | 'leads' | 'educate' | 'personal_brand' | 'conversations'

const MAP: Record<Exclude<V1Goal, 'decide'>, WriterGoal> = {
  sell: 'sell',
  leads: 'leads',
  teach: 'educate',
  story: 'personal_brand',
  conversation: 'conversations',
}

/**
 * "Decide for me": the server picks from what she gave, never from a guess.
 * A product with a saved offer sells; a story of hers tells it; a "how/why" note teaches;
 * otherwise a story-led video (her moment carries it), which needs no product.
 */
export function decideGoal(ctx: { hasProduct: boolean; productHasOffer?: boolean; hasStory: boolean; note?: string }): WriterGoal {
  if (ctx.hasProduct && ctx.productHasOffer) return 'sell'
  if (ctx.hasStory) return 'personal_brand'
  if (/\b(how|why|what|steps?|mistakes?|tips?|guide|learn)\b/i.test(String(ctx.note ?? ''))) return 'educate'
  return 'personal_brand'
}

export function mapGoal(goal: unknown, ctx: { hasProduct: boolean; productHasOffer?: boolean; hasStory: boolean; note?: string }): WriterGoal | null {
  const g = String(goal ?? '').trim()
  if (g === 'decide') return decideGoal(ctx)
  return (MAP as Record<string, WriterGoal>)[g] ?? null
}

export function isV1Goal(goal: unknown): goal is V1Goal {
  return (V1_GOALS as readonly string[]).includes(String(goal ?? '').trim())
}

/** The goal she would recognise, for `goal_resolved` in responses. */
export const V1_OF: Record<WriterGoal, V1Goal> = { sell: 'sell', leads: 'leads', educate: 'teach', personal_brand: 'story', conversations: 'conversation' }

export interface ProductRole {
  /** offer: the product is what the video sells. signup: DM/signup, no price. tool: named only as what she used. none: not named. */
  role: 'offer' | 'signup' | 'tool' | 'none'
  /** Price only if she saved one; never invented. */
  price: 'only_saved' | 'never'
  /** Claim rules apply to every product line. */
  claimRules: true
  /** Sponsor/affiliate disclosure whenever the product appears. */
  disclosure: true
  /** Whether a pitch line may appear at all. */
  pitch: boolean
}

export function productRole(goal: WriterGoal, hasProduct: boolean): ProductRole {
  const base = { claimRules: true as const, disclosure: true as const }
  if (!hasProduct) return { ...base, role: 'none', price: 'never', pitch: false }
  switch (goal) {
    case 'sell': return { ...base, role: 'offer', price: 'only_saved', pitch: true }
    case 'leads': return { ...base, role: 'signup', price: 'never', pitch: true }
    case 'educate': return { ...base, role: 'tool', price: 'never', pitch: false }
    case 'personal_brand': return { ...base, role: 'tool', price: 'never', pitch: false }
    case 'conversations': return { ...base, role: 'none', price: 'never', pitch: false }
  }
}

/** One ending per goal (spec Step 5). */
export const ENDING: Record<WriterGoal, string> = {
  sell: 'plain_offer',
  leads: 'dm_or_signup',
  educate: 'save_this',
  personal_brand: 'the_lesson',
  conversations: 'one_viewer_question',
}

/** Script order for every goal. */
export const BEAT_ORDER = ['hook', 'problem', 'proof', 'payoff', 'ending'] as const

export type Ingredient = 'hook' | 'problem' | 'proof' | 'payoff'

/** Which of the 4 ingredients a question fills, from its key or kind. */
export function ingredientOf(q: { key?: string; kind?: string }): Ingredient {
  const k = `${q.key ?? ''} ${q.kind ?? ''}`.toLowerCase()
  if (/moment|story|first_customer|almost_quit|launch|problem|pain|struggle/.test(k)) return 'problem'
  if (/proof|result|number|product_fact|steps|before|after|imp\b|:imp:/.test(k)) return 'proof'
  if (/payoff|lesson|opinion|takeaway|offer|cta/.test(k)) return 'payoff'
  if (/hook|open/.test(k)) return 'hook'
  return 'problem'
}

/** 30 | 60 | 90 | "same" (the reference's measured length, rounded to the nearest allowed). */
export function targetSecondsV1(raw: unknown, referenceSec: number | null): 30 | 60 | 90 {
  const pick = (n: number): 30 | 60 | 90 => (n <= 45 ? 30 : n <= 75 ? 60 : 90)
  if (raw === 'same') return referenceSec && referenceSec > 0 ? pick(referenceSec) : 60
  const n = Number(raw)
  return n === 30 || n === 60 || n === 90 ? n : 60
}

export interface V1Error { field: string; error: string }

/** Field checks before any work. Sell and leads need a product of hers. */
export function validateV1(body: Record<string, unknown>): V1Error | null {
  const start = String(body.start ?? '').trim()
  if (start && !(V1_STARTS as readonly string[]).includes(start)) return { field: 'start', error: 'Pick how to start: idea, reference, product or gallery.' }
  const goal = String(body.goal ?? '').trim()
  if (goal && !isV1Goal(goal) && !['educate', 'personal_brand', 'conversations', 'authority', 'entertain', 'followers'].includes(goal)) return { field: 'goal', error: 'Pick what the video should do.' }
  if ((goal === 'sell' || goal === 'leads') && !String(body.selected_product_id ?? '').trim()) return { field: 'selected_product_id', error: 'Pick the product this video is for.' }
  const t = body.target_seconds
  if (t !== undefined && t !== null && t !== 'same' && ![30, 60, 90].includes(Number(t))) return { field: 'target_seconds', error: 'Length must be 30, 60, 90 or "same".' }
  return null
}

/** Stop shape when a reference arrived with nothing we could read (no charge). */
export function referenceUnreadStop() {
  return { flow_step: 'stop' as const, reason: 'reference_unread' as const, missing: ['a video we can read'], questions: [], refunded: false }
}

/** The v1 direction pick, `direction{kind,gist}`, becomes the angle the writer already reads. */
export function angleFromDirection(direction: unknown): { kind: string; gist: string } | null {
  if (!direction || typeof direction !== 'object') return null
  const d = direction as { kind?: unknown; gist?: unknown }
  const kind = String(d.kind ?? '').trim()
  const gist = String(d.gist ?? '').trim()
  return kind || gist ? { kind, gist } : null
}
