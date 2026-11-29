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
  chooseStory, eventFit, pieceQuestion, questionRulesOk, relevantItems, needsFor, foSlug,
  FIRST_PERSON_HISTORY, FACTS_ONLY_MAX_QUESTIONS, STORY_ORIGINS,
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
export function selectStories(rows: readonly StoryRow[], note: string, opts: { recent?: ReadonlyMap<string, number>; product?: { id: string; name: string } | null; restAfter?: number } = {}): StorySelection {
  const recent = opts.recent ?? new Map<string, number>()
  const restAfter = opts.restAfter ?? 2
  const ids = rows.map((r) => String(r?.id ?? '')).filter(Boolean)
  let lead = chooseStory(rows, note, recent)?.id ?? null
  if (!lead && opts.product) {
    const linked = rows.filter((r) => String(r?.id ?? '') && productLinked(r, opts.product))
      .sort((a, b) => (recent.get(String(a.id)) ?? 0) - (recent.get(String(b.id)) ?? 0) || String(a.id).localeCompare(String(b.id)))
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

/** The lines that name the lead and the supporting story in the writer's brief. */
export function renderStoryPlan(items: readonly WriterItem[], sel: StorySelection, answers: readonly WriterItem[] = []): string {
  const lead = items.find((it) => it.id === sel.lead)
  if (!lead) return answers.length ? `HER ANSWER${answers.length > 1 ? 'S' : ''} FOR THIS SCRIPT: ${answers.map((a) => `${a.ref} "${a.text}"`).join('; ')}. Say ${answers.length > 1 ? 'them' : 'it'} in her words.` : ''
  const sup = items.find((it) => it.id === sel.support)
  const out = [`THE LEAD STORY OF THIS SCRIPT (${lead.ref}), in full: "${lead.text}"\nTell this story, all of it, in the order it happened. It carries the script.`]
  if (sup) out.push(`ONE SUPPORTING STORY (${sup.ref}), linked by ${sel.link === 'product' ? 'the same product' : 'the same kind of event'}: "${sup.text}"\nYou may use it once, after the lead story, as a second example. Keep the two apart: a feeling, a number or an answer belongs to the story it came from and never moves to the other.`)
  out.push('No line may come from any other story of hers.')
  if (answers.length) out.push(`HER ANSWER${answers.length > 1 ? 'S' : ''} FOR THIS SCRIPT: ${answers.map((a) => `${a.ref} "${a.text}"`).join('; ')}. Use ${answers.length > 1 ? 'each' : 'it'} in her words, inside the story it was asked about.`)
  return out.join('\n')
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
  | { action: 'stop' }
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
    const q = pieceQuestion(lead, { ...ctx, savedForStory: opts.savedForLead ?? [] })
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
  if (!questionRulesOk(q, req, ctx)) return false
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
/** The thin stop of the final writer never asks: the question step already ran. Kept as a function so the edge and the tests share the rule. */
export function finalThinStopAsks(): false { return false }
