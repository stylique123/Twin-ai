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

// ── DIRECTIONS FROM THE NICHE PLAYBOOK (structure and choice only) ──────────
//
// The playbook (table niche_playbooks, learning thread #1455) says how the best
// videos in her niche, for this goal, OPEN. It never supplies words: each card is
// still built only from her items. The playbook only decides which 3 of her
// possible openings are offered, and in what order.

export interface PlaybookRow { key: string; videos: number; playbook: { opening?: Array<{ id: string; share: number }>; hook?: { moves?: Array<{ id: string; share: number }> } } | null }

/** Lookup order: niche#goal, niche, bucket:<b>#goal, bucket:<b>. */
export function playbookKeys(nicheKey: string | null | undefined, goal: string | null | undefined, bucket?: string | null): string[] {
  const n = String(nicheKey ?? '').trim()
  const g = String(goal ?? '').trim()
  const b = String(bucket ?? '').trim()
  const out: string[] = []
  if (n && g) out.push(`${n}#${g}`)
  if (n) out.push(n)
  if (b && g) out.push(`bucket:${b}#${g}`)
  if (b) out.push(`bucket:${b}`)
  return out
}

export function pickPlaybook(rows: readonly PlaybookRow[] | null | undefined, keys: readonly string[]): PlaybookRow | null {
  for (const k of keys) {
    const r = (rows ?? []).find((x) => x && x.key === k && x.videos >= 10 && !!x.playbook)
    if (r) return r
  }
  return null
}

type Kind = 'feeling_story' | 'contrarian_claim' | 'result_first' | 'problem_question'
const KIND_OF_OPENING: Record<string, Kind> = {
  story_cold_open: 'feeling_story', confession: 'feeling_story', cold_open: 'feeling_story',
  bold_claim: 'contrarian_claim', contrarian_order: 'contrarian_claim', reveal_verdict: 'contrarian_claim',
  result_first: 'result_first', someone_result: 'result_first', stakes_number: 'result_first',
  question: 'problem_question', problem_first: 'problem_question', question_answered: 'problem_question', buyer_callout: 'problem_question',
  // Hook moves the corpus reads use that had no card (Hook thread, 11 Dec): each counts for the card it opens like.
  mid_step: 'feeling_story', insider_credential: 'result_first', counted_list: 'problem_question', shared_list: 'problem_question', list_promise: 'problem_question', direct_callout: 'problem_question',
}

/** Each direction's weight in this niche: the share of top videos that open that way. */
export function kindWeights(p: PlaybookRow | null): Record<Kind, number> {
  const w: Record<Kind, number> = { feeling_story: 0, contrarian_claim: 0, result_first: 0, problem_question: 0 }
  for (const s of [...(p?.playbook?.opening ?? []), ...(p?.playbook?.hook?.moves ?? [])]) {
    const k = KIND_OF_OPENING[s.id]
    if (k) w[k] += Number(s.share) || 0
  }
  return w
}

export interface V1Card { kind: string; label: string; gist: string; opening: string | null; uses: Array<{ id: string; text: string }>; needs: string[] }

/**
 * At most 3 distinct cards. Ready cards (built from her material) come before
 * cards that still need something; among those, the niche playbook's preferred
 * openings first. A yes/no request keeps "answer the question" first. With no
 * playbook the writer's own order stands.
 */
export function v1Directions(cards: readonly V1Card[], p: PlaybookRow | null, opts: { answerFirst?: boolean } = {}) {
  const w = kindWeights(p)
  const idx = new Map(cards.map((c, i) => [c, i] as const))
  const ranked = [...cards].sort((a, b) => {
    if (opts.answerFirst && a.kind !== b.kind) {
      if (a.kind === 'problem_question') return -1
      if (b.kind === 'problem_question') return 1
    }
    const ra = a.needs.length ? 1 : 0
    const rb = b.needs.length ? 1 : 0
    if (ra !== rb) return ra - rb
    const d = (w[b.kind as Kind] ?? 0) - (w[a.kind as Kind] ?? 0)
    return d !== 0 ? d : (idx.get(a) ?? 0) - (idx.get(b) ?? 0)
  })
  const seen = new Set<string>()
  const out = ranked.filter((c) => { if (seen.has(c.kind)) return false; seen.add(c.kind); return true }).slice(0, 3)
  return out.map((c) => ({
    kind: c.kind, label: c.label, gist: c.gist,
    hook: c.opening, opening: c.opening, shape: [...BEAT_ORDER] as string[],
    uses: c.uses, needs: c.needs,
    playbook: p ? { key: p.key, videos: p.videos } : null,
  }))
}

// ── CONTRACT SHAPES (spec create-flow-final.md, screens 10 Dec). Additive: the status codes stay as they are
// (the client already reads both), and every v1 field the spec names is present.

const ALL_INGREDIENTS: readonly Ingredient[] = ['hook', 'problem', 'proof', 'payoff']

/** Questions step: what her material already gives (have) and what the questions ask for (missing). */
export function haveMissing(questions: ReadonlyArray<{ key?: string; kind?: string }>): { have: Ingredient[]; missing: Ingredient[] } {
  const missing = [...new Set(questions.map((q) => ingredientOf(q)))]
  return { have: ALL_INGREDIENTS.filter((x) => !missing.includes(x)), missing }
}

/** A stop body (finalStopBody / thinStopBody) with the v1 stop fields: flow_step, reason, missing, questions, refunded. */
export function withV1Stop(body: Record<string, unknown>, refunded: boolean): Record<string, unknown> {
  const steps = Array.isArray(body.next_steps) ? (body.next_steps as Array<{ kind?: unknown; field?: unknown; suggestion?: unknown }>) : []
  const questions = steps.filter((s) => s?.kind === 'question' && String(s.field ?? '').trim()).slice(0, 3).map((s) => {
    const key = String(s.field)
    return { key, field: key, ingredient: ingredientOf({ key }), question: String(s.suggestion ?? ''), can_skip: true }
  })
  const missing = Array.isArray(body.missing) ? (body.missing as unknown[]).map(String) : []
  return { ...body, flow_step: 'stop', reason: String(body.stop_reason ?? 'no_material'), missing, questions, refunded }
}

// THE MODE EVERY SCRIPT WAS MADE IN (ticket T12). Saved on the script so a
// per-mode count (start x goal) can be read off generations without guessing.
// Only what the request said: a missing start stays null, never a default.
export interface CreateMode { start: V1Start | null; goal_picked: V1Goal | null; goal: string | null; target_seconds: number | 'same' | null }
export function createModeOf(body: { start?: unknown; target_seconds?: unknown }, picked: unknown, writerGoal: unknown): CreateMode | null {
  const s = String(body.start ?? '').trim()
  const start = (V1_STARTS as readonly string[]).includes(s) ? (s as V1Start) : null
  const goal_picked = isV1Goal(picked) ? picked : null
  const g = String(writerGoal ?? '').trim()
  const goal = g ? g.slice(0, 40) : null
  const t = body.target_seconds
  const target_seconds = t === 'same' ? 'same' : typeof t === 'number' && Number.isFinite(t) ? t : null
  if (!start && !goal_picked && !goal) return null
  return { start, goal_picked, goal, target_seconds }
}
