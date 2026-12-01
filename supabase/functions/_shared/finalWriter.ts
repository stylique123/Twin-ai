// GENERATED FROM packages/shared/src/script/finalWriter.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// THE FINAL WRITER (FINAL_WRITER, default OFF; exactly 'on' AND a test/panel
// account). One writer that replaces both the old writer and the facts-only
// writer once it passes the gates. Pure; no I/O.
//
// PART 1 (this file, plumbing): the switch, the request state the writer is
// told, the story selection (one lead story, at most one linked supporting
// story, everything else stays visible as context), and the one question step.
//
// Nothing here is a second copy: the story fit is `eventFit`/`chooseStory`,
// the piece question is `pieceQuestion`, the rules are `questionRulesOk`, the
// meaning check is `overlap`.
import { overlap } from './meaningOverlap.ts'
import {
  chooseStory, eventFit, pieceQuestion, questionRulesOk, relevantItems, needsFor, foSlug, knownPieces, storyAnchor, NEXT_STEP_PLACES,
  FIRST_PERSON_HISTORY, FACTS_ONLY_MAX_QUESTIONS, STORY_ORIGINS, FIRST_PERSON_PRONOUN, SELF_INTRO, ORPHAN_OPENER,
  feelingsOf, productScope, otherProductWords, ctaCheck, numbersOf, statesAFact, resolveSourceIds, scriptThin,
  type FoQuestion, type FoRequest, type WriterItem,
} from './factsOnly.ts'
import type { LedgerItem } from './inventionGate.ts'

/** The switch: exactly 'on', and only for test/panel accounts (trialOn). Default off. */
export function finalWriterOn(flag: unknown, trialOn: boolean): boolean {
  return trialOn === true && String(flag ?? '').trim() === 'on'
}

// ── 1. REQUEST STATE ───────────────────────────────────────────────────────
export type FlowState = 'first_build' | 'answered' | 'skipped' | 'regenerate'
export interface RequestState {
  goal?: string | null
  product?: string | null
  angle?: { kind?: string | null; gist?: string | null } | null
  /** Rows she switched on herself on the plan screen (0 = she left the choice to Twin). */
  selectedCount?: number
  targetSeconds?: number | null
  flow: FlowState
  /** Questions she answered in this request. */
  answered?: number
}
const one = (t: unknown, max = 160) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
/** The request, as the writer is told it: what she asked for and where the request is in the flow. */
export function renderRequestState(st: RequestState): string {
  const flow: Record<FlowState, string> = {
    first_build: 'first script for this request; she has not been asked anything for it',
    answered: `she just answered ${st.answered && st.answered > 1 ? `${st.answered} questions` : 'a question'} for this script: her answer is new material and belongs in it`,
    skipped: 'she chose "Skip and write now": write from what is on file and ask nothing',
    regenerate: 'she asked for this request again: a fresh take on the same material, not the same script',
  }
  const angle = st.angle && (one(st.angle.gist) || one(st.angle.kind)) ? `${one(st.angle.kind, 40)}${one(st.angle.gist) ? `${one(st.angle.kind, 40) ? ': ' : ''}${one(st.angle.gist)}` : ''}` : ''
  return [
    'THIS REQUEST (what she chose on the screen, and where it is in the flow):',
    `- Goal: ${one(st.goal, 60) || 'not chosen'}`,
    `- Product: ${one(st.product, 80) || 'none (not a product video)'}`,
    `- Angle she picked: ${angle || 'none picked'}`,
    `- Material she switched on herself: ${st.selectedCount ? `${st.selectedCount} item${st.selectedCount > 1 ? 's' : ''} (use these first)` : 'none (Twin chooses)'}`,
    `- Length: ${st.targetSeconds && st.targetSeconds > 0 ? `about ${Math.round(st.targetSeconds)} seconds` : 'not set'}`,
    `- Where it is: ${flow[st.flow]}`,
  ].join('\n')
}

// ── 2. STORY SELECTION: ONE LEAD, AT MOST ONE LINKED SUPPORT ───────────────
// The old writer kept one story and dropped the rest; the facts-only writer
// rested every other fitting story. Here selection decides emphasis: the lead
// story carries the script, one supporting story may join it when it is
// linked by product or by event, and her other stories stay visible to the
// writer as context that is not told in this script.

/** A third-person or first-person event in the past: someone did something. */
const OTHER_PERSON_EVENT = /\b(?:customer|buyer|client|friend|partner|sister|brother|mum|mom|dad|neighbou?r|she|he|they|someone)\s+(?:\w+\s+){0,2}(?:[a-z]{3,}ed|said|told|sent|wrote|came|bought|found|gave|took|left|got|went|saw)\b/i
const NOT_STORY_FIELD = /^(?:opinion|belief|stance|take|framework|steps?|routine|tagline|product_slot|audience|niche|profile|about|bio)$/i
/** A row filed as a general fact that is really a story: a past event with a person in it, long enough to be told. */
export function storyLikeText(text: string, field?: string | null): boolean {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (NOT_STORY_FIELD.test(String(field ?? ''))) return false
  if (t.split(' ').length < 10) return false
  return FIRST_PERSON_HISTORY.test(t) || OTHER_PERSON_EVENT.test(t)
}
export interface StoryRow { id?: unknown; kind?: unknown; text?: unknown; product_id?: unknown }
/** Her story rows: filed as a story, or filed as a fact but story-like. */
export function storyRowsOf<R extends StoryRow>(rows: readonly R[], storyKinds: ReadonlySet<string>): R[] {
  return rows.filter((r) => String(r?.id ?? '') && (storyKinds.has(String(r?.kind ?? '')) || (!/^(?:opinion|belief|framework|covered)$/i.test(String(r?.kind ?? '')) && storyLikeText(String(r?.text ?? '')))))
}

const nameWords = (name: string) => String(name ?? '').toLowerCase().match(/[a-z]{4,}/g) ?? []
/** Linked by product: the row is attached to the product, or names it. */
const productLinked = (r: StoryRow, product?: { id: string; name: string } | null): boolean => {
  if (!product) return false
  if (r.product_id && String(r.product_id) === product.id) return true
  const low = String(r?.text ?? '').toLowerCase()
  const ws = nameWords(product.name)
  return ws.length > 0 && ws.every((w) => low.includes(w))
}
export interface StorySelection { lead: string | null; support: string | null; link: 'product' | 'event' | null; others: string[] }
/**
 * The stories of one script. Lead: `chooseStory` (best event fit, and among
 * stories that fit about as well, one she has not used recently: rotation
 * happens here, at the choice). With no story fitting the request by events,
 * a product video leads with the least-told story linked to its product.
 * Support: at most one other story, linked to the lead by product (both
 * belong to the request's product) or by event (it shares an event with the
 * lead and fits the request); a story used in `restAfter` of her recent
 * scripts never supports. Every other story is listed in `others`.
 */
