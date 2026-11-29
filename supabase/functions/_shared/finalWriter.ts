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
  FIRST_PERSON_HISTORY, FACTS_ONLY_MAX_QUESTIONS, STORY_ORIGINS, FIRST_PERSON_PRONOUN, SELF_INTRO, ORPHAN_OPENER,
  addedBeyond, feelingsOf, productScope, otherProductWords, ctaCheck, numbersOf, statesAFact, resolveSourceIds, scriptThin, ignoreWordsOf,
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
    .replace(/,\s*(?:um+|uh+|erm+|like|you know|sort of|kind of)\s*,/gi, ',')
    .replace(/\b(?:um+|uh+|erm+)\b[,.]?\s*/gi, '')
    .replace(/\b(in|just|was|is|were|at|about)\s+like\s+(?=(?:the|a|an|\d|[a-z]+ing)\b)/gi, '$1 ')
    .replace(/\bjust,\s*(?=[a-z]+ing\b)/gi, 'just ')
    .replace(/\bso yeah\b[,.]?\s*/gi, '')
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
  const low = /^[A-Z][a-z]/.test(v) && !/^[A-Z][a-z]+ [A-Z]/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v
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
  /** Her products by id (for a product fact said in a script with no product picked). */
  productNames?: ReadonlyMap<string, string>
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
  const answersFor = (storyId: string) => items.filter((it) => usable(it) && it.origin === 'her_answer' && it.id !== lead?.id && (storyOf(it.id) === storyId || (answersHere.has(it.id) && !storyOf(it.id) && storyId === lead?.id)))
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
  const isStory = (it: WriterItem) => it.origin === 'her_story' || opts.storyOf?.get(it.id) === it.id || (it.origin === 'her_answer' && /mn:fo:(?:story|piece):|(?:^|:)story(?:$|:)/i.test(it.id))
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
  // No product picked, and still short: her own product's facts that fit what
  // the request is about (the same making, the same thing), said with its name.
  if (!targetId && !opts.productFactsOnly && total() < opts.budget.min) {
    const pf = items.filter((it) => usable(it) && it.origin === 'product_fact' && !!it.productId && String(it.field ?? '') !== 'price' && (eventFit(it.text, fitText) > 0 || overlap(it.text, fitText) > 0))
      .sort((a, b) => eventFit(b.text, note) + overlap(b.text, note) - eventFit(a.text, note) - overlap(a.text, note)).slice(0, 3)
    for (const f of pf) {
      const name = opts.productNames?.get(f.productId!) ?? ''
      if (!name) continue
      const line = sayableProductFact(f.text, name, f.field)
      if (total() >= opts.budget.min || total() + wc(line) > opts.budget.max) break
      add('product', f, line, false)
    }
  }
  const offer = items.find((it) => usable(it) && it.origin === 'offer' && (!targetId || !it.productId || it.productId === targetId))
  if (offer && (targetId || opts.productFactsOnly)) add('cta', offer, offer.text.replace(/\s+/g, ' ').trim(), false)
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
/**
 * THE check of the final writer, on the edge and in the worker. Every spoken
 * sentence is read against the planned beat it voices (the one its beat
 * cites first, else the closest planned beat), not against the best word
 * overlap across everything she has:
 *  - it voices its planned beat (no new number, no feeling from elsewhere,
 *    no advice or detail the beat does not hold) → kept as written;
 *  - it adds to its planned beat → replaced by her own words for that beat;
 *  - a call to action stays only when it is on file; a question to the
 *    viewer and a plain connecting line stay (at most two of each);
 *  - a profile line, another product's words, or a line that voices no
 *    planned beat is cut.
 * Then the plan is completed: a lead-story or answer beat the script lost is
 * put back in its place, and under the word budget her unused planned beats
 * are added in plan order (the lengthening: only her own unused items).
 * Every line is logged with its source and its planned beat.
 */