export function selectStories(rows: readonly StoryRow[], note: string, opts: { recent?: ReadonlyMap<string, number>; /** Stories that LED one of her recent scripts (story id → times). */ recentLeads?: ReadonlyMap<string, number>; product?: { id: string; name: string } | null; restAfter?: number } = {}): StorySelection {
  const recent = opts.recent ?? new Map<string, number>()
  const restAfter = opts.restAfter ?? 2
  const ids = rows.map((r) => String(r?.id ?? '')).filter(Boolean)
  // Rotation is about what a script was BUILT ON. A story told as the
  // supporting story last time has not led yet, so "used recently" alone
  // cannot separate two stories that were told together (final-proof-2: the
  // repeat of request 6 shipped the same script). A story that led recently
  // gives way to one that fits about as well and has not; with no record of
  // leads, recent use decides as before.
  const leads = opts.recentLeads
  const ledBefore = leads && [...leads.values()].some((n) => n > 0)
  const ledMap = new Map(rows.map((r) => String(r?.id ?? '')).filter((id) => id && (leads?.get(id) ?? 0) > 0).map((id) => [id, (leads!.get(id) ?? 0) * 100 + (recent.get(id) ?? 0)] as [string, number]))
  let lead = chooseStory(rows, note, ledBefore ? ledMap : recent)?.id ?? null
  if (!lead && opts.product) {
    const led = (id: unknown) => leads?.get(String(id)) ?? 0
    const linked = rows.filter((r) => String(r?.id ?? '') && productLinked(r, opts.product))
      .sort((a, b) => led(a.id) - led(b.id) || (recent.get(String(a.id)) ?? 0) - (recent.get(String(b.id)) ?? 0) || String(a.id).localeCompare(String(b.id)))
    lead = linked[0] ? String(linked[0].id) : null
  }
  if (!lead) return { lead: null, support: null, link: null, others: ids }
  const leadRow = rows.find((r) => String(r?.id ?? '') === lead)!
  const leadText = String(leadRow.text ?? '')
  const cands = rows.filter((r) => String(r?.id ?? '') && String(r.id) !== lead && (recent.get(String(r.id)) ?? 0) < restAfter)
    .map((r) => {
      const text = String(r.text ?? '')
      // The same story told twice (a rambling duplicate) is not a second story.
      if (overlap(text, leadText) >= 0.6) return null
      const byProduct = productLinked(r, opts.product) && productLinked(leadRow, opts.product)
      const byEvent = eventFit(text, note) > 0 && eventFit(text, leadText) >= 2
      if (!byProduct && !byEvent) return null
      return { id: String(r.id), link: (byEvent ? 'event' : 'product') as 'event' | 'product', score: eventFit(text, note) * 2 + eventFit(text, leadText), used: recent.get(String(r.id)) ?? 0 }
    }).filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.used - b.used || b.score - a.score || a.id.localeCompare(b.id))
  const support = cands[0] ?? null
  return { lead, support: support?.id ?? null, link: support?.link ?? null, others: ids.filter((id) => id !== lead && id !== support?.id) }
}

/**
 * What the writer is handed, by emphasis. Her other stories move to the
 * background layer (visible, never told in this script); another product's
 * facts are left out of a script about one product. Nothing else is removed.
 */
export function emphasise(items: readonly WriterItem[], sel: StorySelection, opts: { targetProductId?: string | null } = {}): WriterItem[] {
  const others = new Set(sel.others)
  // Refs S1… are used by nothing else, so a context story can never be cited as a source.
  let b = 0
  const out: WriterItem[] = []
  for (const it of items) {
    if (opts.targetProductId && it.productId && it.productId !== opts.targetProductId && (it.origin === 'product_fact' || it.origin === 'offer' || it.origin === 'urgency')) continue
    if (others.has(it.id) && it.layer === 'fact') { out.push({ ...it, ref: `S${++b}`, layer: 'background', text: `Another story of hers (context only, not told in this script): ${it.text}` }); continue }
    out.push(it)
  }
  return out
}

/** Rotation is decided at the story choice, so the "already said, do not use" list never forbids the stories chosen for this script. */
export function saidWithoutChosen(said: readonly string[], chosenTexts: readonly string[]): string[] {
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
  const chosen = chosenTexts.map(norm).filter(Boolean)
  return said.filter((l) => !chosen.some((c) => c.includes(norm(l)) || overlap(l, c) >= 0.5))
}

// ── 3. THE ONE QUESTION STEP ───────────────────────────────────────────────
// Rules (owner): 1 question that deepens the story when a story fits; up to 3
// when there is little; never after "Skip and write now" or an answer in the
// same request; never for a story already on file; never repeated; never
// generic; never about profile, niche or audience. A creator with no story on
// file gets one specific, skippable story question; skipped, the script is
// written from her product facts.
export type FinalPlan =
  | { action: 'ask'; tier: 'deepen' | 'gaps' | 'first_story'; story: string | null; questions: FoQuestion[] }
  | { action: 'write'; story: string | null; from: 'material' | 'product_facts' }
  | { action: 'stop'; /** Stopped before asking: even a good answer would leave too little. */ reason?: 'too_thin_to_ask' }
/** The generic wording the final writer never asks. */
export const GENERIC_QUESTION = /^what is the moment behind\b/i
const quote = (t: string) => `"${t.replace(/\s+/g, ' ').trim().slice(0, 80)}"`
/** The one story question for a creator with no story on file: about this request, its product and its angle. */
export function firstStoryQuestion(req: FoRequest): FoQuestion | null {
  const note = String(req.note ?? '').trim()
  const subject = note ? quote(note) : req.product?.name ? req.product.name : ''
  if (!subject) return null
  const angle = one(req.angle, 80)
  return {
    key: `mn:fo:story:${foSlug(note || req.product?.name || '')}`, kind: 'story',
    question: `For ${subject}${req.product?.name && note ? ` (${req.product.name})` : ''}: tell one time this really happened in your own work${angle ? `, the one that shows ${quote(angle)}` : ''}. When was it, what went on, and what did you do?`,
  }
}
export interface FinalPlanOpts {
  ledger?: readonly LedgerItem[]
  closedKeys?: readonly string[]; savedAnswers?: readonly string[]; askedKeys?: readonly string[]; askedTexts?: readonly string[]
  /** "Skip and write now". */
  skip?: boolean
  /** She answered a question in this request. */
  answeredHere?: boolean
  /** The lead story chosen for this request (selectStories), with its text. */
  lead?: { id: string; text: string } | null
  /** Her stories on file (story rows, story-like facts and story answers). */
  storyTexts?: readonly string[]
  savedForLead?: readonly string[]
}
export function planFinal(req: FoRequest, items: readonly WriterItem[], opts: FinalPlanOpts = {}): FinalPlan {
  const ctx = { closedKeys: opts.closedKeys, savedAnswers: opts.savedAnswers, askedKeys: opts.askedKeys, askedTexts: opts.askedTexts }
  const rel = relevantItems(req, items, opts.ledger ?? []).filter((it) => it.id !== 'note' && !it.profile)
  /** Her own fitting material, product facts aside. */
  const relOwn = rel.filter((it) => it.origin !== 'product_fact' && it.origin !== 'offer' && it.origin !== 'urgency')
  const lead = opts.lead ?? null
  const storyAnswers = items.filter((it) => it.layer === 'fact' && !it.profile && it.origin === 'her_answer' && /mn:fo:story:/.test(it.id))
  const storyTexts = [...(opts.storyTexts ?? []), ...storyAnswers.map((it) => it.text)]
  const hasStory = !!lead || storyTexts.length > 0 || items.some((it) => it.layer === 'fact' && it.id !== 'note' && !it.profile && it.origin === 'her_story')
  const productFacts = items.filter((it) => it.layer === 'fact' && (it.origin === 'product_fact' || it.origin === 'offer') && (!req.product?.id || !it.productId || it.productId === req.product.id))
  // After a skip or an answer the request is written, never asked again.
  if (opts.skip || opts.answeredHere) {
    if (hasStory || relOwn.length) return { action: 'write', story: lead?.id ?? null, from: 'material' }
    return productFacts.length ? { action: 'write', story: null, from: 'product_facts' } : { action: 'stop' }
  }
  // No story on file: one specific story question, skippable.
  if (!hasStory) {
    const q = firstStoryQuestion(req)
    if (q && allowed(q, req, ctx, storyTexts)) return { action: 'ask', tier: 'first_story', story: null, questions: [q] }
    if (relOwn.length) return { action: 'write', story: null, from: 'material' }
    return productFacts.length ? { action: 'write', story: null, from: 'product_facts' } : { action: 'stop' }
  }
  // A story fits: one question that deepens it, or none.
  if (lead) {
    const q = pieceQuestion(lead, { ...ctx, savedForStory: opts.savedForLead ?? [], askPartOnly: true })
    return q && allowed(q, req, ctx, []) ? { action: 'ask', tier: 'deepen', story: lead.id, questions: [q] } : { action: 'write', story: lead.id, from: 'material' }
  }
  // Stories on file, none fits this request.
  if (rel.length >= 3) return { action: 'write', story: null, from: 'material' }
  // Little material: up to 3 questions about what is missing.
  const order = ['product_fact', 'story', 'proof', 'number', 'steps', 'opinion']
  const qs = needsFor(req).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).filter((q) => allowed(q, req, ctx, storyTexts) && !coveredBy(q, rel, items.filter((it) => !!it.opinion && overlap(it.text, `${req.note ?? ''} ${req.angle ?? ''}`) > 0))).slice(0, FACTS_ONLY_MAX_QUESTIONS)
  if (qs.length) return { action: 'ask', tier: 'gaps', story: null, questions: qs }
  if (rel.length) return { action: 'write', story: null, from: 'material' }
  return productFacts.length ? { action: 'write', story: null, from: 'product_facts' } : { action: 'stop' }
}
/** A question may be shown: the hard rules, not generic, and never a story question for a story already on file. */
function allowed(q: FoQuestion, req: FoRequest, ctx: Parameters<typeof questionRulesOk>[2], storyTexts: readonly string[]): boolean {
  if (GENERIC_QUESTION.test(q.question)) return false
  // A question that deepens a story quotes that story's opening words, so it
  // always "shares meaning" with the story itself. On real accounts her
  // stories can be stored like saved answers (source 'asked'); the meaning
  // check against saved answers would then reject every such question. What
  // is already known about a story is decided by `pieceQuestion` (its text
  // and the answers saved for it); here only keys and wordings are checked.
  // The same holds for the never-repeat check on wordings: two questions about one
  // story share its quoted opening, so the wording check would block every second
  // question about a story (final-proof-3, request 18). `pieceQuestion` already
  // compared the asking part for this story; the key check stays.
  const piece = /^mn:fo:piece:/.test(q.key)
  if (!questionRulesOk(q, req, piece ? { ...ctx, savedAnswers: [], askedTexts: [] } : ctx)) return false
  if (q.kind === 'story' && !/^mn:fo:piece:/.test(q.key)) {
    const ask = `${req.note ?? ''} ${req.angle ?? ''}`
    if (storyTexts.some((t) => eventFit(t, ask) > 0 || overlap(t, ask) >= 0.34)) return false
  }
  return true
}
function coveredBy(q: FoQuestion, rel: readonly WriterItem[], opinions: readonly WriterItem[]): boolean {
  switch (q.kind) {
    case 'story': return rel.some((it) => STORY_ORIGINS.has(it.origin))
    case 'number': return rel.some((it) => /\d/.test(it.text))
    case 'proof': return rel.some((it) => STORY_ORIGINS.has(it.origin) || it.origin === 'her_fact')
    case 'product_fact': return rel.some((it) => it.origin === 'product_fact' || it.origin === 'offer')
    case 'steps': return rel.some((it) => /\b(?:first|then|step|next|after)\b/i.test(it.text))
    case 'opinion': return opinions.length > 0 || rel.some((it) => /\bi (?:think|believe)\b/i.test(it.text))
  }
}
export interface GapRow { id?: unknown; kind?: unknown; text?: unknown; basis?: unknown; product_entity_id?: unknown; sensitive?: unknown; creator_excluded_at?: unknown }
export interface GapStepInput {
  req: FoRequest
  /** Her knowledge rows as the edge reads them (stories, facts, opinions, saved answers). */
  knowledgeRows: readonly GapRow[]
  /** Her rows saved with source 'asked' (id, text, source_ref): saved answers, and on some accounts her stories too. */
  savedRows: ReadonlyArray<{ id?: unknown; text?: unknown; source_ref?: unknown }>
  /** question_asks rows for her. */
  history: ReadonlyArray<{ slot_id?: unknown; outcome?: unknown; wording?: unknown }>
  closedKeys: readonly string[]
  items: readonly WriterItem[]
  ledger?: readonly LedgerItem[]
  storyKinds: ReadonlySet<string>
  recent?: ReadonlyMap<string, number>
  recentLeads?: ReadonlyMap<string, number>
  /** The word budget of the requested length (for the estimate of what her material holds). */
  budget?: { words: number; min: number; max: number }
  restAfter?: number
  excludedIds?: ReadonlySet<string>
  skip?: boolean
  answeredHere?: boolean
  regenerate?: boolean
}
export interface GapStepResult { sel: StorySelection; plan: FinalPlan; flow: FlowState; /** Saved answer or story-like fact → the story it belongs to. */ storyOf: Map<string, string>; /** Words her material holds for this request, before any answer. */ planWords: number; lead: { id: string; text: string } | null }
/**
 * The whole question step of the final writer, from the rows the edge reads.
 * The edge calls only this, so the test of this function is the test of the
 * edge path (compare-final-proof-1: five story-fit requests got no question
 * because of how the edge passed her saved rows; the shared tests never saw it).
 */
export function finalGapStep(i: GapStepInput): GapStepResult {
  const excluded = i.excludedIds ?? new Set<string>()
  const rows = storyRowsOf(i.knowledgeRows.filter((k) => k.basis !== 'inferred' && k.kind !== 'covered' && k.sensitive !== true && !k.creator_excluded_at && !excluded.has(String(k.id ?? ''))), i.storyKinds)
    .map((k) => ({ id: k.id, kind: k.kind, text: k.text, product_id: k.product_entity_id }))
  const sel = selectStories(rows, i.req.note, { recent: i.recent, recentLeads: i.recentLeads, product: i.req.product, restAfter: i.restAfter })
  const storyOf = new Map<string, string>()
  const savedByStory = new Map<string, string[]>()
  for (const r of i.savedRows) {
    const m = /^asked:mn:fo:piece:([^:]+):/.exec(String(r.source_ref ?? ''))
    if (!m) continue
    savedByStory.set(m[1]!, [...(savedByStory.get(m[1]!) ?? []), String(r.text ?? '')])
    if (r.id) storyOf.set(String(r.id), m[1]!)
  }
  // A story filed as a general fact is a story of its own.
  for (const r of rows) if (!i.storyKinds.has(String(r.kind ?? ''))) storyOf.set(String(r.id), String(r.id))
  const leadRow = rows.find((r) => String(r.id) === sel.lead)
  // Saved ANSWERS only: a row saved under a question key. Her stories are not answers to anything.
  const savedAnswers = i.savedRows.filter((r) => String(r.source_ref ?? '').startsWith('asked:')).map((r) => String(r.text ?? ''))
  const plan = planFinal(i.req, i.items, {
    ledger: i.ledger, closedKeys: i.closedKeys, savedAnswers,
    askedKeys: i.history.map((r) => String(r.slot_id ?? '')).filter(Boolean),
    askedTexts: i.history.map((r) => String(r.wording ?? '')).filter((t) => t.length > 3),
    skip: i.skip, answeredHere: i.answeredHere,
    lead: leadRow ? { id: String(leadRow.id), text: String(leadRow.text ?? '') } : null,
    storyTexts: rows.map((r) => String(r.text ?? '')), savedForLead: sel.lead ? savedByStory.get(sel.lead) ?? [] : [],
  })
  const flow: FlowState = i.skip ? 'skipped' : i.answeredHere ? 'answered' : i.regenerate ? 'regenerate' : 'first_build'
  const lead = leadRow ? { id: String(leadRow.id), text: String(leadRow.text ?? '') } : null
  // What her material holds for this request today. A question that deepens a
  // story adds a sentence; when everything that fits is still far under the
  // bar, no answer to it can produce a script, so she is not asked: the stop
  // names what to add instead (final-proof-2, Quiet Loom repeat).
  const planWords = buildBeatPlan(i.items, { sel, storyOf, note: i.req.note, product: i.req.product ?? null, budget: i.budget ?? { words: 140, min: 119, max: 154 } }).words
  if (plan.action === 'ask' && plan.tier === 'deepen' && planWords < ASK_NEEDS_WORDS) return { sel, plan: { action: 'stop', reason: 'too_thin_to_ask' }, flow, storyOf, planWords, lead }
  return { sel, plan, flow, storyOf, planWords, lead }
}
/** Fewer planned words than this plus a typical answer cannot reach the 40-word bar: asking would only cost her an answer. */
export const ASK_NEEDS_WORDS = 26
/**
 * What to add, exactly, when there is too little to write: the pieces her
 * story does not hold yet (named for that story), then the kinds of material
 * the request has none of. Never a generic "add more".
 */