export function checkAgainstPlan<B extends { section?: unknown; line?: unknown; source_ids?: unknown }>(beats: readonly B[], plan: BeatPlan, items: readonly WriterItem[], opts: PlanCheckOpts = {}): { beats: B[]; record: PlanCheckRecord } {
  const scope = productScope(opts.targetProductId, opts.products ?? [], items)
  const profileTexts = [...items.filter((it) => it.profile).map((it) => it.text), ...(opts.profileTexts ?? [])].filter((t) => t.trim().split(/\s+/).length >= 3)
  const allText = items.map((it) => it.text).join(' ')
  const ignore = ignoreWordsOf(opts.styleTexts ?? [])
  const itemText = new Map(items.map((it) => [it.id, it.text]))
  const targetName = (opts.products ?? []).find((p) => p.id === opts.targetProductId)?.name ?? ''
  const srcTexts = (pb: PlanBeat) => [pb.text, itemText.get(pb.source) ?? '', targetName]
  const groupFeel = (pb: PlanBeat) => new Set(plan.beats.filter((x) => (pb.story ? x.story === pb.story : x.n === pb.n)).flatMap((x) => [...feelingsOf(x.text), ...feelingsOf(itemText.get(x.source) ?? '')]))
  const lines: PlanLine[] = []
  const used = new Map<number, string>()
  type Out = { b: B; parts: string[]; srcs: string[]; maxPlan: number }
  const out: Out[] = []
  let questions = 0, connecting = 0, replaced = 0
  beats.forEach((b, i) => {
    const raw = typeof b?.line === 'string' ? b.line.trim() : ''
    if (!raw) { out.push({ b, parts: [], srcs: [], maxPlan: -1 }); return }
    const citedIds = new Set(resolveSourceIds(b.source_ids, items))
    const o: Out = { b, parts: [], srcs: [], maxPlan: 0 }
    const keep = (sentence: string, why: PlanWhy, pb: PlanBeat | null) => {
      o.parts.push(sentence); if (pb) { o.srcs.push(pb.source); o.maxPlan = Math.max(o.maxPlan, pb.n) }
      lines.push({ beat: i, line: sentence, source: pb?.source ?? null, origin: pb?.origin ?? null, plan: pb?.n ?? null, kept: true, why })
    }
    const cut = (sentence: string, why: PlanWhy, pb: PlanBeat | null = null) => lines.push({ beat: i, line: sentence, source: pb?.source ?? null, origin: pb?.origin ?? null, plan: pb?.n ?? null, kept: false, why })
    for (const sentence of raw.split(SENT).map((x) => x.trim()).filter(Boolean)) {
      if (SELF_INTRO.test(sentence) || profileTexts.some((t) => (wc(sentence) >= 4 && overlap(sentence, t) >= 0.5) || normT(t).includes(normT(sentence)))) { cut(sentence, 'cut_profile'); continue }
      if (otherProductWords(sentence, scope).length) { cut(sentence, 'cut_other_product'); continue }
      const cta = ctaCheck(sentence, allText)
      const ctaBeat = plan.beats.find((x) => x.role === 'cta') ?? null
      if (cta === 'not_on_file') { cut(sentence, 'cut_cta_not_on_file'); continue }
      if (cta === 'on_file') {
        const isPlanned = !!ctaBeat && overlap(sentence, ctaBeat.text) >= 0.5
        if (isPlanned) { if (used.has(ctaBeat!.n)) { cut(sentence, 'cut_repeat', ctaBeat) } else { used.set(ctaBeat!.n, sentence); keep(ctaBeat!.text, 'cta_on_file', ctaBeat) } continue }
        // A viewer ask that states nothing ("Tell me in the comments.") stays; anything naming a fact is read as a line below.
        if (!statesAFact(sentence) && !numbersOf(sentence).length) { keep(sentence, 'cta_on_file', null); continue }
      }
      if (/\?\s*$/.test(sentence) && !numbersOf(sentence).length && !FIRST_PERSON_HISTORY.test(sentence)) {
        if (questions < 2) { questions++; keep(sentence, 'viewer_question', null) } else cut(sentence, 'cut_no_plan')
        continue
      }
      // The planned beat this sentence voices.
      let best: { pb: PlanBeat; added: ReturnType<typeof addedBeyond>; meaning: number; rank: number } | null = null
      for (const pb of plan.beats) {
        const own = overlap(sentence, pb.text)
        const meaning = Math.max(own, overlap(sentence, itemText.get(pb.source) ?? ''))
        if (meaning <= 0) continue
        const added = addedBeyond(sentence, srcTexts(pb), ignore)
        // Closest to the beat's own sentence first; the item it came from breaks ties.
        const rank = added.numbers.length * 100 + added.words.length - (citedIds.has(pb.source) ? 1.5 : 0) - own * 3 - meaning
        if (!best || rank < best.rank) best = { pb, added, meaning, rank }
      }
      if (!best || best.meaning < 0.2) {
        // A line that leans on what came before ("It was just…", "So remember…") with no planned beat is an orphan.
        const plain = !ORPHAN_OPENER.test(sentence) && !statesAFact(sentence) && !FIRST_PERSON_PRONOUN.test(sentence) && !ADVICE.test(sentence) && !ANNOUNCE.test(sentence) && addedBeyond(sentence, [allText], ignore).words.length === 0
        if (plain && connecting < 2) { connecting++; keep(sentence, 'connecting', null) } else cut(sentence, 'cut_no_plan')
        continue
      }
      const { pb, added } = best
      const feel = groupFeel(pb)
      const why: PlanWhy | null = added.numbers.length ? 'replaced_added_number'
        : feelingsOf(sentence).some((f) => !feel.has(f)) ? 'replaced_moved_feeling'
          : (added.words.length > 3 && added.share >= 0.5) || (ADVICE.test(sentence) && !ADVICE.test(pb.text)) || (SECOND_PERSON.test(sentence) && !SECOND_PERSON.test(srcTexts(pb).join(' ')) && (pb.role === 'lead' || pb.role === 'support' || pb.role === 'answer')) || (FIRST_PERSON_HISTORY.test(sentence) && (pb.origin === 'product_fact' || pb.origin === 'offer') && !FIRST_PERSON_HISTORY.test(pb.text)) ? 'replaced_added_detail'
            : null
      if (!why) {
        const prior = used.get(pb.n)
        if (prior && overlap(sentence, prior) >= 0.7) { cut(sentence, 'cut_repeat', pb); continue }
        used.set(pb.n, prior ? `${prior} ${sentence}` : sentence)
        keep(sentence, normT(pb.text) === normT(sentence) ? 'her_words' : 'voiced', pb)
        continue
      }
      // It added to its beat: her own words for that beat take its place (once).
      cut(sentence, why, pb)
      replaced++
      if (!used.has(pb.n)) { used.set(pb.n, pb.text); keep(pb.text, 'her_words', pb) }
    }
    if (o.parts.length) out.push(o)
  })
  let restored = 0, lengthened = 0
  const wordsNow = () => out.reduce((n, o) => n + wc(o.parts.join(' ')), 0)
  const covered = (pb: PlanBeat) => used.has(pb.n) || out.some((o) => o.parts.some((p) => overlap(p, pb.text) >= 0.6))
  const insert = (pb: PlanBeat, why: 'restored' | 'lengthened') => {
    const nb = { section: pb.role === 'cta' ? 'CTA' : pb.role === 'lead' || pb.role === 'answer' || pb.role === 'support' ? 'Story' : 'Payoff', line: pb.text, source_ids: [pb.source], layer_tag: pb.role === 'opinion' ? 'opinion' : 'fact' } as unknown as B
    let at = out.findIndex((o) => o.parts.length > 0 && o.maxPlan > pb.n)
    if (at < 0) at = out.length
    // Never after the call to action.
    const ctaAt = out.findIndex((o) => o.parts.some((p) => ctaCheck(p, allText) === 'on_file'))
    if (pb.role !== 'cta' && ctaAt >= 0 && at > ctaAt) at = ctaAt
    out.splice(at, 0, { b: nb, parts: [pb.text], srcs: [pb.source], maxPlan: pb.n })
    used.set(pb.n, pb.text)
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
  const clean = out.map((o) => (o.parts.length ? { ...o.b, line: o.parts.join(' '), source_ids: [...new Set(o.srcs)] } : o.b) as B)
  const thin = scriptThin(clean as Array<{ line?: unknown }>)
  return { beats: clean, record: { lines, cut: lines.filter((x) => !x.kept).length, replaced, restored, lengthened, words: thin.words, spoken_lines: thin.lines, centerpiece: plan.lead, support: plan.support, off_request: plan.beats.length === 0, moved: 0 } }
}