export function finalNextSteps(req: FoRequest, lead: { text: string } | null, items: readonly WriterItem[], planWords = 0): Array<{ kind: 'story' | 'product_fact' | 'opinion' | 'steps'; suggestion: string; where: { path: string; label: string } }> {
  const create = { ...NEXT_STEP_PLACES.create }
  const out: Array<{ kind: 'story' | 'product_fact' | 'opinion' | 'steps'; suggestion: string; where: { path: string; label: string } }> = []
  const topic = `"${String(req.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || req.product?.name || 'this video'}"`
  if (lead) {
    const known = knownPieces(lead.text)
    const ask: Record<string, string> = { result: 'what changed because of it', lesson: 'what you learned from it', who: 'who else was part of it', number: 'one exact number in it (how many, how long or how much)', feeling: 'how you felt in that moment', when: 'when it happened' }
    const missing = (['result', 'lesson', 'who', 'number', 'feeling', 'when'] as const).filter((p) => !known.has(p)).slice(0, 3)
    const anchor = storyAnchor(lead.text)
    const short = lead.text.trim().split(/\s+/).length
    out.push({ kind: 'story', suggestion: `Your story "${anchor}…" is ${short} words${planWords ? `, and everything that fits ${topic} comes to about ${planWords}` : ''}. Tell more of it${missing.length ? `: ${missing.map((p) => ask[p]).join(', ')}` : ': what happened before and after'}.`, where: create })
  } else {
    out.push({ kind: 'story', suggestion: `Tell Twin one real story for ${topic} in a few sentences: what happened, in what order, and how it ended.`, where: create })
  }
  const fits = (it: WriterItem) => overlap(it.text, String(req.note ?? '')) > 0
  if (!items.some((it) => it.opinion && fits(it))) out.push({ kind: 'opinion', suggestion: `Say what you think about ${topic} and why, in your own words.`, where: create })
  if (!items.some((it) => it.layer === 'fact' && it.origin === 'her_fact' && !it.profile && fits(it))) out.push({ kind: 'steps', suggestion: `Add how you actually do it for ${topic}: your steps, your routine or your rule.`, where: create })
  if (req.product?.id && !items.some((it) => it.origin === 'product_fact' && it.productId === req.product!.id)) out.push({ kind: 'product_fact', suggestion: `Add one fact about ${req.product.name} to its page: what it is, what it does, or what it costs.`, where: { ...NEXT_STEP_PLACES.products } })
  return out.slice(0, 4)
}
// ── THE TIME BUDGET OF ONE REQUEST ─────────────────────────────────────────
// The gateway cuts a request off at about 150 seconds. The writing call takes
// 60 to 100 of them. The model calls that used to follow it (rewrites of
// single lines, reads of the finished script) each cost 20 to 60 more, and on
// the final path the single check replaces what they wrote with her own
// sentences anyway. So on the final path those calls are not made, and any
// other optional model call is made only while at least 60 seconds are left.
export const REQUEST_LIMIT_MS = 150_000
export const BUDGET_RESERVE_MS = 60_000
/** Model calls the final path never makes: rewrites of single lines and reads of the finished script. */
export const FINAL_SKIPPED_CALLS: ReadonlySet<string> = new Set([
  'entitlement_repair', 'number_leak', 'reference_overlap', 'product_too_early', 'personal_use', 'voice', 'voice_card', 'voice_rhythm', 'role_claim',
  'advisory_read', 'repetition_read', 'self_review',
])
/**
 * The thin bar of the final writer (owner, 1 Dec): 40 or more spoken words and at
 * least 3 spoken SENTENCES ship. Her own sentences are often joined into one
 * line, so lines are not counted (final-proof-5, request 4: 63 words in 2 lines).
 */
export const finalScriptThin = (beats: ReadonlyArray<{ line?: unknown; section?: unknown }>) => scriptThin(beats, { sentences: true })
export type ModelCallVerdict = { allowed: true } | { allowed: false; reason: 'final_path' | 'time_budget' }
/** Whether an optional model call may run on the final path, `elapsedMs` into the request. */
export function finalModelCall(step: string, elapsedMs: number): ModelCallVerdict {
  if (FINAL_SKIPPED_CALLS.has(step)) return { allowed: false, reason: 'final_path' }
  if (REQUEST_LIMIT_MS - elapsedMs < BUDGET_RESERVE_MS) return { allowed: false, reason: 'time_budget' }
  return { allowed: true }
}
/** The thin stop of the final writer never asks: the question step already ran. Kept as a function so the edge and the tests share the rule. */
export function finalThinStopAsks(): false { return false }

// ═══ PART 2: THE BEAT PLAN, THE LENGTH SYSTEM, THE SINGLE CHECK ════════════
// The content of a script is decided first, in code, from her own words: the
// lead story, her answers for it, the supporting story, the facts that fit
// and the offer. The model voices that plan in her spoken voice; it does not
// choose what is said. One check then reads every written line against the
// planned beat it voices. A line that adds to its beat is replaced by her own
// words for that beat (never just cut), so a strict check no longer makes a
// script thin, and a planned beat the script lost is put back.

// ── 4. HER TEXT, CLEANED (her voice kept) ──────────────────────────────────
const PREP_TAIL = /\b(in|at|for|about|after|around|over|within|on)\s+(?:like\s+)?[^,]*$/i
/** Transcript filler out, self-corrections resolved; her words and rhythm stay. */
export function cleanHerText(text: string): string {
  let t = String(text ?? '').replace(/\s+/g, ' ').trim()
  // "in like the first hour, no wait, first forty minutes" → "in the first forty minutes"
  for (let guard = 0; guard < 4 && /,\s*(?:no wait|no,? sorry|i mean|actually no)\s*,?\s*/i.test(t); guard++) {
    t = t.replace(/([^,.!?]*),\s*(?:no wait|no,? sorry|i mean|actually no)\s*,?\s*([^,.!?]+)/i, (_m, before: string, fix: string) => {
      const m = PREP_TAIL.exec(before)
      if (!m) return `${before}, ${fix}`
      const head = before.slice(0, m.index)
      const article = /^(?:the|a|an)\b/i.test(fix.trim()) ? '' : /\bthe\b/i.test(m[0]) ? 'the ' : ''
      return `${head}${m[1]} ${article}${fix.trim()}`
    })
  }
  t = t
    // ", like," inside a clause ("kept, like, answering", "was, like, a typo") joins it; between phrases it leaves one comma.
    .replace(/\b(kept|keep|keeps|was|were|is|are|been|just|really|and|so|of|to|a|the|it's|its|had|have|got)\s*,\s*like\s*,\s*/gi, '$1 ')
    .replace(/,\s*(?:um+|uh+|erm+|like|you know|sort of)\s*,/gi, ',')
    .replace(/\b(?:um+|uh+|erm+)\b[,.]?\s*/gi, '')
    .replace(/\b(in|just|was|is|were|at|about)\s+like\s+(?=(?:the|a|an|\d|[a-z]+ing)\b)/gi, '$1 ')
    .replace(/\bjust,\s*(?=[a-z]+ing\b)/gi, 'just ')
    .replace(/\bso yeah\b[,.]?\s*/gi, '')
    .replace(/,?\s*\blike\s*([.!?])?$/i, '$1')
    .replace(/^(?:look|listen|okay|ok|so|right|well|anyway)[.,!]\s+(?=\S)/i, '')
    .replace(/\s{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/,\s*,/g, ',').replace(/,([.!?])/g, '$1').replace(/^[\s,]+/, '').trim()
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : ''
}
const hasVerb = /\b(?:is|are|was|were|has|have|had|comes?|rinses?|takes?|makes?|gets?|costs?|ships?|sorts?|keeps?|holds?|lasts?|fits?|works?|does|do|can|will)\b/i
/** A product fact as a line that can be said: a bare value ("$28 for a 50 ml jar") gets its product and a verb. */
export function sayableProductFact(value: string, productName: string, field?: string | null): string {
  const v = String(value ?? '').replace(/\s+/g, ' ').trim().replace(/[.]+$/, '')
  if (!v) return ''
  const name = String(productName ?? '').trim()
  const end = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`)
  if (!name) return end(v.charAt(0).toUpperCase() + v.slice(1))
  if (v.toLowerCase().includes(name.toLowerCase())) return end(v)
  // Lower-case a sentence-case opening ("A shared inbox…", "Hand-woven…"); a proper noun or an acronym keeps its capital.
  const low = /^(?:[A-Z][a-z]+|A|An|The)(?=[\s-])/.test(v) && !/^[A-Z][a-z]* [A-Z]/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v
  const f = String(field ?? '').toLowerCase()
  if (/^[$€£]\s?\d/.test(v)) return end(`${name} is ${v}`)
  if (/^(?:launch |intro(?:ductory)? |special |sale )?price\b/i.test(v)) return end(`${name} has a ${low}`)
  if (f === 'size') return end(/^(?:about|around|roughly|approximately)\b/i.test(v) || /\b(?:long|wide|tall|high|deep)\b/i.test(v) ? `${name} is ${low}` : `${name} comes in a ${low.replace(/^(?:a|an)\s+/i, '')}`)
  if (/^(?:a|an|the)\s/i.test(v) || /^[a-z-]+(?:ed|en)\b/i.test(v) || !hasVerb.test(v)) return end(`${name} is ${low}`)
  return end(`${name}: ${low}`)
}

// ── 5. THE BEAT PLAN ───────────────────────────────────────────────────────
export type PlanRole = 'lead' | 'answer' | 'support' | 'fact' | 'opinion' | 'product' | 'cta'
export interface PlanBeat { n: number; role: PlanRole; source: string; ref: string; origin: string; text: string; /** The story this beat belongs to (lead or support), if any. */ story?: string | null; /** Always in the script (lead story and her answers); the rest fill the length. */ must: boolean }
export interface BeatPlan { beats: PlanBeat[]; words: number; budget: { words: number; min: number; max: number }; lead: string | null; support: string | null }
const SENT = /(?<=[.!?])\s+/
const wc = (t: string) => String(t ?? '').replace(/\bhttps?:\/\/\S+/g, ' ').split(/\s+/).filter(Boolean).length
/** Her sentences as beats: a fragment under four words joins the sentence before it. */
function sentencesOf(text: string): string[] {
  const out: string[] = []
  for (const s of cleanHerText(text).split(SENT).map((x) => x.trim()).filter(Boolean)) {
    if (out.length && (wc(s) < 4 || wc(out[out.length - 1]!) < 4)) out[out.length - 1] = `${out[out.length - 1]} ${s}`
    else out.push(s)
  }
  return out
}
export interface BeatPlanOpts {
  sel: StorySelection
  /** Answers given in this request (ledger ids). */
  answerIds?: readonly string[]
  /** Saved answer → the story it was asked about. */
  storyOf?: ReadonlyMap<string, string>
  note?: string
  product?: { id: string; name: string } | null
  budget: { words: number; min: number; max: number }
  /** Written from product facts only (no story on file, question skipped). */
  productFactsOnly?: boolean
}
const TIC = /^(?:in my experience|honestly|mind you|to be fair),\s*/i
/**
 * The content of the script, in order, from her own words. Lead story →
 * her answers for it → supporting story (and its answers) → her facts that
 * fit the request → one fitting opinion → the product's facts → the offer.
 * The lead story and her answers are always in; the rest is added until the
 * word budget is met. Nothing here is written by a model.
 */
export function buildBeatPlan(items: readonly WriterItem[], opts: BeatPlanOpts): BeatPlan {
  const usable = (it: WriterItem) => it.layer === 'fact' && !it.profile && it.id !== 'note' && !!it.text.trim()
  const note = opts.note ?? ''
  const storyOf = (id: string): string | null => {
    const m = opts.storyOf?.get(id)
    if (m) return m
    const p = /(?:^|:)mn:fo:piece:([^:]+):/.exec(id)
    return p ? p[1]! : null
  }
  const beats: PlanBeat[] = []
  const add = (role: PlanRole, it: WriterItem, text: string, must: boolean, story: string | null = null) => {
    const t = text.trim()
    if (!t || (role !== 'cta' && beats.some((b) => overlap(b.text, t) >= 0.8 && Math.abs(wc(b.text) - wc(t)) <= 4))) return
    beats.push({ n: beats.length + 1, role, source: it.id, ref: it.ref, origin: it.origin, text: /[.!?]$/.test(t) ? t : `${t}.`, story, must })
  }
  const total = () => beats.reduce((n, b) => n + wc(b.text), 0)
  const answersHere = new Set(opts.answerIds ?? [])
  // A story she just told in answer to the story question leads when no story on file does.
  const storyAnswer = items.find((it) => usable(it) && it.origin === 'her_answer' && /mn:fo:story:/.test(it.id) && (answersHere.has(it.id) || !opts.sel.lead)) ?? (!opts.sel.lead ? items.find((it) => usable(it) && it.origin === 'her_answer' && /(?:^|:)story(?:$|:)/i.test(it.id)) : undefined)
  const lead = opts.productFactsOnly ? null : items.find((it) => usable(it) && it.id === opts.sel.lead) ?? storyAnswer ?? null
  const sup = opts.productFactsOnly ? null : items.find((it) => usable(it) && it.id === opts.sel.support) ?? null
  // An answer belongs to the story it was asked about, whatever kind its saved row has.
  const answersFor = (storyId: string) => items.filter((it) => usable(it) && it.id !== storyId && it.id !== lead?.id && (storyOf(it.id) === storyId || (it.origin === 'her_answer' && answersHere.has(it.id) && !storyOf(it.id) && storyId === lead?.id)))
  if (lead) {
    for (const s of sentencesOf(lead.text)) add('lead', lead, s, true, lead.id)
    for (const a of answersFor(lead.id)) add('answer', a, cleanHerText(a.text), true, lead.id)
  }
  // An answer she gave for this request is always in the script, story or not.
  if (!opts.productFactsOnly) for (const a of items.filter((it) => usable(it) && answersHere.has(it.id) && it.id !== lead?.id && !storyOf(it.id) && it.origin === 'her_answer')) add('answer', a, cleanHerText(a.text), true, lead?.id ?? null)
  if (sup) {
    for (const s of sentencesOf(sup.text)) add('support', sup, s, false, sup.id)
    for (const a of answersFor(sup.id)) add('answer', a, cleanHerText(a.text), false, sup.id)
  }
  const chosen = new Set([lead?.id, sup?.id].filter(Boolean) as string[])
  // A story, or anything bound to a story (an answer saved for one): never a free-standing fact in another story's script.
  const isStory = (it: WriterItem) => it.origin === 'her_story' || !!storyOf(it.id) || (it.origin === 'her_answer' && /mn:fo:(?:story|piece):|(?:^|:)story(?:$|:)/i.test(it.id))
  const fitText = `${note} ${lead?.text ?? ''}`
  const targetId = opts.product?.id ?? null
  if (!opts.productFactsOnly) {
    // Her general facts and frameworks that fit the request (never another story).
    const facts = items.filter((it) => usable(it) && !it.opinion && !chosen.has(it.id) && !isStory(it) && (it.origin === 'her_fact' || it.origin === 'her_answer') && !it.productId && !/^(?:product_slot|tagline)$/i.test(String(it.field ?? '')) && overlap(it.text, fitText) > 0)
      .sort((a, b) => overlap(b.text, note) - overlap(a.text, note) || a.id.localeCompare(b.id))
    for (const f of facts) { if (total() >= opts.budget.words) break; if (total() + wc(f.text) > opts.budget.max) continue; add('fact', f, cleanHerText(f.text), false) }
    // Her stated opinions that fit the request: at most two.
    for (const op of items.filter((it) => it.opinion && !it.profile && overlap(it.text, note) > 0).sort((a, b) => overlap(b.text, note) - overlap(a.text, note)).slice(0, 2)) {
      if (total() < opts.budget.words && total() + wc(op.text) <= opts.budget.max) add('opinion', op, cleanHerText(op.text), false)
    }
  }
  // The request's product: its facts as lines that can be said, the ones that fit first.
  if (targetId) {
    const pf = items.filter((it) => usable(it) && it.origin === 'product_fact' && it.productId === targetId)
      .sort((a, b) => overlap(b.text, note) - overlap(a.text, note))
    let n = 0
    for (const f of pf) {
      const line = sayableProductFact(f.text, opts.product!.name, f.field)
      if (n >= 2 && total() >= opts.budget.words) break
      if (total() + wc(line) > opts.budget.max) continue
      add('product', f, line, n < 2 && !!opts.productFactsOnly); n++
    }
  }
  // Still short: her facts and stated opinions that fit what the plan already
  // says (not only the request's own words). Never another story.
  if (!opts.productFactsOnly && beats.length && total() < opts.budget.min) {
    const soFar = () => beats.map((b) => b.text).join(' ')
    const more = items.filter((it) => !it.profile && it.id !== 'note' && !chosen.has(it.id) && !isStory(it) && !it.productId && ((it.layer === 'fact' && (it.origin === 'her_fact' || it.origin === 'her_answer') && !/^(?:product_slot|tagline)$/i.test(String(it.field ?? ''))) || it.opinion))
    for (const f of more.sort((a, b) => overlap(b.text, soFar()) - overlap(a.text, soFar()) || a.id.localeCompare(b.id))) {
      if (total() >= opts.budget.min) break
      if (overlap(f.text, soFar()) <= 0 || total() + wc(f.text) > opts.budget.max) continue
      add(f.opinion ? 'opinion' : 'fact', f, cleanHerText(f.text), false)
    }
  }
  const offer = items.find((it) => usable(it) && it.origin === 'offer' && (!targetId || !it.productId || it.productId === targetId))
  if (offer && (targetId || opts.productFactsOnly)) add('cta', offer, offer.text.replace(/\s+/g, ' ').trim(), false)
  // A spoken aside ("mind you") is said once per script; a later one goes, and its commas close up properly.
  const ASIDE = /,\s*(mind you|you know|to be fair|as it does|as ever)\s*(,|(?=[.!?]$))/gi
  const asides = new Set<string>()
  for (const b of beats) {
    b.text = b.text.replace(ASIDE, (m, a: string, tail: string) => {
      const k = a.toLowerCase()
      if (!asides.has(k)) { asides.add(k); return m }
      return tail === ',' ? ',' : ''
    }).replace(/\s{2,}/g, ' ')
  }
  // Her spoken tic ("In my experience,") opens at most one beat.
  let tic = false
  for (const b of beats) if (TIC.test(b.text)) { if (tic) { const rest = b.text.replace(TIC, ''); b.text = rest.charAt(0).toUpperCase() + rest.slice(1) } tic = true }
  return { beats, words: total(), budget: opts.budget, lead: lead?.id ?? null, support: sup?.id ?? null }
}

/** The plan, as the writer is told it. */
export function renderBeatPlan(plan: BeatPlan): string {
  if (!plan.beats.length) return ''
  const role: Record<PlanRole, string> = { lead: 'lead story', answer: 'her answer', support: 'supporting story', fact: 'her fact', opinion: 'her stated opinion', product: 'product fact', cta: 'call to action, as written' }
  const target = Math.max(plan.budget.min, Math.min(plan.budget.words, Math.round(plan.words * 1.15)))
  return [
    'BEAT PLAN. This is the content of the script, built from her own words, in order. You do not choose what is said; you make it sound like her, speaking.',
    ...plan.beats.map((b) => `${b.n}. [${b.ref}] (${role[b.role]}) "${b.text}"`),
    'HOW TO WRITE IT:',
    '- One script beat per planned beat, in this order. You may join two short neighbours into one beat, and move a beat only when the story reads better for it.',
    '- Each beat says what its planned text says, in her spoken voice: turn a fragment into a full sentence, add connecting words, vary the rhythm. Keep every number, name, time and feeling exactly as planned.',
    '- Add nothing the planned text does not say: no new event, number, feeling, result, advice or product claim. A feeling or an answer stays in the story it came from.',
    '- Set `source_ids` to the planned beat\'s ref, and `layer_tag` to "fact" (or "opinion" for her stated opinion).',
    '- The first beat is the hook: open on the most concrete, surprising moment of the lead story, in her words. No greeting, no line about who she is.',
    plan.beats.some((b) => b.role === 'cta') ? '- End on the planned call to action, word for word.' : '- There is no call to action on file: end on the last planned beat, or on one short question to the viewer. Never invent an offer, a link or a "DM me".',
    `LENGTH: about ${target} spoken words. The plan holds about ${plan.words}; say all of it. Do not cut planned beats to be brief, and do not pad.`,
  ].join('\n')
}

// ── 6. THE SINGLE CHECK ────────────────────────────────────────────────────
export type PlanWhy = 'voiced' | 'her_words' | 'cta_on_file' | 'viewer_question' | 'connecting' | 'replaced_added_number' | 'replaced_added_detail' | 'replaced_moved_feeling' | 'cut_no_plan' | 'cut_profile' | 'cut_other_product' | 'cut_cta_not_on_file' | 'cut_repeat' | 'restored' | 'lengthened'
export interface PlanLine { beat: number; line: string; source: string | null; origin: string | null; plan: number | null; kept: boolean; why: PlanWhy }
export interface PlanCheckRecord { lines: PlanLine[]; cut: number; replaced: number; restored: number; lengthened: number; words: number; spoken_lines: number; centerpiece: string | null; support: string | null; off_request: boolean; moved: number }
export interface PlanCheckOpts {
  profileTexts?: readonly string[]
  targetProductId?: string | null
  products?: ReadonlyArray<{ id: string; name: string }>
  /** Her storytelling words (style layer): never counted as added detail. */
  styleTexts?: readonly string[]
  /** False for a hook option: check only, never restore or lengthen. */
  complete?: boolean
}
/** A line that only announces what comes next says nothing. */
const ANNOUNCE = /^(?:here(?:'s| is| are)|this is|that is|that's|let me|now for|so remember)\b/i
/** Her story turned into a promise to the viewer ("…can cut your inbox in half") is advice she never gave. */
const SECOND_PERSON = /\b(?:you|your|yours|you'll|you're|you've)\b/i
const ADVICE = /^(?:stop|don'?t|do not|never|always|start|try|make sure|remember to|you (?:should|need to|have to|must))\b/i
const normT = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
// Words that carry a time, an amount or a degree. A voiced line may not use
// one her planned beat does not use ("a whole winter" is not "months", "forty
// minutes" is not "the first hour", "fragrance free" is not "completely
// fragrance free").
const QUANTITY = /\b(seconds?|minutes?|hours?|days?|nights?|evenings?|mornings?|afternoons?|weeks?|weekends?|months?|years?|decades?|winters?|summers?|springs?|autumns?|seasons?|once|twice|thrice|half|quarter|double|triple|dozens?|hundreds?|thousands?|millions?|several|few|many|most|all|every|each|always|never|often|usually|sometimes|rarely|whole|entire|entirely|completely|totally|fully|only|exactly|nearly|almost|about|around|over|under|more|less|fewer|first|second|third|last|single|daily|weekly|monthly|yearly|instantly|overnight|forever)\b/gi
/** Three-letter words that carry no content. Every other word of three letters or more must come from the planned beat. */
const COMMON = new Set('the and but for nor yet not you her his our its has had are was all any can did get got how now one out too who why yes let may say see way own off per via she him his they them then than that this with from have were been will would could should what when where which while just into onto over upon here there your yours mine ours their theirs also very much such some more most only even still ever each both does doing done being about after before because though until since again once it\'s i\'m i\'ve don\'t didn\'t isn\'t wasn\'t that\'s there\'s what\'s'.split(' '))
const tok = (t: string) => String(t ?? '').toLowerCase().replace(/[’]/g, "'").match(/[a-z][a-z']{2,}/g) ?? []
const stemW = (w: string) => { const x = w.replace(/'s$/, '').replace(/'/g, ''); return x.length > 4 ? x.replace(/(?:ing|ed|es|ly|s)$/, '') : x.length > 3 ? x.replace(/s$/, '') : x }
/** Connecting and framing words a spoken retelling may add (no content of their own). */
const CONNECT = new Set('and but so then when while because since though although after before until once now still also even just really honestly actually basically simply here there thing things part point truth way ways what which that this these those said says tell told know think thought mean means meant look looks see seen let lets remember notice well okay yeah right today back away down again ever became become turned turns went came made make makes kept keep got get gets had have has was were been being does did done will would could should can may might must like into onto over upon with from for the a an of to in on at by it its is are am be as or if not no nor than too very much more most such some any each both own same other another'.split(' ').map(stemW))
/**
 * What a model-voiced sentence adds beyond the planned beat it voices.
 * `words`: content words (three letters or more, stemmed) found neither in
 * the beat nor in the connecting words. `quantities`: time, amount and degree
 * words not in the beat. `numbers`: numbers not in the beat (words and digits
 * compared as numbers).
 */
export function addedToBeat(sentence: string, sources: readonly string[]): { words: string[]; quantities: string[]; numbers: string[] } {
  const src = sources.join(' ')
  const have = new Set(tok(src).map(stemW))
  const words = [...new Set(tok(sentence).filter((w) => !COMMON.has(w)).map(stemW).filter((w) => w.length >= 3 && !have.has(w) && !CONNECT.has(w)))]
  const q = (t: string) => [...new Set((t.match(QUANTITY) ?? []).map((w) => stemW(w.toLowerCase())))]
  const haveQ = new Set(q(src))
  const quantities = q(sentence).filter((w) => !haveQ.has(w))
  const srcNums = new Set(numbersOf(src))
  return { words, quantities, numbers: numbersOf(sentence).filter((n) => !srcNums.has(n)) }
}
/** The share of a planned beat's content words that a text says. */
export function saysBeat(text: string, beatText: string): number {
  const want = [...new Set(tok(beatText).filter((w) => !COMMON.has(w)).map(stemW).filter((w) => !CONNECT.has(w)))]
  if (!want.length) return 1
  const got = new Set(tok(text).map(stemW))
  return want.filter((w) => got.has(w)).length / want.length
}
/** A voiced line covers a planned beat only if it really says it: at least this share of the beat's content words. */
export const COVERS_BEAT = 0.6

/**
 * THE check of the final writer, on the edge and in the worker. Every spoken
 * sentence is read against the planned beat it voices (the one its beat
 * cites first, else the closest planned beat):
 *  - it passes as "voiced" only when every content word comes from that
 *    planned beat (her item's own words; connecting words aside) and every
 *    number, time, amount and degree word is hers, exactly. There is no
 *    allowance for "a few new words"; a short sentence is held to the beat's
 *    own sentence, not the whole item;
 *  - otherwise it is replaced by her own words for that beat;
 *  - a call to action stays only when it is on file; one question to the
 *    viewer and a plain connecting line may stay;
 *  - a profile line, another product's words, or a line that voices no
 *    planned beat is cut.
 * Then the plan is completed: a lead-story or answer beat that no kept line
 * really says (COVERS_BEAT) gets her real sentence back, in place of the
 * lines that only gestured at it; under the word budget her unused planned
 * beats are added in plan order. Every line is logged with its source.
 */
export function checkAgainstPlan<B extends { section?: unknown; line?: unknown; source_ids?: unknown }>(beats: readonly B[], plan: BeatPlan, items: readonly WriterItem[], opts: PlanCheckOpts = {}): { beats: B[]; record: PlanCheckRecord } {
  const scope = productScope(opts.targetProductId, opts.products ?? [], items)
  const profileTexts = [...items.filter((it) => it.profile).map((it) => it.text), ...(opts.profileTexts ?? [])].filter((t) => t.trim().split(/\s+/).length >= 3)
  const allText = items.map((it) => it.text).join(' ')
  const itemText = new Map(items.map((it) => [it.id, cleanHerText(it.text)]))
  const targetName = (opts.products ?? []).find((p) => p.id === opts.targetProductId)?.name ?? ''
  // Her item, cleaned (a retracted "first hour" is not hers), plus the beat's own line.
  const srcTexts = (pb: PlanBeat) => [pb.text, itemText.get(pb.source) ?? '', targetName]
  const groupFeel = (pb: PlanBeat) => new Set(plan.beats.filter((x) => (pb.story ? x.story === pb.story : x.n === pb.n)).flatMap((x) => [...feelingsOf(x.text), ...feelingsOf(itemText.get(x.source) ?? '')]))
  const lines: PlanLine[] = []
  type Part = { text: string; plan: number | null; log: number }
  type Out = { b: B; parts: Part[]; srcs: string[]; maxPlan: number }
  const out: Out[] = []
  const emitted = new Set<number>()
  let questions = 0, connecting = 0, replaced = 0
  beats.forEach((b, i) => {
    const raw = typeof b?.line === 'string' ? b.line.trim() : ''
    if (!raw) { out.push({ b, parts: [], srcs: [], maxPlan: -1 }); return }
    const citedIds = new Set(resolveSourceIds(b.source_ids, items))
    const o: Out = { b, parts: [], srcs: [], maxPlan: 0 }
    const keep = (sentence: string, why: PlanWhy, pb: PlanBeat | null) => {
      o.parts.push({ text: sentence, plan: pb?.n ?? null, log: lines.length }); if (pb) { o.srcs.push(pb.source); o.maxPlan = Math.max(o.maxPlan, pb.n) }
      lines.push({ beat: i, line: sentence, source: pb?.source ?? null, origin: pb?.origin ?? null, plan: pb?.n ?? null, kept: true, why })
    }
    const cut = (sentence: string, why: PlanWhy, pb: PlanBeat | null = null) => lines.push({ beat: i, line: sentence, source: pb?.source ?? null, origin: pb?.origin ?? null, plan: pb?.n ?? null, kept: false, why })
    const herWords = (pb: PlanBeat) => { if (!emitted.has(pb.n)) { emitted.add(pb.n); keep(pb.text, 'her_words', pb) } }
    for (const sentence of raw.split(SENT).map((x) => x.trim()).filter(Boolean)) {
      if (SELF_INTRO.test(sentence) || profileTexts.some((t) => (wc(sentence) >= 4 && overlap(sentence, t) >= 0.5) || normT(t).includes(normT(sentence)))) { cut(sentence, 'cut_profile'); continue }
      if (otherProductWords(sentence, scope).length) { cut(sentence, 'cut_other_product'); continue }
      const cta = ctaCheck(sentence, allText)
      const ctaBeat = plan.beats.find((x) => x.role === 'cta') ?? null
      if (cta === 'not_on_file') { cut(sentence, 'cut_cta_not_on_file'); continue }
      if (cta === 'on_file') {
        if (ctaBeat && overlap(sentence, ctaBeat.text) >= 0.5) { if (emitted.has(ctaBeat.n)) cut(sentence, 'cut_repeat', ctaBeat); else { emitted.add(ctaBeat.n); keep(ctaBeat.text, 'cta_on_file', ctaBeat) } continue }
        // A viewer ask that states nothing ("Tell me in the comments.") stays, once.
        if (!statesAFact(sentence) && !numbersOf(sentence).length && wc(sentence) <= 8 && connecting < 1) { connecting++; keep(sentence, 'cta_on_file', null); continue }
        if (!statesAFact(sentence) && !numbersOf(sentence).length) { cut(sentence, 'cut_no_plan'); continue }
      }
      if (/\?\s*$/.test(sentence) && !numbersOf(sentence).length && !FIRST_PERSON_HISTORY.test(sentence)) {
        if (questions < 1) { questions++; keep(sentence, 'viewer_question', null) } else cut(sentence, 'cut_no_plan')
        continue
      }
      // The planned beat this sentence voices: the one it adds least to, then the one it says most of.
      let best: { pb: PlanBeat; add: ReturnType<typeof addedToBeat>; own: number; rank: number } | null = null
      for (const pb of plan.beats) {
        const own = overlap(sentence, pb.text)
        const meaning = Math.max(own, overlap(sentence, itemText.get(pb.source) ?? ''))
        if (meaning <= 0) continue
        const add = addedToBeat(sentence, srcTexts(pb))
        const rank = (add.numbers.length + add.quantities.length) * 100 + add.words.length * 10 - (citedIds.has(pb.source) ? 1.5 : 0) - own * 3 - meaning
        if (!best || rank < best.rank) best = { pb, add, own, rank }
      }
      if (!best) {
        // A line that leans on what came before ("It was just…", "So remember…") with no planned beat is an orphan.
        const plain = !ORPHAN_OPENER.test(sentence) && !statesAFact(sentence) && !FIRST_PERSON_PRONOUN.test(sentence) && !ADVICE.test(sentence) && !SECOND_PERSON.test(sentence) && !ANNOUNCE.test(sentence) && addedToBeat(sentence, [allText]).words.length === 0
        // A fragment with no planned beat ("Replies drafted.", "Soft grey.") is not a line.
        if (plain && wc(sentence) >= 4 && connecting < 1) { connecting++; keep(sentence, 'connecting', null) } else cut(sentence, 'cut_no_plan')
        continue
      }
      const { pb, add } = best
      // A short sentence is held to the beat's own sentence, not the whole item it came from.
      const strict = wc(sentence) < 7 ? addedToBeat(sentence, [pb.text, targetName]) : add
      const feel = groupFeel(pb)
      const why: PlanWhy | null = add.numbers.length || add.quantities.length || strict.quantities.length ? 'replaced_added_number'
        : feelingsOf(sentence).some((f) => !feel.has(f)) ? 'replaced_moved_feeling'
          : add.words.length || strict.words.length
            || (ADVICE.test(sentence) && !ADVICE.test(pb.text))
            || (SECOND_PERSON.test(sentence) && !SECOND_PERSON.test(srcTexts(pb).join(' ')))
            || (FIRST_PERSON_PRONOUN.test(sentence) && !FIRST_PERSON_PRONOUN.test(srcTexts(pb).slice(0, 2).join(' '))) ? 'replaced_added_detail'
            : null
      if (!why) {
        const prior = o.parts.concat(out.flatMap((x) => x.parts)).filter((x) => x.plan === pb.n).map((x) => x.text).join(' ')
        if (prior && overlap(sentence, prior) >= 0.7) { cut(sentence, 'cut_repeat', pb); continue }
        if (normT(pb.text) === normT(sentence)) emitted.add(pb.n)
        keep(sentence, normT(pb.text) === normT(sentence) ? 'her_words' : 'voiced', pb)
        continue
      }
      // It added to its beat: her own words for that beat take its place (once).
      cut(sentence, why, pb)
      replaced++
      herWords(pb)
    }
    if (o.parts.length) out.push(o)
  })
  let restored = 0, lengthened = 0
  const wordsNow = () => out.reduce((n, o) => n + wc(o.parts.map((p) => p.text).join(' ')), 0)
  const saidFor = (pb: PlanBeat) => out.flatMap((o) => o.parts).filter((p) => p.plan === pb.n).map((p) => p.text).join(' ')
  /** A beat is in the script when her own line is, or the kept lines voicing it really say it. */
  const covered = (pb: PlanBeat) => emitted.has(pb.n) || saysBeat(saidFor(pb), pb.text) >= COVERS_BEAT || out.some((o) => o.parts.some((p) => saysBeat(p.text, pb.text) >= 0.9))
  const insert = (pb: PlanBeat, why: 'restored' | 'lengthened') => {
    // The lines that only gestured at this beat give way to her real sentence.
    for (const o of out) {
      for (const p of o.parts.filter((x) => x.plan === pb.n)) { lines[p.log]!.kept = false; lines[p.log]!.why = 'cut_repeat' }
      o.parts = o.parts.filter((x) => x.plan !== pb.n)
    }
    for (let k = out.length - 1; k >= 0; k--) if (!out[k]!.parts.length && typeof out[k]!.b?.line === 'string' && String(out[k]!.b.line).trim()) out.splice(k, 1)
    const nb = { section: pb.role === 'cta' ? 'CTA' : pb.role === 'lead' || pb.role === 'answer' || pb.role === 'support' ? 'Story' : 'Payoff', line: pb.text, source_ids: [pb.source], layer_tag: pb.role === 'opinion' ? 'opinion' : 'fact' } as unknown as B
    let at = out.findIndex((o) => o.parts.length > 0 && o.maxPlan > pb.n)
    if (at < 0) at = out.length
    // Never after the call to action or the closing question.
    const closeAt = out.findIndex((o) => o.parts.some((p) => p.plan === null && (ctaCheck(p.text, allText) === 'on_file' || /\?\s*$/.test(p.text))) || o.parts.some((p) => plan.beats.find((x) => x.n === p.plan)?.role === 'cta'))
    if (pb.role !== 'cta' && closeAt >= 0 && at > closeAt) at = closeAt
    out.splice(at, 0, { b: nb, parts: [{ text: pb.text, plan: pb.n, log: lines.length }], srcs: [pb.source], maxPlan: pb.n })
    emitted.add(pb.n)
    lines.push({ beat: at, line: pb.text, source: pb.source, origin: pb.origin, plan: pb.n, kept: true, why })
  }
  if (opts.complete !== false) {
    for (const pb of plan.beats) if (pb.must && !covered(pb)) { insert(pb, 'restored'); restored++ }
    for (const pb of plan.beats) {
      if (wordsNow() >= plan.budget.min) break
      if (pb.must || pb.role === 'cta' || covered(pb)) continue
      if (wordsNow() + wc(pb.text) > plan.budget.max) continue
      insert(pb, 'lengthened'); lengthened++
    }
    const ctaBeat = plan.beats.find((x) => x.role === 'cta')
    if (ctaBeat && !covered(ctaBeat)) { insert(ctaBeat, 'restored'); restored++ }
  }
  const clean = out.map((o) => (o.parts.length ? { ...o.b, line: o.parts.map((p) => p.text).join(' '), source_ids: [...new Set(o.parts.map((p) => plan.beats.find((x) => x.n === p.plan)?.source).filter((x): x is string => !!x))] } : o.b) as B)
  const thin = scriptThin(clean as Array<{ line?: unknown }>)
  return { beats: clean, record: { lines, cut: lines.filter((x) => !x.kept).length, replaced, restored, lengthened, words: thin.words, spoken_lines: thin.lines, centerpiece: plan.lead, support: plan.support, off_request: plan.beats.length === 0, moved: 0 } }
}
