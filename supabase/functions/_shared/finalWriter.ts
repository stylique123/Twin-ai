// GENERATED FROM packages/shared/src/script/finalWriter.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// THE FINAL WRITER (FINAL_WRITER, default OFF; 'on' = test/panel accounts,
// 'all' = every creator). One writer that replaces both the old writer and the facts-only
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
  chooseStory, eventFit, questionRulesOk, relevantItems, needsFor, foSlug, knownPieces, storyAnchor, NEXT_STEP_PLACES,
  FIRST_PERSON_HISTORY, FACTS_ONLY_MAX_QUESTIONS, STORY_ORIGINS, FIRST_PERSON_PRONOUN, SELF_INTRO,
  feelingsOf, productScope, otherProductWords, ctaCheck, numbersOf, statesAFact, resolveSourceIds, scriptThin, STORY_PIECES, pieceKey, askPart, thinStopBody,
  type StoryPiece, type FoQuestion, type FoRequest, type WriterItem, type FoNextStep,
} from './factsOnly.ts'
import type { LedgerItem } from './inventionGate.ts'
import { normalizeNumbers } from './inventionGate.ts'
import { ANGLE_KINDS } from './ideaQuestions.ts'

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
/** The word a product is called by in passing: the last word of its name ("Calm Cream" → "cream", "Moss Bowl" → "bowl"). */
const headNoun = (name: string) => { const ws = String(name ?? '').toLowerCase().match(/[a-z]{3,}/g) ?? []; return ws[ws.length - 1] ?? '' }
const saysWord = (low: string, w: string) => !!w && new RegExp(`\\b${w}(?:s|es)?\\b`).test(low)
/**
 * A line that belongs to ANOTHER product of hers: attached to it, naming it,
 * or about its kind of thing ("every mug…" in a script about the bowl) while
 * never mentioning this product's own. Such a line is never borrowed for a
 * script about `target` (compare-5, request 34: a Calm Cream story sold Melt Balm).
 */
export function otherProductsLine(row: { text?: unknown; product_id?: unknown }, target: { id: string; name: string } | null | undefined, products: ReadonlyArray<{ id: string; name: string }> = []): boolean {
  if (!target) return false
  const pid = row.product_id ? String(row.product_id) : ''
  if (pid) return pid !== target.id
  const low = String(row.text ?? '').toLowerCase()
  const full = (name: string) => { const ws = nameWords(name); return ws.length > 0 && ws.every((w) => low.includes(w)) }
  if (full(target.name)) return false
  const mine = headNoun(target.name)
  for (const p of products) {
    if (p.id === target.id) continue
    if (full(p.name)) return true
    const theirs = headNoun(p.name)
    if (theirs && theirs !== mine && saysWord(low, theirs) && !saysWord(low, mine)) return true
  }
  return false
}
/** Her products a text names in full ("Tide Mug", "Calm Cream"; a plural counts). */
export function namedProducts(text: unknown, products: ReadonlyArray<{ id: string; name: string }> = []): string[] {
  const low = String(text ?? '').toLowerCase()
  return products.filter((p) => {
    const ws = String(p.name ?? '').toLowerCase().match(/[a-z0-9]+/g) ?? []
    return ws.length > 0 && new RegExp(`\\b${ws.join('[\\s-]+')}(?:s|es)?\\b`).test(low)
  }).map((p) => p.id)
}
/**
 * THE PRODUCT TAG (owner, 4 Dec). Every fact and story is tagged with its
 * product at the ledger: the product it is attached to, else the one product
 * it names. A row that names two products keeps no single tag and is held to
 * both names by `productAllowed`.
 */
export function tagProducts<T extends { id: string; text: string; productId?: string | null; origin?: string }>(items: readonly T[], products: ReadonlyArray<{ id: string; name: string }> = [], /** False in a script about no product: only a line that NAMES one product is tagged. */ byVocabulary = true): T[] {
  if (!products.length) return [...items]
  const byWords = productTagger(items, products)
  const tagOf = (t: unknown) => { if (byVocabulary) return byWords(t); const named = namedProducts(t, products); return named.length === 1 ? named[0]! : null }
  return items.map((it) => {
    if (it.productId || it.id === 'note') return it
    const tag = tagOf(it.text)
    return tag ? { ...it, productId: tag } : it
  })
}
/**
 * WHOSE STORY IS IT (owner, 4 Dec; compare-7 request 67: "her empty jar", a
 * Calm Cream story, was told in a Melt Balm script). A line that names one
 * product is that product's. A line that names none is still one product's
 * when it uses a word only that product is described with (its name and its
 * facts: "jar" for the cream, "tin" for the balm) and no such word of another
 * product. A word she uses all over her material (three lines or more) is her
 * topic, not a product. A line with no such word is NEUTRAL: it may be told
 * for any product.
 */
export function productTagger(items: ReadonlyArray<{ id: string; text: string; productId?: string | null; origin?: string }>, products: ReadonlyArray<{ id: string; name: string }> = []): (text: unknown) => string | null {
  const stems = (t: unknown) => new Set(tok(String(t ?? '')).filter((w) => !COMMON.has(w)).map(stemW).filter((w) => w.length >= 3 && !CONNECT.has(w)))
  const vocab = new Map<string, Set<string>>()
  for (const p of products) vocab.set(p.id, stems(p.name))
  for (const it of items) if (it.productId && vocab.has(it.productId) && (it.origin === 'product_fact' || it.origin === 'offer' || it.origin === 'urgency')) for (const w of stems(it.text)) vocab.get(it.productId)!.add(w)
  const spread = new Map<string, number>()
  for (const it of items) if (it.id !== 'note' && it.origin !== 'product_fact' && it.origin !== 'offer' && it.origin !== 'urgency') for (const w of stems(it.text)) spread.set(w, (spread.get(w) ?? 0) + 1)
  const own = new Map<string, Set<string>>()
  for (const [id, ws] of vocab) own.set(id, new Set([...ws].filter((w) => !/^\d/.test(w) && (spread.get(w) ?? 0) < 3 && ![...vocab].some(([o, x]) => o !== id && x.has(w)))))
  return (text: unknown) => {
    const named = namedProducts(text, products)
    if (named.length) return named.length === 1 ? named[0]! : null
    const have = stems(text)
    const hits = [...own].filter(([, ws]) => [...ws].some((w) => have.has(w))).map(([id]) => id)
    return hits.length === 1 ? hits[0]! : null
  }
}
/** The products a script may speak of: the picked one, and any the request itself names. */
export function allowedProducts(picked: string | null | undefined, note: unknown, products: ReadonlyArray<{ id: string; name: string }> = []): Set<string> {
  return new Set([...(picked ? [picked] : []), ...namedProducts(note, products)])
}
/** A fact, story or line may be used: every product it is tagged with or names is one this script may speak of. */
export function productAllowed(row: { text?: unknown; productId?: unknown; product_id?: unknown }, allowed: ReadonlySet<string>, products: ReadonlyArray<{ id: string; name: string }> = []): boolean {
  const tag = row.productId ?? row.product_id
  if (tag && !allowed.has(String(tag))) return false
  return namedProducts(row.text, products).every((id) => allowed.has(id))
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
export function selectStories(rowsAll: readonly StoryRow[], note: string, opts: { recent?: ReadonlyMap<string, number>; /** Stories that LED one of her recent scripts (story id → times). */ recentLeads?: ReadonlyMap<string, number>; product?: { id: string; name: string } | null; /** Her products: a story of another product never leads or supports a script about `product`. */ products?: ReadonlyArray<{ id: string; name: string }>; restAfter?: number; /** The product a line with no product named belongs to (`productTagger`), or null. */ tagOf?: (text: unknown) => string | null; /** The plan follows a list (a list reference): her list leads, the story pick by strength is off. */ listShape?: boolean } = {}): StorySelection {
  const recent = opts.recent ?? new Map<string, number>()
  const restAfter = opts.restAfter ?? 2
  const ids = rowsAll.map((r) => String(r?.id ?? '')).filter(Boolean)
  // NO BORROWED STORY: in a script about one product, another product's story is context only.
  // WRONG PRODUCT, AT THE CHOICE: a story tagged with, or naming, a product this script is not about never leads or supports.
  const allowedIds = allowedProducts(opts.product?.id, note, opts.products ?? [])
  const withTag = opts.tagOf && allowedIds.size > 0 ? rowsAll.map((r) => (r.product_id ? r : { ...r, product_id: opts.tagOf!(r.text) ?? r.product_id })) : rowsAll
  const tagged = withTag.filter((r) => productAllowed(r, allowedIds, opts.products ?? []))
  const rows = opts.product ? tagged.filter((r) => !otherProductsLine(r, opts.product, opts.products ?? [])) : tagged
  // Rotation is about what a script was BUILT ON. A story told as the
  // supporting story last time has not led yet, so "used recently" alone
  // cannot separate two stories that were told together (final-proof-2: the
  // repeat of request 6 shipped the same script). A story that led recently
  // gives way to one that fits about as well and has not; with no record of
  // leads, recent use decides as before.
  const leads = opts.recentLeads
  const ledBefore = leads && [...leads.values()].some((n) => n > 0)
  const ledMap = new Map(rows.map((r) => String(r?.id ?? '')).filter((id) => id && (leads?.get(id) ?? 0) > 0).map((id) => [id, (leads!.get(id) ?? 0) * 100 + (recent.get(id) ?? 0)] as [string, number]))
  // HER STRONGEST STORY FIRST (chooseStrongStory, below), except for a list request: there her list item that fits leads.
  const byStrength = !opts.listShape && classifyRequest(note) !== 'list'
  let lead = chooseStrongStory(rows, note, ledBefore ? ledMap : recent, { strength: byStrength })?.id ?? null
  // NOT THE SAME LEAD AGAIN (owner, 4 Dec; compare-7 requests 35 and 44 both led
  // on "Before we had a shared inbox…"). A story that led one of her recent
  // scripts gives way to any story that fits the request and has not led.
  if (lead && (leads?.get(lead) ?? 0) > 0) {
    const fresh = rows.map((r) => ({ id: String(r?.id ?? ''), fit: eventFit(String(r?.text ?? ''), note) })).filter((x) => x.id && x.fit > 0 && (leads?.get(x.id) ?? 0) === 0)
      .sort((a, b) => b.fit - a.fit || (recent.get(a.id) ?? 0) - (recent.get(b.id) ?? 0) || a.id.localeCompare(b.id))[0]
    if (fresh) lead = fresh.id
  }
  if (!lead && opts.product) {
    const led = (id: unknown) => leads?.get(String(id)) ?? 0
    const linked = rows.filter((r) => String(r?.id ?? '') && productLinked(r, opts.product))
      .sort((a, b) => led(a.id) - led(b.id) || (recent.get(String(a.id)) ?? 0) - (recent.get(String(b.id)) ?? 0) || String(a.id).localeCompare(String(b.id)))
    lead = linked[0] ? String(linked[0].id) : null
  }
  if (!lead) return { lead: null, support: null, link: null, others: ids }
  // ONE EVENT, ONE TELLING (owner, 10 Dec). Her stories are grouped by event first: the lead is the best single telling
  // of its event, and no other telling of that event is ever the supporting story.
  const common = eventCommonWords(rows.map((r) => String(r?.text ?? '')), (opts.products ?? []).map((p) => p.name))
  const leadRow0 = rows.find((r) => String(r?.id ?? '') === lead)!
  const sameAsLead = rows.filter((r) => String(r?.id ?? '') && (String(r.id) === lead || sameEvent(String(r.text ?? ''), String(leadRow0.text ?? ''), common)))
  const best = [...sameAsLead].filter((r) => (leads?.get(String(r.id)) ?? 0) === 0 || String(r.id) === lead)
    .sort((a, b) => (byStrength ? strongerStory(a.text, b.text) : 0) || richerTelling(String(a.text ?? ''), String(b.text ?? '')) || String(a.id).localeCompare(String(b.id)))[0]
  if (best && String(best.id) !== lead && eventFit(String(best.text ?? ''), note) > 0 && eventFit(String(best.text ?? ''), note) >= eventFit(String(leadRow0.text ?? ''), note) - 1) lead = String(best.id)
  const leadRow = rows.find((r) => String(r?.id ?? '') === lead)!
  const leadText = String(leadRow.text ?? '')
  const sameEventIds = new Set(sameAsLead.map((r) => String(r.id)))
  const cands = rows.filter((r) => String(r?.id ?? '') && String(r.id) !== lead && !sameEventIds.has(String(r.id)) && (recent.get(String(r.id)) ?? 0) < restAfter)
    .map((r) => {
      const text = String(r.text ?? '')
      // The same story told twice (a rambling duplicate, or the same event in other words) is not a second story.
      if (overlap(text, leadText) >= 0.6 || sameEvent(text, leadText, common)) return null
      // A SECOND STORY IS A DIFFERENT EVENT THAT FITS THE REQUEST (owner, 10 Dec). It used to be chosen for sharing the lead's
      // event words, which picked the same event told again; now it must fit the request itself, or be about the same product.
      const byProduct = productLinked(r, opts.product) && productLinked(leadRow, opts.product)
      const byEvent = eventFit(text, note) >= 2
      if (!byProduct && !byEvent) return null
      return { id: String(r.id), link: (byEvent ? 'event' : 'product') as 'event' | 'product', score: eventFit(text, note) * 2, used: recent.get(String(r.id)) ?? 0 }
    }).filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.used - b.used || b.score - a.score || a.id.localeCompare(b.id))
  const support = cands[0] ?? null
  return { lead, support: support?.id ?? null, link: support?.link ?? null, others: ids.filter((id) => id !== lead && id !== support?.id) }
}

// ── HER STRONGEST STORY FIRST (owner, 11 Dec: "pick the best story, not the first one") ──
//
// Among her saved stories that FIT the request (the event fit in `chooseStory` still decides what is on topic), the
// lead is the one that is best to tell: a moment with feeling, a turn, and a result. A rambling spoken telling ("um",
// "no wait", "so yeah") of the same event loses to a clean one. Pure and deterministic: no model call, no I/O, so the
// question step and the writer agree on the same story.
//
// Nothing here adds or changes a word of hers. It only orders stories.

const SS_WORD = (t: string) => String(t ?? '').toLowerCase().replace(/[’]/g, "'")

/** A reaction or a feeling: what makes a moment land (hers, a customer's, a friend's). */
const SS_EMOTION = /\b(?:swell\w*|flar\w*|peel\w*|sting\w*|burn\w*|itch\w*|red by|cried|cry\w*|tears?|panic\w*|scar\w*|terrif\w*|nervous|embarrass\w*|asham\w*|proud|stubborn\w*|furious|angry|annoy\w*|frustrat\w*|hate[ds]?|loved?|laugh\w*|shock\w*|surpris\w*|gutted|devastat\w*|heartbr\w*|smoke alarm|glued|weld\w*|crack\w*|separat\w*|pilled|tangled|crater|ruin\w*|disaster|threw out|thrown out|binned|lost (?:a|about|the|my|our|whole)\b|refunded|wrong|mistake|worst|tight and squeaky|cardboard|flat|stale|almost quit|quit|gave up|broke(?:n)?\b|failed|fail\w*|cancel\w*|kept answering|by hand|watched|while she watched)/g
/** A turn: the moment things changed, or what she does differently since. */
const SS_TURN = /\b(?:until|then\b|but\b|so i\b|so we\b|now i\b|now we\b|now i'm|since then|that was the day|after that|after,|it turned out|turned out|instead|realis\w*|realiz\w*|learn(?:ed|t)\b|taught me|started again|changed|switched|stopped|went back|i thought\b[^.]*\.\s*it was|that is where|that's where|which is how|before (?:we|i)\b[^.]*\. after\b)/g
/** A result: an outcome she can point to (a count, a sale, a sign-up, a fix, what she does every time now). */
const SS_RESULT = /\b(?:sold out|sold\b|signed up|bought|ordered|halved|doubled|fixed|cancel\w*|came right|got it right|every (?:scarf|jar|batch|label|mug|tin|step|email|order|foot|time)\b|now i (?:only|always|never|wait|write|tell|explain|wash|check|fix|use)\b|now we\b|from then on|ever since|for good|that afternoon|in the first hour|within (?:the|a|an) (?:hour|day|week|month)|by (?:ten|lunchtime|noon|morning|evening)|overnight)/g
const SS_NUMBER = /\b(?:\d+(?:[.,]\d+)?%?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|hundred|thousand|half|twice|first)\b/g
/** Spoken disfluency in a raw telling. Each one is a point against it (the clean telling of the same event wins). */
const SS_RAMBLE = /\b(?:um+|uh+|erm+|no wait|so yeah|you know|i mean|like,|, like\b|well,|kind of|sort of)\b/g

const ssCount = (re: RegExp, t: string) => { re.lastIndex = 0; return (t.match(re) ?? []).length }

export type StoryStrength = {
  /** 0–2: a reaction or feeling in the moment. */
  emotion: number
  /** 0–2: a turn (until / then / so I / now I / that was the day). */
  turn: number
  /** 0–2: a result she can point to. */
  result: number
  /** 0–1: a concrete number or time. */
  concrete: number
  /** 0–2: spoken disfluency and clipped lines, subtracted. */
  ramble: number
  /** emotion + turn + result + concrete − ramble. Higher is stronger. */
  score: number
}

/** How strong one of her stories is to lead with. Opinions and rules score low by nature (no moment, no turn). */
export function storyStrength(text: unknown): StoryStrength {
  const t = SS_WORD(String(text ?? ''))
  const emotion = Math.min(2, ssCount(SS_EMOTION, t))
  const turn = Math.min(2, ssCount(SS_TURN, t))
  const result = Math.min(2, ssCount(SS_RESULT, t))
  const concrete = ssCount(SS_NUMBER, t) > 0 ? 1 : 0
  // A clipped telling ("Look. … Fixed it live.") loses its short lines at the check, so it counts against the story too.
  const clipped = t.split(/[.!?]+/).map((x) => x.trim()).filter((x) => x && x.split(/\s+/).length <= 3).length
  const ramble = Math.min(2, (ssCount(SS_RAMBLE, t) + clipped) * 0.5)
  return { emotion, turn, result, concrete, ramble, score: emotion + turn + result + concrete - ramble }
}

/**
 * Strength may decide only among stories that fit about as well as the best: within one point and, once the best fit
 * is 3 or more, at least three quarters of it. A story that only half fits never wins on drama alone ("what I thought
 * weaving would be like" keeps the story that says exactly that). The wider one-point window still rotates a story she
 * used recently (chooseStory).
 */
export function competesOnFit(fit: number, best: number): boolean {
  if (fit <= 0 || fit < best - 1) return false
  return best < 3 || fit >= best * 0.75
}

/** Capitalised names in the request ("Calm Cream", "Tide Mug"): the stories that name them compete first. */
export function namesInRequest(note: unknown): string[] {
  const words = String(note ?? '').match(/\b[A-Z][a-zA-Z'’-]+\b/g) ?? []
  return [...new Set(words.filter((w, i) => !(i === 0 && /^(?:I|My|Our|The|A|An|How|Why|What|Use|Copy|Follow|Remix)$/.test(w))).map((w) => w.toLowerCase()))]
}
/** True when the story names every capitalised name of the request. */
export function namesWhatRequestNames(story: unknown, names: readonly string[]): boolean {
  if (!names.length) return false
  const t = String(story ?? '').toLowerCase()
  return names.every((n) => new RegExp(`\\b${n.replace(/[^a-z0-9]/g, '.')}`).test(t))
}

/** Sort comparator: the stronger story first (score, then feeling, result, turn). 0 when equal. */
export function strongerStory(a: unknown, b: unknown): number {
  const x = storyStrength(a), y = storyStrength(b)
  return y.score - x.score || y.emotion - x.emotion || y.result - x.result || y.turn - x.turn
}

/**
 * `chooseStory` with her strongest story first: the same event fit and recent-use rotation, and among stories that fit
 * about as well, the moment with a feeling, a turn and a result leads. A request that names something ("Calm Cream
 * launch") is led by a story that names it. Her list, rule or opinion keeps its fit order. Off (plain `chooseStory`)
 * for a list request.
 */
export function chooseStrongStory(rows: ReadonlyArray<{ id?: unknown; text?: unknown; kind?: unknown }>, note: string, recent: ReadonlyMap<string, number> = new Map(), opts: { strength?: boolean } = {}): { id: string; fit: number } | null {
  if (opts.strength === false) return chooseStory(rows, note, recent)
  const scored = rows.map((r) => ({ id: String(r?.id ?? ''), fit: eventFit(String(r?.text ?? ''), note) })).filter((x) => x.id && x.fit > 0)
  if (!scored.length) return null
  const best = Math.max(...scored.map((x) => x.fit))
  const textOf = new Map(rows.map((r) => [String(r?.id ?? ''), String(r?.text ?? '')]))
  // Strength ranks moments only: her list, rule or opinion that fits is never out-ranked by drama.
  const moment = new Set(rows.filter((r) => !/framework|opinion|rule|list|belief/i.test(String(r?.kind ?? ''))).map((r) => String(r?.id ?? '')))
  const strength = (a: string, b: string) => (moment.has(a) && moment.has(b) ? strongerStory(textOf.get(a), textOf.get(b)) : 0)
  const near = scored.filter((x) => x.fit >= best - 1)
  const names = namesInRequest(note)
  const named = near.filter((x) => namesWhatRequestNames(textOf.get(x.id), names))
  const pool = named.length ? named : near
  const close = (x: { fit: number }) => (competesOnFit(x.fit, best) ? 0 : 1)
  pool.sort((a, b) => ((recent.get(a.id) ?? 0) > 0 ? 1 : 0) - ((recent.get(b.id) ?? 0) > 0 ? 1 : 0) || close(a) - close(b) || strength(a.id, b.id) || b.fit - a.fit || (recent.get(a.id) ?? 0) - (recent.get(b.id) ?? 0) || a.id.localeCompare(b.id))
  return pool[0]!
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
  | { action: 'ask'; tier: 'deepen' | 'gaps' | 'first_story'; story: string | null; questions: FoQuestion[]; /** QE v2 (design 2): blocking waits for her answers or her skip; improving is asked once and skippable. */ qe_tier?: 'improving' | 'blocking' }
  | { action: 'write'; story: string | null; from: 'material' | 'product_facts'; /** Written from what is known: under the bar, or the request's own gap is still open. */ short?: boolean; /** What was missing, in plain words (the note that goes with a short script). */ missing?: string[]; /** Nothing of hers touches this request: these are her closest true lines. */ off_topic?: boolean }
  | { action: 'stop'; /** Why nothing is written (logged with every stop). */ reason?: StopReason; missing?: string[]; /** QE v2 card stop (3.L): the questions that would let it write, sent as next steps she can answer and try again. */ retry?: FoQuestion[] }
/** Every reason the final writer ends without a script. Only `no_material` (not one true line on file, and no question left) is still returned. */
export type StopReason = 'too_thin_to_ask' | 'request_unanswered' | 'request_unanswered_after_skip' | 'repeat_after_skip' | 'no_material' | 'too_thin' | 'thin_after_check' | 'check_failed'
/** The generic wording the final writer never asks. */
export const GENERIC_QUESTION = /^what is the moment behind\b/i
const quote = (t: string) => `"${t.replace(/\s+/g, ' ').trim().slice(0, 80)}"`
/** The one story question for a creator with no story on file: about this request, its product and its angle. */
export function firstStoryQuestion(req: FoRequest): FoQuestion | null {
  const note0 = String(req.note ?? '').trim()
  // A request with no real words ("mnmnmn") is never quoted back to her: her product names the question, or there is none.
  const note = note0 && hasRealWords(note0) ? note0 : ''
  const subject = note ? quote(note) : req.product?.name ? req.product.name : ''
  if (!subject) return null
  const angle = one(req.angle, 80)
  return {
    key: `mn:fo:story:${foSlug(note || req.product?.name || '')}`, kind: 'story',
    question: `For ${subject}${req.product?.name && note ? ` (${req.product.name})` : ''}: tell one time this really happened in your own work${angle ? `, the one that shows ${quote(angle)}` : ''}. When was it, what went on, and what did you do?`,
  }
}
/** Questions one request may ask in all, over all its rounds (owner, 4 Dec). */
export const FINAL_MAX_QUESTIONS = 3
/** At or over this many planned words, with no gap, the material is enough: the script is written with no question. */
export const FINAL_ENOUGH_WORDS = 70
/** The order story pieces are asked in (owner, 3 Dec): when, who, number, result, lesson, feeling, what happened next. */
// The payoff first (quality thread, 10 Dec): result and lesson make the ending; when/who made flat lines (70% of run-5 asks).
export const FINAL_PIECE_ORDER = ['when', 'who', 'number', 'result', 'lesson', 'feeling', 'next'] as const
export type FinalPiece = typeof FINAL_PIECE_ORDER[number]
/** The order a piece of her lead story is asked in: what carries a script first. */
const TEACH_GOAL = /^(?:educate|teach)/i
export const FINAL_PIECE_BY_VALUE: readonly FinalPiece[] = ['result', 'number', 'lesson', 'feeling', 'when', 'who', 'next']
const FINAL_PIECE_ASK: Record<FinalPiece, string> = {
  when: 'when did it happen?', who: 'who else was part of it?', number: 'what is the exact number in it (how many, how long, or how much)?',
  result: 'what changed because of it?', lesson: 'what did you learn from it?', feeling: 'how did you feel in that moment?', next: 'what happened next?',
}
/** The piece a saved question key or wording asked for, or null. */
export function pieceOfQuestion(key: unknown, wording: unknown = ''): FinalPiece | null {
  const k = /(?:^|:)mn:fo:piece:[^:]+:([a-z]+)/.exec(String(key ?? ''))?.[1]
  if (k && (FINAL_PIECE_ORDER as readonly string[]).includes(k)) return k as FinalPiece
  const part = askPart(String(wording ?? '')).toLowerCase()
  return FINAL_PIECE_ORDER.find((p) => part && part === FINAL_PIECE_ASK[p]) ?? null
}
/**
 * The one question that deepens a story, for the final writer. What is
 * MISSING is asked first (a piece her story or a saved answer already holds
 * is never asked), in FINAL_PIECE_ORDER, never a piece already asked for this
 * story, and never the piece she was asked last time, whatever the story:
 * the same stem is not asked twice in a row (compare-5: "how did you feel in
 * that moment" was 6 of 7 questions).
 */
export function finalPieceQuestion(story: { id: string; text: string }, ctx: { closedKeys?: readonly string[]; askedKeys?: readonly string[]; askedTexts?: readonly string[]; savedForStory?: readonly string[]; lastPiece?: string | null; goal?: string | null } = {}): FoQuestion | null {
  const known = knownPieces(story.text, ctx.savedForStory ?? [])
  const anchor = storyAnchor(story.text)
  // MOST USEFUL PIECE FIRST (owner, 10 Dec): the result and its number carry a script; when and who rarely do (prod 7 days: 63 of 256 asks were when/who).
  // A TEACH SCRIPT NEEDS HER RULE (Judge, 11 Dec: teach scored 5.7; 5 of 14 told her story and never taught): on teach, the lesson comes first.
  const order = TEACH_GOAL.test(String(ctx.goal ?? '')) ? (['lesson', ...FINAL_PIECE_BY_VALUE.filter((x) => x !== 'lesson')] as FinalPiece[]) : FINAL_PIECE_BY_VALUE
  for (const p of order) {
    if (p !== 'next' && known.has(p as StoryPiece)) continue
    if (p === 'next' && !(STORY_PIECES as readonly string[]).every((x) => known.has(x as StoryPiece))) continue
    if (ctx.lastPiece && ctx.lastPiece === p) continue
    const key = p === 'next' ? `mn:fo:piece:${story.id}:next` : pieceKey(story.id, p as StoryPiece)
    if ((ctx.closedKeys ?? []).includes(key) || (ctx.askedKeys ?? []).includes(key)) continue
    const question = `In your story "${anchor}…", ${FINAL_PIECE_ASK[p]}`
    if ((ctx.askedTexts ?? []).some((t) => t.includes(`"${anchor}`) && overlap(askPart(t), askPart(question)) >= 0.8)) continue
    return { key, kind: 'story', question }
  }
  return null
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
  if (q.kind === 'story' && !/^mn:fo:(?:piece|imp):/.test(q.key)) {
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
  /** Reference topic fallback (referenceShape.ts: referenceTopicNote / referenceLead), passed in by the edge so this file needs no new import. */
  referenceFallback?: { topicOf: (note: string) => string; lead: (sel: StorySelection, rows: ReadonlyArray<{ id: string; text: string }>, topic: string) => StorySelection }
  /** CREATE v1 Questions step (owner, 10 Dec: "every [script] should ask 1 to 3 questions"): at least one question is asked. */
  questionsStep?: boolean
  /** C14: the requested format (`requestFormat`), handed to the plan. */
  format?: FinalFormat | null
  /** Her knowledge rows as the edge reads them (stories, facts, opinions, saved answers). */
  knowledgeRows: readonly GapRow[]
  /** Her rows saved with source 'asked' (id, text, source_ref): saved answers, and on some accounts her stories too. */
  savedRows: ReadonlyArray<{ id?: unknown; text?: unknown; source_ref?: unknown }>
  /** question_asks rows for her. */
  history: ReadonlyArray<{ slot_id?: unknown; outcome?: unknown; wording?: unknown; created_at?: unknown }>
  /** Her products (a story of another product never leads a script about one). */
  products?: ReadonlyArray<{ id: string; name: string }>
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
  /** "Skip and write now", or a non-answer to a question of this request. */
  skip?: boolean
  answeredHere?: boolean
  /** Questions this request has already been asked (answered or skipped), over all its rounds. */
  askedHere?: number
  regenerate?: boolean
  /** Ledger ids of the answers given in this request. */
  answerIds?: readonly string[]
  /** Spoken lines of her last scripts (up to 5). */
  recentLines?: readonly string[]
  /** Sold out, or a review with no commercial tie: no call to action is planned (counted here as it is at the writing call). */
  noOffer?: boolean
  /** Her own CTA for this video (BeatPlanOpts.herCta). Given, a leads script is never asked for its next step. */
  herCta?: string | null
  /** She has CTAs of her own on file (scan + her confirm), even when she chose "No ask" here: never asked for a next step. */
  hasCtas?: boolean
  /** QE v2 (final path, QUESTION_ENGINE_V2 not off): the request picture, the objective rule and the nag guard. Absent, nothing changes. */
  qe?: QeStepInput
  /** Owner, 8 Dec: the length floor of the requested length (finalFloorWords). Given, the plan is FILLED from her own lines
   *  before any question, and checked (off-request, reused story, too thin, under the floor) BEFORE the writing call. */
  floor?: number
  /** Spoken lines of her last 3 scripts: never used to fill. */
  usedLately?: readonly string[]
  /** Stories that led her last 3 scripts: never used to fill, and a plan led by one is asked about before writing. */
  leads3?: ReadonlySet<string>
  /** The reference read (beats, hook promise, format), loaded before the plan. */
  reference?: PlanReference | null
}
export interface GapStepResult {
  sel: StorySelection; plan: FinalPlan; flow: FlowState
  /** The reference topic the plan was built on, when the topic fallback picked the lead (else absent). */
  planNote?: string
  /** Saved answer or story-like fact → the story it belongs to. */
  storyOf: Map<string, string>
  /** Words of the plan, counted ONCE, after every cutting rule (product tag, topic fit, repeats). */
  planWords: number
  /** Spoken sentences of that plan. */
  planSentences: number
  lead: { id: string; text: string } | null
  /** THE plan: the writing call is given this one. */
  beatPlan: BeatPlan
  /** The repeat check gave way (no question was left, and the plan was under the bar without her recent lines). */
  allowRepeats: boolean
  /** The request's own gap that is still open (what the request needs and her material lacks), or null. */
  gap: RequestNeed | null
  /** Questions this request may still ask after this step. */
  questionsLeft: number
  /** QE v2: the one picture of this request (design 5), for the outside picker and the writer. */
  picture?: RequestPicture
  /** The fill step (floor given): plan words before and after her own fitting lines were added. */
  fill?: { before: number; after: number; added: number }
  /** The plan check (floor given): why the plan was asked about before writing, or null. */
  check?: FinalAskReason | null
}
/** A second, clearer wording of the request's own question, asked once when her first answer did not answer it. */
export function requestReask(req: FoRequest, need: RequestNeed): FoQuestion | null {
  const note = String(req.note ?? '').replace(/\s+/g, ' ').trim()
  if (!note) return null
  const key = `mn:fo:request:${foSlug(note)}:again`
  const topic = quote(note.replace(/\?+$/, ''))
  switch (need.kind) {
    case 'news': return { key, kind: 'opinion', question: `One more try on ${topic}: name the one thing that is new or changed, and when it changed. A fact, not a view. If nothing changed, skip.` }
    case 'question': return { key, kind: req.product ? 'product_fact' : 'opinion', quick: ['Yes', 'No'], question: `One more try on ${topic}: your last answer was about something else. Yes or no, and one line on why?` }
    case 'list': return { key, kind: 'steps', question: `One more try on ${topic}: name two or three ${need.what} of your own, one short line each.` }
    case 'compare': return { key, kind: 'opinion', question: `One more try on ${topic}: one line on each side (${need.what}), in your own words.` }
    case 'belief': return { key, kind: 'opinion', question: `One more try on ${topic}: what do you believe about it, in one or two lines?` }
    case 'how_to': return { key, kind: 'steps', question: `One more try on ${topic}: your own first step, second step and third step.` }
  }
}
/** What the request still lacks, in plain words (the note with a short script, and the stop message). */
export function gapNote(req: FoRequest, need: RequestNeed): string {
  const topic = quote(String(req.note ?? '').replace(/\?+$/, ''))
  switch (need.kind) {
    case 'news': return `Your request ${topic} is about something recent, and nothing of yours says what changed.`
    case 'question': return `Your request asks ${topic}, and nothing of yours answers it.`
    case 'list': return `Your request ${topic} is a list of ${need.what}, and Twin has fewer than two of yours.`
    case 'compare': return `Your request ${topic} compares ${need.what}, and nothing of yours speaks of both.`
    case 'belief': return `Your request ${topic} is about a belief, and nothing of yours says what you think of it.`
    case 'how_to': return `Your request ${topic} asks how, and Twin has no steps of yours for it.`
  }
}
/**
 * THE WHOLE QUESTION STEP OF THE FINAL WRITER (owner, 4 Dec: plan once, ask
 * well, never a dead end). The edge calls only this.
 *
 * 1. The stories are chosen and THE PLAN is built, with every cutting rule
 *    applied (product tag, topic fit, repeats). Its words and sentences are
 *    counted once. Nothing cuts after this.
 * 2. The request is classified and compared with her material: what it needs
 *    and she has not said is the GAP.
 * 3. A question is asked when a gap is open or the count is under the bar
 *    (40 words and 3 sentences), and, on the first round only, when the plan
 *    is thin (under 70 words). One gap: 1 question. Thin or under the bar: 2.
 *    Nothing of her own for this request: up to 3. Never more than 3 per
 *    request over all rounds, never one already asked, never one her material
 *    answers.
 * 4. No question left (3 used, skipped, or none possible): the repeat check
 *    gives way, and the script is written from what is known, with a note of
 *    what was missing when it is short. Only a creator with not one true line
 *    on file gets no script.
 */
export function finalGapStep(i: GapStepInput): GapStepResult {
  const excluded = i.excludedIds ?? new Set<string>()
  // AN ANSWER IS NEVER A STORY OF ITS OWN (the 12, request 136: her answer to "tell more" was picked as the lead and opened the script, before the story it is about).
  const answerRowIds = new Set(i.savedRows.filter((r) => /^asked:mn:fo:(?:piece|request):/.test(String(r.source_ref ?? ''))).map((r) => String(r.id ?? '')).filter(Boolean))
  // A story she told when asked for one IS a story of hers from then on: it can lead a later script, so the same story does not lead every time.
  const toldStoryIds = new Set(i.savedRows.filter((r) => /^asked:mn:fo:(?:story|product):/.test(String(r.source_ref ?? ''))).map((r) => String(r.id ?? '')).filter(Boolean))
  const aStoryKind = [...i.storyKinds][0]
  const rows = storyRowsOf(i.knowledgeRows.filter((k) => k.basis !== 'inferred' && k.kind !== 'covered' && k.sensitive !== true && !k.creator_excluded_at && !excluded.has(String(k.id ?? '')) && !answerRowIds.has(String(k.id ?? ''))).map((k) => (aStoryKind && toldStoryIds.has(String(k.id ?? '')) ? { ...k, kind: aStoryKind } : k)), i.storyKinds)
    .map((k) => ({ id: k.id, kind: k.kind, text: k.text, product_id: k.product_entity_id }))
  const note = String(i.req.note ?? '')
  // A story she told in answer led the script it was told for under its answer's id; by its saved row it would look fresh and lead the next one too.
  // A told story whose opening sentence one of her last scripts said counts as having led.
  const saidLately = recentSaid(i.recentLines ?? [])
  const recentLeads = new Map(i.recentLeads ?? [])
  // (12b, requests 30 and 63: the scarf story told for one request opened the next one too.) Any saved answer that stands as a story counts.
  const savedIds = new Set(i.savedRows.filter((r) => String(r.source_ref ?? '').startsWith('asked:')).map((r) => String(r.id ?? '')).filter(Boolean))
  for (const r of rows) if ((toldStoryIds.has(String(r.id)) || savedIds.has(String(r.id))) && !recentLeads.has(String(r.id)) && saidLately(String(r.text ?? '').split(SENT)[0] ?? '')) recentLeads.set(String(r.id), Math.max(1, ...recentLeads.values()))
  const selOpts = { recent: i.recent, recentLeads, product: i.req.product, products: i.products, restAfter: i.restAfter, tagOf: productTagger(i.items, i.products ?? []) }
  let sel = selectStories(rows, note, selOpts)
  // REFERENCE TOPIC FALLBACK (Mirror, PR 1519): a reference request whose note is mostly format words ("this format for
  // my skincare routine") finds no lead by the word match. Then the topic alone picks her story that touches it most;
  // still none → she is asked as before. Only in that case does the plan read the topic instead of the whole note.
  let planNote = note
  if (i.reference && i.referenceFallback && !sel.lead) {
    const topic = i.referenceFallback ? i.referenceFallback.topicOf(note) : ''
    if (topic && topic !== note) {
      const s2 = i.referenceFallback!.lead(selectStories(rows, topic, selOpts), rows.map((r) => ({ id: String(r.id ?? ''), text: String(r.text ?? '') })), topic)
      if (s2.lead) { sel = s2; planNote = topic }
    }
  }
  const storyOf = new Map<string, string>()
  const savedByStory = new Map<string, string[]>()
  const thisRequest = foSlug(note)
  const requestAnswerTexts: string[] = []
  for (const r of i.savedRows) {
    // An answer to one request's own question belongs to that request only
    // (compare-5: the answer to the microwave question, "$46 per bowl", was
    // said in two other scripts).
    const rq = /^asked:mn:fo:request:([^:]+)/.exec(String(r.source_ref ?? ''))
    if (rq) { if (r.id) storyOf.set(String(r.id), `request:${rq[1]!}`); if (rq[1] === thisRequest) requestAnswerTexts.push(String(r.text ?? '')); continue }
    const m = /^asked:mn:fo:piece:([^:]+):/.exec(String(r.source_ref ?? ''))
    if (!m) continue
    savedByStory.set(m[1]!, [...(savedByStory.get(m[1]!) ?? []), String(r.text ?? '')])
    if (r.id) storyOf.set(String(r.id), m[1]!)
  }
  // A story filed as a general fact is a story of its own.
  for (const r of rows) if (!i.storyKinds.has(String(r.kind ?? ''))) storyOf.set(String(r.id), String(r.id))
  const leadRow = rows.find((r) => String(r.id) === sel.lead)
  const lead = leadRow ? { id: String(leadRow.id), text: String(leadRow.text ?? '') } : null
  // Saved ANSWERS only: a row saved under a question key. Her stories are not answers to anything.
  const savedAnswers = i.savedRows.filter((r) => String(r.source_ref ?? '').startsWith('asked:')).map((r) => String(r.text ?? ''))
  const flow: FlowState = i.skip ? 'skipped' : i.answeredHere ? 'answered' : i.regenerate ? 'regenerate' : 'first_build'
  const names = [...new Set([...(i.products ?? []).map((p) => p.name), ...(i.req.product?.name ? [i.req.product.name] : [])])]
  // ── THE GAP: what the request needs and her material does not hold. Her
  // answer closes it only when it is an answer OF THAT KIND (a view is not
  // news; a dishwasher line does not answer a microwave question).
  const isReqItem = (it: WriterItem) => new RegExp(`(?:^|:)mn:fo:request:${thisRequest}(?:$|:)`).test(it.id)
  const reqTexts = [...i.items.filter((it) => it.layer === 'fact' && isReqItem(it)).map((it) => it.text), ...requestAnswerTexts]
  const answered = reqTexts.some((t) => answerFitsRequest(note, t, names))
  const need = requestNeed(note, i.items.filter((it) => !isReqItem(it)), names)
  const gap = need && !answered ? need : null
  // ── THE PLAN, ONCE: the same plan the writing call is given.
  const budget = i.budget ?? { words: 140, min: 119, max: 154 }
  const build = (allowRepeats: boolean, anyTopic = false) => buildBeatPlan(i.items, { format: i.format ?? i.reference?.format ?? null, reference: i.reference ?? null, sel, storyOf, note: planNote, product: i.req.product ?? (anyTopic && (i.products ?? []).length === 1 ? i.products![0]! : null), products: i.products, goal: i.req.goal ?? null, recentLines: i.recentLines, answerIds: i.answerIds, budget, noOffer: i.noOffer, herCta: i.herCta, allowRepeats, anyTopic })
  // THE ONE COUNT: the plan as it will be said (after the finish step names the product once), so no later step can make it shorter.
  const countOf = (p: BeatPlan) => finalScriptThin(finishScript(scriptFromPlan(p), p, { productName: (i.products ?? []).find((x) => x.id === (p.product ?? i.req.product?.id))?.name ?? null, note, productNames: names }).beats)
  // FILL BEFORE ASKING (owner, 8 Dec): under the floor, more of her own lines that fit the request go in first.
  // NO FILL (owner, 10 Dec): a plan under the floor is ASKED about, never padded with more of her lines (`fillPlan` stays for the record only).
  const fillTo = (p: BeatPlan) => ({ plan: p, added: 0 })
  let beatPlan = build(false)
  const wordsBefore = i.floor ? countOf(beatPlan).words : 0
  const filled0 = fillTo(beatPlan)
  // The fill is kept only when the plan, as it will be said (after the finish step), is longer for it.
  const filled = filled0.added && countOf(filled0.plan).words > wordsBefore ? filled0 : { plan: beatPlan, added: 0 }
  beatPlan = filled.plan
  let count = countOf(beatPlan)
  const fill = i.floor ? { before: wordsBefore, after: count.words, added: filled.added } : undefined
  const own = beatPlan.beats.filter((b) => b.role !== 'product' && b.role !== 'cta')
  const under = count.thin
  const thin = !under && count.words < FINAL_ENOUGH_WORDS
  // THIN = ASK (owner, 10 Dec): a plan with no story of hers to lead it is asked about first (one real moment for this request).
  const noLead = !beatPlan.lead && !beatPlan.beats.some((b) => b.role === 'lead' || b.role === 'support')
  // ── THE QUESTIONS, most important first.
  const askedHere = i.askedHere ?? (i.answeredHere ? 1 : 0)
  const left = i.skip ? 0 : Math.max(0, FINAL_MAX_QUESTIONS - askedHere)
  const asked = new Set([...i.closedKeys, ...i.history.map((r) => String(r.slot_id ?? '')).filter(Boolean)])
  // A wording counts as asked before only for this same request: two requests share a template's words, and the keys already carry the request.
  const noteKey = String(i.req.note ?? '').trim().slice(0, 80)
  const ctx = { closedKeys: i.closedKeys, savedAnswers, askedKeys: [...asked], askedTexts: i.history.map((r) => String(r.wording ?? '')).filter((t) => t.length > 3 && (!noteKey || t.includes(noteKey))) }
  const storyTexts = rows.map((r) => String(r.text ?? ''))
  const qs: FoQuestion[] = []
  // TWO QUESTIONS THAT ASK FOR THE SAME THING ARE ONE (the 12, request 63: "your own steps, in order" and "the exact steps you follow, in order" were both asked).
  const askedAsks = new Set([...asked].filter((k) => k.split(':').includes(thisRequest)).map((k) => askOf({ key: k, kind: '' }, note)).filter(Boolean))
  const sameAsk = (q: FoQuestion) => { const a = askOf(q, note); return !!a && (askedAsks.has(a) || qs.some((x) => askOf(x, note) === a)) }
  const push = (q: FoQuestion | null, st: readonly string[] = []) => { if (q && !asked.has(q.key) && !qs.some((x) => x.key === q.key) && !sameAsk(q) && allowed(q, i.req, ctx, st)) qs.push(q) }
  // THE MOMENT THE REQUEST NAMES ("almost quit", "launch", "first customer"), when nothing of hers tells it: asked for first (owner, 10 Dec).
  const momentMissing = !!beatPlan.momentMissing
  if (momentMissing) push(requestMomentQuestion(i.req))
  if (gap) {
    const first = requestNeedQuestion(i.req, gap)
    if (first && !asked.has(first.key)) push(first)
    else { const again = requestReask(i.req, gap); if (again && !asked.has(again.key) && !GENERIC_QUESTION.test(again.question)) qs.push(again) }
  }
  // THE SAME STORY WOULD LEAD AGAIN (the 12: a creator with one story opened two scripts on it). When this story led one of her
  // last scripts and the plan holds no view or fact of hers that could open instead, she is asked for another story for this request.
  const leadAgain = !!lead && (recentLeads.get(lead.id) ?? 0) > 0 && !beatPlan.beats.some((b) => (b.role === 'fact' || b.role === 'opinion') && canOpen(b.text) && !saidLately(b.text))
  if (leadAgain) { const before = qs.length; push(firstStoryQuestion(i.req), []); if (qs.length === before && i.req.product) push(productMomentQuestion(i.req)) }
  if (under || thin) {
    if (lead) {
      push(finalPieceQuestion(lead, { ...ctx, savedForStory: savedByStory.get(lead.id) ?? [], lastPiece: lastPieceAsked(i.history), goal: i.req.goal ?? null }))
      if (under) push({ key: `mn:fo:piece:${lead.id}:more`, kind: 'story', question: `In your story "${storyAnchor(lead.text)}…", tell more of it: what led up to it, what you did, and how it ended.` })
    } else {
      // A story or fact THIS request needs comes first.
      push(i.req.product ? productMomentQuestion(i.req) : null)
      push(firstStoryQuestion(i.req), storyTexts)
    }
    const rel = relevantItems(i.req, i.items, i.ledger ?? []).filter((it) => it.id !== 'note' && !it.profile)
    const opinions = i.items.filter((it) => !!it.opinion && overlap(it.text, `${note} ${i.req.angle ?? ''}`) > 0)
    // TEACH = HER METHOD (Judge, 11 Dec: 5 of 14 teach scripts told her story and never taught): on teach, her steps are asked first.
    const order = TEACH_GOAL.test(String(i.req.goal ?? '')) ? ['steps', 'product_fact', 'story', 'proof', 'number', 'opinion'] : ['product_fact', 'story', 'proof', 'number', 'steps', 'opinion']
    for (const q of [...needsFor(i.req), ...requestKindQuestions(i.req)].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) if (!coveredBy(q, rel, opinions)) push(q, storyTexts)
  }
  if (noLead && !under && !thin) {
    push(i.req.product ? productMomentQuestion(i.req) : null)
    push(firstStoryQuestion(i.req), storyTexts)
  }
  // TIERS: one gap, 1; thin or under the bar, 2; nothing of her own for this request, up to 3.
  const tierMax = own.length === 0 ? 3 : under || thin || leadAgain ? 2 : 1
  const n = Math.min(left, tierMax, FACTS_ONLY_MAX_QUESTIONS)
  // THIN STORY = ASK AGAIN (owner, 10 Dec, idea 2): after her first answer, a plan still under FINAL_ENOUGH_WORDS whose lead story
  // has neither its result nor a number is asked about once more (within the 3), never padded. Never on skip or regenerate,
  // never under the nag guard or after the objective card, and never when the next piece asked would not be the result or number.
  const leadKnown = lead ? knownPieces(lead.text, savedByStory.get(lead.id) ?? []) : null
  const leadNoPayoff = !!leadKnown && !leadKnown.has('result') && !leadKnown.has('number')
  const payoffAsk = qs.find((q) => /^mn:fo:piece:[^:]+:(?:result|number)$/.test(q.key))
  const thinAgain = thin && leadNoPayoff && !!payoffAsk && askedHere > 0 && !i.skip && !i.regenerate && !i.qe?.nag && !i.qe?.objectiveAskedHere
  if (thinAgain && qs[0] !== payoffAsk) { qs.splice(qs.indexOf(payoffAsk!), 1); qs.unshift(payoffAsk!) }
  let askNow = !!qs.length && n > 0 && !!(gap || under || momentMissing || thinAgain || ((thin || leadAgain || noLead) && askedHere === 0 && !i.regenerate))
  let nAsk = n
  // ── QE v2 (design 2, 3 and 4). Blocking: no lead story and under PRODUCT_ASK_UNDER words, up to 3 (story → result → the mode's
  // core slot); a skip writes from what is known with a note (the Phase 2 rule), never the stop screen. Improving: 1 or 2, asked
  // on the first round only, never under the nag guard. Neither when the objective card was on screen.
  const qeTier = i.qe ? questionTier({ lead: !!lead, planWords: count.words }) : null
  const picture = i.qe ? requestPicture({ ...i.qe.request, lead, herTexts: [...i.items.filter((it) => !it.profile && it.id !== 'note' && it.origin !== 'product_fact' && it.origin !== 'offer').map((it) => it.text), ...savedAnswers] }) : undefined
  const base = { sel, flow, storyOf, lead, gap, ...(planNote !== note ? { planNote } : {}), ...(picture ? { picture } : {}), ...(fill ? { fill } : {}) }
  if (i.qe && picture && left > 0) {
    const p = picture
    const seen = [...(i.qe.seen ?? []), ...qs.map((q) => q.question)]
    if (qeTier === 'blocking') {
      // Owner, 10 Dec: only with something of hers to name (a lead story or her product); otherwise the story question above stands alone.
      if (p.lead || p.mode === 'product') for (const k of ['result', QE_MODE_KINDS[p.mode][0]!] as QeKind[]) if (qs.length < FINAL_MAX_QUESTIONS && p.missing.includes(k)) push(qeQuestion(p, k, seen))
      nAsk = Math.min(left, FINAL_MAX_QUESTIONS, FACTS_ONLY_MAX_QUESTIONS)
      askNow = qs.length > 0 && nAsk > 0
    } else {
      const firstRound = askedHere === 0 && !i.regenerate && !i.answeredHere
      if (!askNow && firstRound) {
        for (const q of improvingQuestions(p, { asked, lastKind: lastKindAsked(i.history), seen })) push(q)
        askNow = qs.length > 0
      }
      nAsk = Math.min(nAsk, 2)
      if (i.qe.nag) askNow = false
    }
  }
  // A LEADS SCRIPT NEEDS HER NEXT STEP (coordinator, 10 Dec): with no call to action on file for it, she is asked for one first
  // (the blind grader marked leads scripts with no next step as failing their goal). Her answer is the script's call to action.
  // Owner, 13 Dec: asked ONLY when she has no CTA of her own (the scan found none and she typed none); her answer joins her CTAs.
  if (/\blead/i.test(String(i.req.goal ?? '')) && !beatPlan.beats.some((b) => b.role === 'cta') && !i.hasCtas && i.herCta === undefined && left > 0 && askedHere === 0 && !i.regenerate && !i.answeredHere && !i.skip && !i.qe?.nag && !i.qe?.objectiveAskedHere) {
    const q = leadsNextStepQuestion(i.req)
    if (!asked.has(q.key) && !qs.some((x) => x.key === q.key)) { qs.unshift(q); askNow = true; nAsk = Math.max(1, Math.min(Math.max(nAsk, 1), left, FINAL_MAX_QUESTIONS)) }
  }
  // CHECK THE PLAN, NOT THE SCRIPT (owner, 8 Dec): the checks the after-check ran on the written script (off-request, a
  // story one of her last 3 scripts led on, too thin, under the floor after the fill) run here, on the plan, before the
  // writing call. A question asked here costs no paid call and no refund. The after-check stays only as a safety net.
  let check: FinalAskReason | null = null
  if (i.floor != null && !askNow && left > 0) {
    check = finalAfterCheckAsk({ words: count.words, thin: count.thin, offRequest: !!beatPlan.unanswered, floor: i.floor, mayAsk: finalMayAsk({ skip: i.skip, askedHere }), leadReused: !!beatPlan.lead && !!i.leads3?.has(beatPlan.lead), repeats: scriptRepeatsRecent(scriptFromPlan(beatPlan), i.recentLines ?? []) })
    const q = check ? finalAfterCheckQuestion(check, i.req, lead, { askedKeys: [...asked, ...askedAsks], picture: picture ?? null, items: i.items, productNames: names, seen: i.qe?.seen }) : null
    if (q && !asked.has(q.key) && !sameAsk(q)) { qs.splice(0, qs.length, q); askNow = true; nAsk = 1 }
    else check = null
  }
  if (i.qe?.objectiveAskedHere) { askNow = false; check = null }
  // 1–3 QUESTIONS, ALWAYS (owner, 10 Dec): on the Questions step of the first round she is asked at least one question,
  // the most useful one for THIS idea that she has not answered: a piece of her lead story, then what the request still
  // lacks, then a story of hers for it. Never more than 3, and she can still skip in the app.
  if (i.questionsStep && !askNow && left > 0 && askedHere === 0 && !i.answeredHere && !i.regenerate) {
    if (!qs.length && lead) push(finalPieceQuestion(lead, { ...ctx, savedForStory: savedByStory.get(lead.id) ?? [], lastPiece: lastPieceAsked(i.history), goal: i.req.goal ?? null }))
    if (!qs.length && picture) for (const q of improvingQuestions(picture, { asked, lastKind: lastKindAsked(i.history), seen: [...(i.qe?.seen ?? [])] })) push(q)
    if (!qs.length) push(i.req.product ? productMomentQuestion(i.req) : null)
    if (!qs.length) push(firstStoryQuestion(i.req), storyTexts)
    if (qs.length) { askNow = true; nAsk = Math.max(1, Math.min(nAsk, left, FINAL_MAX_QUESTIONS)) }
  }
  if (askNow) {
    const tier: 'deepen' | 'gaps' | 'first_story' = /^mn:fo:piece:/.test(qs[0]!.key) ? 'deepen' : /^mn:fo:(?:story|product):/.test(qs[0]!.key) && !gap ? 'first_story' : 'gaps'
    return { ...base, ...(i.floor != null ? { check } : {}), plan: { action: 'ask', tier, story: lead?.id ?? null, questions: qs.slice(0, nAsk), ...(qeTier ? { qe_tier: qeTier } : {}) }, planWords: count.words, planSentences: count.sentences ?? 0, beatPlan, allowRepeats: false, questionsLeft: left - Math.min(nAsk, qs.length) }
  }
  // ── NO QUESTION LEFT: the repeat check gives way before anything is left short.
  let allowRepeats = false
  if (under) {
    const r0 = build(true)
    const rf = fillTo(r0)
    const relaxed = rf.added && countOf(rf.plan).words > countOf(r0).words ? rf.plan : r0
    const c2 = countOf(relaxed)
    if (c2.words > count.words) { beatPlan = relaxed; count = c2; allowRepeats = true }
  }
  const missing: string[] = []
  if (gap) missing.push(gapNote(i.req, gap))
  // A "LATEST UPDATE" WITH NOTHING NEW SAID (compare-8, requests 34 and 36: she was asked what changed, answered with a view, and the script
  // told her old stories as if they were the update). Her stories are not planned for it; only her facts and views that are about it stay.
  // With nothing left, the request stops and says what is missing: no old story stands in for the news.
  const newsOpen = gap?.kind === 'news'
  if (newsOpen) { beatPlan = withoutStories(beatPlan); count = countOf(beatPlan) }
  // NEVER A DEAD END: nothing of hers touches this request. Her truest lines are used, and the note says so.
  // Owner, 10 Dec: her lines that are NOT about the request never stand in for it (the off-topic fallback is gone): she is asked instead.
  const offTopic = false
  if (offTopic) missing.push(`Nothing you have told is about ${quote(note || i.req.product?.name || 'this video')} yet. These are your own closest lines. Tell one real story or fact for it and it will be about that.`)
  else if (count.thin) missing.push(`Only about ${count.words} words of your own fit ${quote(note || i.req.product?.name || 'this video')}. Tell one real story for it, or add a fact, and it will be longer.`)
  const planned = { planWords: count.words, planSentences: count.sentences ?? 0, beatPlan, allowRepeats, questionsLeft: left }
  // THIN = ASK, NEVER WRITE (owner, 10 Dec). Not one true line of hers to say, a plan under the thin bar (40 spoken words, 3
  // sentences), or only a price or the offer left: no script. The stop carries free questions (her answers save like any other).
  const onlyOffer = !beatPlan.beats.some((b) => b.role !== 'cta' && b.role !== 'product') && beatPlan.beats.filter((b) => b.role === 'product').length < 2
  if (!beatPlan.beats.some((b) => b.role !== 'cta') || count.thin || onlyOffer || !!beatPlan.momentMissing) {
    if (beatPlan.momentMissing) missing.push(`Your request asks for ${beatPlan.momentMissing}, and nothing you have told Twin tells it yet. Tell it in your own words and it will be the script.`)
    // QE v2 CARD STOP (3.L): the would-be questions go back with the stop under their real keys, so her answers save like any other.
    // An update request with nothing new said asks what changed, under this request's own key (her answer then closes the gap).
    const momentQ = beatPlan.momentMissing ? requestMomentQuestion(i.req) : null
    if (momentQ && !qs.some((x) => x.key === momentQ.key)) qs.unshift(momentQ)
    const retry = gap?.kind === 'news' ? [{ key: `mn:fo:request:${thisRequest}:what_changed`, kind: 'opinion' as const, question: 'What changed? Tell Twin the one thing that is new since last time.' }] : [...qs]
    if (!retry.length) for (const q of [i.req.product ? productMomentQuestion(i.req) : null, firstStoryQuestion(i.req)]) if (q && !retry.some((x) => x.key === q.key)) retry.push(q)
    return { ...base, ...planned, plan: { action: 'stop', reason: 'no_material', missing, ...(retry.length ? { retry: retry.slice(0, FINAL_MAX_QUESTIONS) } : {}) } }
  }
  // REPEAT CAUGHT AT THE PLAN (live38-4, 10 Dec: 18 of 29 stops were written, paid and only then stopped as repeats). With no
  // question left, a plan that repeats one of her last 3 scripts stops here, free; the after-check stays as the safety net.
  if (!finalMayAsk({ skip: i.skip, askedHere }) && !allowRepeats && scriptRepeatsRecent(scriptFromPlan(beatPlan), i.usedLately ?? [])) {
    const ns = finalNoAskStop({ mayAsk: false, offRequest: false, repeats: true, words: count.words }, note)
    if (ns) return { ...base, ...planned, plan: { action: 'stop', reason: ns.reason, missing: [...missing, ns.missing] } }
  }
  const from = beatPlan.beats.some((b) => b.role !== 'product' && b.role !== 'cta') ? 'material' as const : 'product_facts' as const
  return { ...base, ...planned, plan: { action: 'write', story: beatPlan.lead, from, ...(missing.length ? { short: true, missing, ...(offTopic ? { off_topic: true } : {}) } : {}) } }
}
/** The plan with no story in it (its lead, supporting story and their answers): what is left is her facts, views and the product. */
export function withoutStories(plan: BeatPlan): BeatPlan {
  const beats = plan.beats.filter((b) => b.role === 'cta' || (b.role !== 'lead' && b.role !== 'support' && !b.story)).map((b, i) => ({ ...b, n: i + 1 }))
  return { ...plan, beats, words: beats.reduce((n, b) => n + wc(b.text), 0), lead: null, support: null }
}
/**
 * WHAT A QUESTION ASKS FOR, so two that ask for the same thing in different
 * words count as one: her steps, her view, a story for this request. The
 * request's own question asks for what its kind needs (a how-to: her steps; a
 * belief or a comparison: her view). A question about one piece of one story
 * ("when did it happen?") is only ever itself. '' when it shares with nothing.
 */
export function askOf(q: { key: string; kind?: string }, note: unknown): string {
  const k = String(q.key ?? '')
  if (/^mn:fo:piece:/.test(k)) return ''
  if (/^mn:fo:steps:/.test(k)) return 'steps'
  if (/^mn:fo:opinion:/.test(k)) return 'opinion'
  if (/^mn:fo:story:/.test(k)) return 'story'
  if (/^mn:fo:request:/.test(k)) { const c = classifyRequest(note); return c === 'how_to' ? 'steps' : c === 'belief' || c === 'compare' ? 'opinion' : '' }
  return ''
}
/** A line that can open a script: it stands alone (leans on nothing said before it), and is a whole sentence. */
export function canOpen(line: string): boolean {
  const f = String(line ?? '').split(SENT)[0] ?? ''
  return !!f.trim() && !HOOK_LEANS.test(f) && !LEANS_BACK.test(f) && !clippedLine(f) && subjectAndVerb(f) && !sceneOnly(f)
}
/** The thin bar of the final writer, in spoken words. */
export const FINAL_MIN_WORDS = 40
/** Questions by the KIND of the request, for a creator with too little: her view, and how she does it, each named for this request. */
function requestKindQuestions(req: FoRequest): FoQuestion[] {
  const note = String(req.note ?? '').replace(/\s+/g, ' ').trim()
  // A request with no real words ("mnmnmn") is not an idea of hers to ask about.
  if (!note || !hasRealWords(note)) return []
  const t = foSlug(note), topic = quote(note)
  return [
    { key: `mn:fo:opinion:${t}`, kind: 'opinion', question: `For ${topic}: what is your own view, and what made you think that?` },
    { key: `mn:fo:steps:${t}`, kind: 'steps', question: `For ${topic}: how do you actually do it yourself? Two or three things, in order.` },
  ]
}
/**
 * THE QUESTION WHEN A CHECKED SCRIPT CAME OUT SHORT (never a silent stop). In
 * order: more of the story that leads, one moment with the product, one real
 * story for this request. Never one she was already asked. Null when all were.
 */
export function finalThinQuestion(req: FoRequest, lead: { id: string; text: string } | null, ctx: { askedKeys?: readonly string[] } = {}): FoQuestion | null {
  const asked = new Set(ctx.askedKeys ?? [])
  const out: FoQuestion[] = []
  if (lead) out.push({ key: `mn:fo:piece:${lead.id}:more`, kind: 'story', question: `In your story "${storyAnchor(lead.text)}…", tell more of it: what led up to it, what you did, and how it ended.` })
  const pm = productMomentQuestion(req)
  if (pm) out.push(pm)
  const fs = firstStoryQuestion(req)
  if (fs) out.push(fs)
  return out.find((q) => !asked.has(q.key) && !GENERIC_QUESTION.test(q.question)) ?? null
}
/** A request may still ask: not skipped, and fewer than 3 questions asked in it so far. */
export function finalMayAsk(st: { skip?: boolean; askedHere?: number } = {}): boolean { return !st.skip && (st.askedHere ?? 0) < FINAL_MAX_QUESTIONS }
/**
 * THE SCRIPT FROM THE PLAN'S OWN LINES. When the writing call returns nothing,
 * or a script under the thin bar, and the plan holds real lines, the script
 * is her planned beats, word for word, through the same check and finish.
 */
export function scriptFromPlan(plan: BeatPlan): Array<{ section: string; line: string; source_ids: string[]; layer_tag: string }> {
  return plan.beats.filter((b) => !b.optional).map((b, i) => ({ section: i === 0 ? 'Hook' : b.role === 'cta' ? 'CTA' : b.role === 'lead' || b.role === 'answer' || b.role === 'support' ? 'Story' : 'Payoff', line: b.text, source_ids: [b.source], layer_tag: b.role === 'opinion' ? 'opinion' : 'fact' }))
}
/** The story piece she was asked most recently (by time when the rows carry one, else the last row). */
export function lastPieceAsked(history: ReadonlyArray<{ slot_id?: unknown; wording?: unknown; created_at?: unknown }>): FinalPiece | null {
  let best: { p: FinalPiece; at: string; i: number } | null = null
  history.forEach((r, i) => {
    const p = pieceOfQuestion(r.slot_id, r.wording)
    if (!p) return
    const at = String(r.created_at ?? '')
    if (!best || at > best.at || (at === best.at && i > best.i)) best = { p, at, i }
  })
  return (best as { p: FinalPiece } | null)?.p ?? null
}
/**
 * What to add, exactly, when there is too little to write: the pieces her
 * story does not hold yet (named for that story), then the kinds of material
 * the request has none of. Never a generic "add more".
 */
export function finalNextSteps(req: FoRequest, lead: { text: string } | null, items: readonly WriterItem[], planWords = 0): Array<{ kind: 'story' | 'product_fact' | 'opinion' | 'steps'; suggestion: string; where: { path: string; label: string } }> {
  const create = { ...NEXT_STEP_PLACES.create }
  const out: Array<{ kind: 'story' | 'product_fact' | 'opinion' | 'steps'; suggestion: string; where: { path: string; label: string } }> = []
  const topic = `"${String(req.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || req.product?.name || 'this video'}"`
  const slug = foSlug(String(req.note ?? ''))
  if (!items.some((it) => new RegExp(`(?:^|:)mn:fo:request:${slug}(?:$|:)`).test(it.id))) {
    const list = requestFormatGap(String(req.note ?? ''), items)
    if (requestUnanswered(String(req.note ?? ''), items, req.product?.name ? [req.product.name] : [])) out.push({ kind: req.product ? 'product_fact' : 'opinion', suggestion: `Your request asks ${topic}, and nothing of yours answers it yet. Add the true answer in your own words${req.product?.name ? ` (on the ${req.product.name} page, or as a note)` : ''}.`, where: req.product ? { ...NEXT_STEP_PLACES.products } : create })
    else if (list) out.push({ kind: 'steps', suggestion: `${topic} is a list of ${list.noun}, and Twin has ${list.have ? 'only one' : 'none'} of yours. Add the ${list.noun} you would name, one short line each.`, where: create })
  }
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
    // Her filler that carries no meaning goes at the plan stage (owner, 3 Dec):
    // "mind you", "(kind of) the whole point(, honestly)", "um", "like".
    .replace(/,\s*mind you\s*,\s*(?=[a-z]+ing\b)/gi, ' ')
    .replace(/(^|[.!?]\s+)mind you\s*,\s*/gi, '$1')
    .replace(/,\s*mind you\s*(?=[,.!?]|$)/gi, '')
    .replace(/\bmind you\b,?\s*/gi, '')
    .replace(/,?\s*(?:and\s+)?that(?:'s|’s| is) (?:kind of |sort of |really )?the whole point(?: of [^,.!?]+?)?(?:,? honestly)?(?=[,.!?]|$)/gi, '')
    .replace(/\b(was|is|it's|it’s|just)\s+like,\s+/gi, '$1 ')
    .replace(/,?\s*(?:kind|sort) of the whole point(?:,? honestly)?(?=[,.!?]|$)/gi, '')
    .replace(/(?<=\b(?:and|just|it's|it’s|was|is) )like,?\s+(?!(?:a|an|the|this|that|it|him|her|them|me|us)\b)/gi, '')
    .replace(/\s{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/,\s*,/g, ',').replace(/,([.!?])/g, '$1').replace(/^[\s,]+/, '').trim()
  // A sentence that lost its opening word starts with a capital again.
  t = t.replace(/([.!?]\s+)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase())
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : ''
}
const hasVerb = /\b(?:is|are|was|were|has|have|had|comes?|rinses?|takes?|makes?|gets?|costs?|ships?|sorts?|keeps?|holds?|lasts?|fits?|works?|does|do|can|will)\b/i
const SIZE_VERB = /\b(?:covers|serves|feeds|fills|treats|yields|coats|makes|lasts|fits|holds)\b/i
const SIZE_VERB_FIRST = new RegExp(`^${SIZE_VERB.source}`, 'i')
const FACT_VERB = /^(?:holds|comes|fits|ships|lasts|takes|makes|costs|works|sorts|rinses|turns|keeps|gets|has|is|includes|weighs|measures|runs|uses|lets|gives|saves|drafts|helps|cleans|removes|melts|dries)\b/i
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
  // A value that is a whole sentence of its own ("Every show ends with…", "People worry…; the live show is…") is said as it is.
  if (/^(?:every|each|all|people|most|some|many|you|we|i|it|they|there|this|that|no|nobody|buyers|customers)\b/i.test(v) && wc(v) >= 5 && VERBISH.test(v)) return end(v.charAt(0).toUpperCase() + v.slice(1))
  // A value that already opens on its verb ("holds about 20 oz", "sorts your inbox") only needs its subject.
  if (FACT_VERB.test(v)) return end(`${name} ${low}`)
  // A step is said as she gave it ("Rub on a clean chain…"), never "Quiet Chain Wax is rub on…" (baseline 6 Dec).
  if (f === 'process_step') return end(v.charAt(0).toUpperCase() + v.slice(1))
  if (/^[$€£]\s?\d/.test(v)) return end(`${name} is ${v}`)
  if (/^(?:launch |intro(?:ductory)? |special |sale )?price\b/i.test(v)) return end(`${name} has a ${low}`)
  // Something the product has, not something it is ("14-day free trial", "saved replies for…").
  if (/^(?:(?:a|an)\s+)?\d/i.test(v) && /\b(?:trial|guarantee|warranty|returns?|refund)\b/i.test(v)) return end(`${name} has a ${v.replace(/^(?:a|an)\s+/i, '')}`)
  if (/^[a-z-]+ed\s+[a-z]+s\b/i.test(v) && !/^[a-z-]+ed\s+(?:in|by|from|with|on|at|for|to|and)\b/i.test(v)) return end(`${name} has ${low}`)
  // A size that is already a sentence or a verb is not a container: "comes in a one tin covers about ten chains" (baseline 6 Dec).
  if (f === 'size' && SIZE_VERB_FIRST.test(v)) return end(`${name} ${low}`)
  if (f === 'size' && SIZE_VERB.test(v)) return end(v.charAt(0).toUpperCase() + v.slice(1))
  if (f === 'size') return end(/^(?:about|around|roughly|approximately)\b/i.test(v) || /\b(?:long|wide|tall|high|deep)\b/i.test(v) ? `${name} is ${low}` : `${name} comes in a ${low.replace(/^(?:a|an)\s+/i, '')}`)
  if (/^(?:a|an|the)\s/i.test(v) || /^[a-z-]+(?:ed|en)\b/i.test(v) || !hasVerb.test(v)) return end(`${name} is ${low}`)
  // A whole sentence of its own is said as it is. No colon is ever added.
  return end(v.charAt(0).toUpperCase() + v.slice(1))
}

// ── 4b. TOPIC FIT, RECENT LINES, AND HER ANSWER AS A SENTENCE ──────────────
/** Words of a request that name its format, not its topic ("copy the pacing of this … video"). */
const NOT_TOPIC = new Set('belief myth misconception true latest newest update week month list format structure video style pacing template kind type sort copy follow remix use make rapid quick short this that these those format story stori confession sketch version thing way'.split(' '))
/** The topic words of a request (stemmed): what a line must touch to be about it. */
export function topicWords(note: unknown): string[] {
  return contentOf(String(note ?? '')).filter((w) => w.length >= 3 && !NOT_TOPIC.has(w))
}
/** A request with at least one real topic word: a vowel in it, and not a key-mash ("mnmnmn", "asdasd"). */
export function hasRealWords(note: unknown): boolean {
  return topicWords(note).some((w) => /[aeiouy]/.test(w) && !/^(.{1,3})\1+$/.test(w))
}
/**
 * TOPIC FIT: a line is about the request when it shares a topic word with it.
 * A request that is only a product's name (no topic word beyond the name) is
 * about that product: every line of hers may fit it.
 */
export function fitsTopic(text: unknown, note: unknown, productNames: readonly string[] = []): boolean {
  const names = new Set(productNames.flatMap((n) => tok(n).map(stemW)))
  const all = topicWords(note)
  if (!all.length) return true
  const topic = all.filter((w) => !names.has(w))
  const have = new Set(tok(String(text ?? '')).map(stemW))
  if (!topic.length) return true
  return topic.some((w) => have.has(w))
}
/** Whether one of her recent scripts already said a line (the whole line, or a sentence of it). */
export function recentSaid(recentLines: readonly string[]): (text: string) => boolean {
  const lines = recentLines.map((l) => String(l ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const pool = [...new Set([...lines, ...lines.flatMap((l) => l.split(SENT).map((x) => x.trim()))])].filter((x) => wc(x) >= 4)
  return (text: string) => {
    const t = String(text ?? '').replace(/\s+/g, ' ').trim()
    if (!t || !pool.length) return false
    return pool.some((r) => nearDuplicate(r, t) || (wc(r) >= 5 && wc(t) >= 5 && overlap(r, t) >= 0.7))
  }
}
const ANSWER_FRAME: Record<string, string> = { when: 'That was', who: 'It was', number: 'That was', feeling: 'I felt' }
/**
 * HER ANSWER AS A SENTENCE. A short answer to a story question is often a
 * fragment ("Just me, and a very stuck shelf.", "Last spring, over two
 * weeks."). It is joined into one full sentence by the plainest frame for the
 * piece that was asked ("It was just me, …", "That was last spring, …"). The
 * frame carries no fact, no name and no number; her words are not changed.
 * An answer that is already a sentence stays as she said it.
 */
export function answerSentence(text: string, key: unknown = ''): string {
  const clean = cleanHerText(text)
  if (!clean) return ''
  const parts = clean.split(SENT).map((x) => x.trim()).filter(Boolean)
  // "I now cool every batch slowly…": a line that opens on its subject and runs four words or more is a sentence already.
  // "My partner counted." is short and whole: it opens on its subject and has its verb (compare-7 request 71 shipped "It was my partner counted.").
  const full = (x: string) => (subjectAndVerb(x) && !clippedLine(x)) || (/^(?:I|We|She|He|They|It|You)\b/.test(x) && wc(x) >= 4) || (/^(?:I|We|She|He|They|It|You|My|Our|The|A|An|[A-Z][a-z]+|[A-Z][a-z]+[A-Z][A-Za-z]*)\s/.test(x) && wc(x) >= 3 && subjectAndVerb(x)) || /^(?:I|We|She|He|They|It|You)\s+(?:(?:never|always|just|still|both|all)\s+)?(?:[a-z]+ed|was|were|did|had|have|do|am|is|are|can|could|will|would|know|knew|think|thought|said|told|went|came|saw|made|took|got|left|lost|won|quit|cried|laughed)\b/.test(x)
  if (parts.every(full)) return clean
  const piece = pieceOfQuestion(key) ?? (/\b(?:felt|feeling)\b|^(?:[a-z]+ed|sick|proud|scared|happy|tired|angry|stubborn)\b/i.test(clean) ? 'feeling' : null)
  const lower = (x: string) => (/^(?:I\b|[A-Z][a-z]+ [A-Z]|[A-Z]{2,}|[A-Z][a-z]+[A-Z])/.test(x) && !/^(?:Just|Last|Every|Same|My|Our|The|A|An|One|Two|Three|Week|About|Around|Only|Then|That|This|Late|Early|Almost|Nearly|Over|Under|Maybe|Probably|Mostly)\b/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1))
  const end = (x: string) => (/[.!?]$/.test(x) ? x : `${x}.`)
  // Leading fragments are joined (comma) and framed; full sentences after them stay as they are.
  const firstFull = parts.findIndex(full)
  const frag = (firstFull < 0 ? parts : parts.slice(0, firstFull)).map((x) => x.replace(/[.!?]+$/, ''))
  const rest = firstFull < 0 ? [] : parts.slice(firstFull)
  if (!frag.length) return clean
  let body = frag.map((x, i) => (i === 0 ? x : lower(x))).join(', ')
  if (/^same\b/i.test(body)) body = `the ${lower(body)}`
  const frame = ANSWER_FRAME[piece ?? ''] ?? 'It was'
  const framed = piece === 'when' && /^(?:every|each|always|usually|most)\b/i.test(body) ? `It was ${lower(body)}` : `${frame} ${lower(body)}`
  return [end(framed), ...rest].join(' ')
}

// ── 5. THE BEAT PLAN ───────────────────────────────────────────────────────
export type PlanRole = 'lead' | 'answer' | 'support' | 'fact' | 'opinion' | 'product' | 'cta'
export interface PlanBeat { n: number; role: PlanRole; source: string; ref: string; origin: string; text: string; /** The story this beat belongs to (lead or support), if any. */ story?: string | null; /** Always in the script (lead story and her answers); the rest fill the length. */ must: boolean; /** A list-shaped plan (the reference is a list): this beat's place in the list, from 1. */ item?: number; /** Added by the fill step (her own line that fits the request, to reach the length floor). */ filled?: boolean; /** Quality thread, 10 Dec: her line offered to the writer as a choice (same product scope); said only if it serves the thread, never restored, never counted in the plan's length. */ optional?: boolean }
export interface BeatPlan { /** What the cutting rules left out, counted at the plan (nothing cuts after it). */ cuts?: { repeat: number; off_topic: number; wrong_product: number; rejected_answer: number; fragment?: number }; beats: PlanBeat[]; words: number; budget: { words: number; min: number; max: number }; lead: string | null; support: string | null; /** The product this script is about (its facts, its offer). */ product?: string | null; /** The request asks a question her material does not answer: the script says nothing about it. */ unanswered?: string | null; /** Owner, 8 Dec: the shape the reference read gave the plan (a list reference: a list-shaped plan). */ shape?: 'list' | 'story' | null; /** The promise the reference's hook makes (from the reference read), for the writer. */ hookPromise?: string | null; /** Owner, 10 Dec: "copy the pacing of X": the reference's own moves, in order (its shape, never its facts). */ pacing?: string[] | null; /** Owner, 10 Dec: the moment the request asks for ("almost quit", "launch") that nothing of hers tells. */ momentMissing?: string | null; /** The request's goal (sell, leads, educate, personal_brand, conversations…): its structure and ending. */ goal?: string | null; /** Quality thread, 10 Dec: the writer chose the order (hook first, the story in its own order): the finish keeps it. */ writerOrder?: boolean; /** Owner, 10 Dec: her audience in its own words (corpus, learning loops, Reddit), for the fact-free craft lines only. */ audience?: string[]; /** How the top videos in her niche are built (niche_playbooks, #1455): structure only, never words. */ playbook?: string[] }
const SENT = /(?<=[.!?])\s+/
const wc = (t: string) => String(t ?? '').replace(/\bhttps?:\/\/\S+/g, ' ').split(/\s+/).filter(Boolean).length
/** Her sentences as beats: a fragment under four words joins the sentence before it. */
function sentencesOf(text: string): string[] {
  const out: string[] = []
  // Two full clauses of hers joined by a semicolon are two spoken sentences (her words, nothing added).
  const semi = (x: string): string[] => { const m = /^(.{12,}?);\s+((?:I|We|My|Our|The|It|She|He|They)\b.{12,})$/.exec(x); return m && subjectAndVerb(m[1]!) && subjectAndVerb(m[2]!) ? [`${m[1]!}.`, m[2]!] : [x] }
  for (const s of cleanHerText(text).split(SENT).map((x) => x.trim()).filter(Boolean).flatMap(semi)) {
    if (out.length && (wc(s) < 4 || wc(out[out.length - 1]!) < 4)) out[out.length - 1] = `${out[out.length - 1]} ${s}`
    else out.push(s)
  }
  return out
}
export interface BeatPlanOpts {
  /** Sold out today, or a review with no commercial tie: the plan carries no call to action. */
  noOffer?: boolean
  /** HER OWN CTA for this video (owner, 13 Dec): the one she picked in Create, else her best fit (pickHerCta). It ends
   *  the script when no offer or next-step answer does, said her way for this video. Null: she chose "No ask". */
  herCta?: string | null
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
  /** Her products (a story that names one decides whose facts and offer close the script). */
  products?: ReadonlyArray<{ id: string; name: string }>
  /** The goal of the request. A sell ask (the offer) is planned only for a sell or leads goal with a product picked. */
  goal?: string | null
  /** Spoken lines of her last scripts (up to 5): a fact or opinion said there is not said again. */
  recentLines?: readonly string[]
  /** The repeat check gives way: no question is left and the plan is under the bar without her recent lines. */
  allowRepeats?: boolean
  /** NEVER A DEAD END: no line of hers touches the request and no question is left. Her truest lines are planned anyway (same product rule), and the script carries a note. */
  anyTopic?: boolean
  /** C14: the requested format (mistakes list, things I wish I knew, confession). Her lines that carry it come right after her story. */
  format?: FinalFormat | null
  /** Owner, 8 Dec: the reference read (beats, hook promise, format), loaded BEFORE the plan, so the plan follows the reference's format. */
  reference?: PlanReference | null
}
const TIC = /^(?:in my experience|honestly|mind you|to be fair),\s*/i
/** Her steps for doing something ("To repot a root-bound plant: first …, then …", "When a client pays late: send …", "The first lesson plan: find middle C, …"). */
export function howToLine(text: unknown): boolean {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (/^(?:to|how to|when|if|before|after)\b[^:.!?]{3,90}:\s/i.test(t)) return true
  const m = /^[^:.!?]{3,90}:\s+(.+)$/.exec(t)
  if (m && /\b(?:then|finally|first|next)\b/i.test(m[1]!) && /,/.test(m[1]!)) return true
  return /\bfirst\b[^.!?]*\bthen\b[^.!?]*\b(?:then|finally)\b/i.test(t)
}
/**
 * The content of the script, in order, from her own words. Lead story →
 * her answers for it → supporting story (and its answers) → her facts that
 * fit the request → one fitting opinion → the product's facts → the offer.
 * The lead story and her answers are always in; the rest is added until the
 * word budget is met. Nothing here is written by a model.
 */
export function buildBeatPlan(items0: readonly WriterItem[], opts: BeatPlanOpts): BeatPlan {
  const prods = opts.products?.length ? opts.products : opts.product ? [opts.product] : []
  const prodOfText = (t: string) => prods.find((p) => { const ws = nameWords(p.name); const low = t.toLowerCase(); return ws.length > 0 && ws.every((w) => low.includes(w)) }) ?? null
  // Every fact and story carries its product; one whose product is not this script's is never planned.
  const allowedIds = allowedProducts(opts.product ? (prodOfText(opts.note ?? '') ?? opts.product).id : null, opts.note ?? '', prods)
  // In a script about a product, a line with no product named is still held to the product whose words it uses.
  const items = tagProducts(items0, prods, allowedIds.size > 0)
  const wrongProduct = (it: WriterItem) => !productAllowed(it, allowedIds, prods)
  const note = opts.note ?? ''
  const cuts: { repeat: number; off_topic: number; wrong_product: number; rejected_answer: number; fragment?: number } = { repeat: 0, off_topic: 0, wrong_product: 0, rejected_answer: 0 }
  const names0 = prods.map((p) => p.name)
  // Her answer to THIS request's own question is planned only when it is an answer of the kind the request needs.
  const reqId = new RegExp(`(?:^|:)mn:fo:request:${foSlug(note)}(?:$|:)`)
  const rejected = (it: WriterItem) => reqId.test(it.id) && !answerFitsRequest(note, it.text, names0)
  const usable = (it: WriterItem) => it.layer === 'fact' && !it.profile && it.id !== 'note' && !!it.text.trim() && !metaInstruction(it.text) && !wrongProduct(it) && !rejected(it)
  cuts.wrong_product = items.filter((it) => it.layer === 'fact' && !it.profile && it.id !== 'note' && it.origin !== 'product_fact' && it.origin !== 'offer' && it.origin !== 'urgency' && wrongProduct(it)).length
  cuts.rejected_answer = items.filter((it) => it.layer === 'fact' && rejected(it)).length
  const storyOf = (id: string): string | null => {
    const m = opts.storyOf?.get(id)
    if (m) return m
    const p = /(?:^|:)mn:fo:piece:([^:]+):/.exec(id)
    if (p) return p[1]!
    // An answer to one request's own question belongs to that request only.
    const r = /(?:^|:)mn:fo:request:([^:]+)/.exec(id)
    return r ? `request:${r[1]!}` : null
  }
  const thisRequest = `request:${foSlug(note)}`
  type G = 0 | 1 | 2 | 3 | 4 | 5
  const beats: Array<PlanBeat & { g: G }> = []
  const add = (role: PlanRole, it: WriterItem, text: string, must: boolean, story: string | null = null, g: G = 0) => {
    let t = text.trim()
    // One event, one telling: an item most of whose sentences retell a planned event goes whole; otherwise only its retold sentences go
    // (a new detail of hers, "My partner counted.", stays).
    if (t && role !== 'lead' && role !== 'cta' && role !== 'product') {
      const ss = t.split(SENT).map((x) => x.trim()).filter(Boolean)
      const again = ss.filter((x) => retold(role, x, story))
      if (again.length && again.length * 2 > ss.length) { cuts.repeat++; return }
      if (again.length) { cuts.repeat++; t = ss.filter((x) => !again.includes(x)).join(' ') }
    }
    // NO FRAGMENT IS PLANNED (owner, 10 Dec: "Three summers ago, at my kitchen table."): in a story beat, a sentence with no subject
    // and verb is not planned, so no later step has to cut it (the plan is what is said; a short line's length is judged in the finish).
    // A whole beat of one short sentence (not her lead story, a product line or the offer) is a fragment on its own: not planned.
    if (role !== 'lead' && role !== 'product' && role !== 'cta' && t && t.split(SENT).filter((x) => x.trim()).length === 1 && wc(t) < FINAL_MIN_LINE_WORDS && !/\?\s*$/.test(t)) { cuts.fragment = (cuts.fragment ?? 0) + 1; return }
    if ((role === 'lead' || role === 'support' || role === 'answer') && t) {
      const ss = t.split(SENT).map((x) => x.trim()).filter(Boolean)
      const ok = ss.filter((x) => /\?\s*$/.test(x) || spokenClause(x))
      if (!ok.length) { cuts.fragment = (cuts.fragment ?? 0) + 1; return }
      if (ok.length < ss.length) { cuts.fragment = (cuts.fragment ?? 0) + 1; t = ok.join(' ') }
    }
    // SAID ONCE, BY MEANING (owner, T41): a sentence whose meaning a planned beat already carries ("I wrote the replies." after
    // "We wrote five saved replies and our inbox halved.") is not planned again; a beat left with nothing is not planned. Cut
    // here, at the plan, so the ask-or-write decision sees the real length.
    if (role !== 'cta' && role !== 'lead' && t) {
      const earlier = beats.filter((b) => b.role !== 'cta').flatMap((b) => b.text.split(SENT))
      const sents = t.split(SENT).map((x) => x.trim()).filter(Boolean)
      const fresh = sents.filter((x) => !earlier.some((y) => repeatsMeaning(x, y, names0)))
      if (!fresh.length) { cuts.repeat++; return }
      if (fresh.length < sents.length) { cuts.repeat++; t = fresh.join(' ') }
    }
    // The same thing said twice (word for word, or one line inside another) is one beat.
    if (!t || (role !== 'cta' && beats.some((b) => b.role !== 'cta' && ((overlap(b.text, t) >= 0.8 && Math.abs(wc(b.text) - wc(t)) <= 4) || nearDuplicate(b.text, t))))) return
    // The offer is said exactly as it is on file: no full stop, colon or word added.
    beats.push({ n: 0, role, source: it.id, ref: it.ref, origin: it.origin, text: role === 'cta' || /[.!?]$/.test(t) ? t : `${t}.`, story, must, g })
  }
  const total = () => beats.reduce((n, b) => n + wc(b.text), 0)
  // ONE EVENT, ONE TELLING (owner, 10 Dec): a line that tells an event a planned story of ANOTHER story already tells is not planned.
  const common = eventCommonWords(items.filter((it) => it.layer === 'fact' && !it.profile && (it.origin === 'her_story' || it.origin === 'her_answer')).map((it) => it.text), prods.map((p) => p.name))
  const retold = (role: PlanRole, t: string, story: string | null) => role !== 'cta' && role !== 'lead' && role !== 'product' && (role === 'support' || role === 'answer' || PAST_EVENT.test(t))
    && beats.some((b) => (b.role === 'lead' || b.role === 'support' || b.role === 'answer') && (b.story ?? b.source) !== (story ?? '') && sameEvent(t, b.text, common))
  const answersHere = new Set(opts.answerIds ?? [])
  // A story she just told in answer to the story question leads when no story on file does.
  const storyAnswer = items.find((it) => usable(it) && it.origin === 'her_answer' && /mn:fo:story:/.test(it.id) && (answersHere.has(it.id) || !opts.sel.lead)) ?? (!opts.sel.lead ? items.find((it) => usable(it) && it.origin === 'her_answer' && /(?:^|:)story(?:$|:)/i.test(it.id)) : undefined)
  // A story she told in THIS request (she was asked for another one) leads; the story on file then supports it.
  const toldHere = items.find((it) => usable(it) && it.origin === 'her_answer' && /mn:fo:story:/.test(it.id) && answersHere.has(it.id)) ?? null
  const onFile = items.find((it) => usable(it) && it.id === opts.sel.lead) ?? null
  const lead0 = opts.productFactsOnly ? null : toldHere ?? onFile ?? storyAnswer ?? null
  let sup0 = opts.productFactsOnly ? null : items.find((it) => usable(it) && it.id === opts.sel.support) ?? (toldHere && onFile ? onFile : null)
  // THE PRODUCT THIS SCRIPT IS ABOUT. The request names one: that one. Else the
  // lead story names one (a Calm Cream story closes on the Calm Cream link).
  // Else the request's product. Never "the first product in the list".
  const leadProd = lead0 ? prods.find((p) => p.id === lead0.productId) ?? prodOfText(lead0.text) : null
  // The request's product decides (a story of another product never changes it).
  const about = opts.product ? prodOfText(note) ?? opts.product : null
  const targetId = about?.id ?? null
  const borrowed = (it: WriterItem) => otherProductsLine({ text: it.text, product_id: it.productId }, about, prods)
  // A feeling belongs to the story it was told about: only when that story
  // leads, and never in a script that sells another product.
  const isFeeling = (it: WriterItem) => feelingsOf(it.text).length > 0 || /\b(?:i|we) (?:felt|feel|was feeling|were feeling)\b/i.test(it.text) || (wc(it.text) < 7 && !VERBISH.test(it.text))
  const lead = lead0 && !borrowed(lead0) ? lead0 : null
  // A story a recent script told may be told again (rotation chose it); only the opening must differ.
  let sup = sup0 && !borrowed(sup0) ? sup0 : null
  const leadSellsOther = !!(about && leadProd && leadProd.id !== about.id)
  // An answer belongs to the story it was asked about, whatever kind its saved row has.
  const answersFor = (storyId: string) => items.filter((it) => usable(it) && it.id !== storyId && it.id !== lead?.id && (storyOf(it.id) === storyId || (it.origin === 'her_answer' && answersHere.has(it.id) && !storyOf(it.id) && storyId === lead?.id)))
  if (lead) {
    for (const s of sentencesOf(lead.text)) add('lead', lead, s, true, lead.id, 0)
    for (const a of answersFor(lead.id)) { if ((leadSellsOther && isFeeling(a)) || borrowed(a)) continue; add('answer', a, answerSentence(a.text, a.id), true, lead.id, 0) }
  }
  // An answer she gave for this request is always in the script, story or not.
  if (!opts.productFactsOnly) for (const a of items.filter((it) => usable(it) && it.id !== lead?.id && ((answersHere.has(it.id) && !storyOf(it.id) && it.origin === 'her_answer') || storyOf(it.id) === thisRequest) && !borrowed(it))) add('answer', a, answerSentence(a.text, a.id), true, lead?.id ?? null, 0)
  const addSupport = (st: WriterItem) => {
    for (const s of sentencesOf(st.text)) add('support', st, s, false, st.id, 1)
    for (const a of answersFor(st.id)) if (!isFeeling(a)) add('answer', a, answerSentence(a.text, a.id), false, st.id, 1)
  }
  // TOPIC FIT, TIGHTER, FOR A REQUEST THAT ASKS FOR ONE THING (a comparison, a list, a belief, an update; the 12b: a fertilizer rule and a
  // winter story in a soil comparison, a Friday-admin view in a belief about accountants). There, a second story, a fact or a view of hers
  // is planned only when it is about the request's own words: two of them, not counting a word most of her lines use, or the request's product.
  const strictFit = !opts.anyTopic && ['compare', 'list', 'belief', 'news'].includes(classifyRequest(note))
  const sharpWords = (() => {
    const nm = new Set(prods.flatMap((p) => tok(p.name).map(stemW)))
    const lines = items.filter((it) => it.layer === 'fact' && !it.profile && it.id !== 'note' && it.origin !== 'product_fact' && it.origin !== 'offer')
    const used = new Map<string, number>()
    for (const it of lines) for (const w of new Set(tok(it.text).map(stemW))) used.set(w, (used.get(w) ?? 0) + 1)
    return topicWords(note).filter((w) => !nm.has(w) && !((used.get(w) ?? 0) >= 5 && (used.get(w) ?? 0) >= lines.length * 0.25))
  })()
  const aboutIt = (it: WriterItem, min: number) => { const have = new Set(tok(it.text).map(stemW)); return sharpWords.filter((w) => have.has(w)).length >= min || (!!targetId && (it.productId === targetId || namedProducts(it.text, prods).includes(targetId))) }
  if (strictFit && sup && !aboutIt(sup, 1)) { sup = null; cuts.off_topic++ }
  if (sup) addSupport(sup)
  const chosen = new Set([lead?.id, sup?.id].filter(Boolean) as string[])
  // A story, or anything bound to a story (an answer saved for one): never a free-standing fact in another story's script.
  const isStory = (it: WriterItem) => it.origin === 'her_story' || !!storyOf(it.id) || (it.origin === 'her_answer' && /mn:fo:(?:story|piece):|(?:^|:)story(?:$|:)/i.test(it.id))
  // TOPIC FIT AND NO REPEATS (owner, 4 Dec). A fact or an opinion is planned
  // only when it is about the REQUEST (its own topic words; the lead story's
  // words no longer let an unrelated line in), and never when one of her last
  // five scripts already said it. Nothing is added to fill the length.
  // A line of hers that names the picked product is about a request for that product.
  // A request that is only a product's name (plus its format: "the latest Drip Stake update") is about THAT product:
  // a line fits when it is tagged with or names the product. Her unrelated lines are not filler for it (owner, 4 Dec: no generic filler).
  const nameStems = new Set(prods.flatMap((p) => tok(p.name).map(stemW)))
  const productOnly = !!targetId && topicWords(note).filter((w) => !nameStems.has(w)).length === 0
  // A word most of her own lines use ("plant" for a plant seller) does not make a line about THIS request:
  // how STRONGLY a line fits goes by the request's other words, when it has any (owner, 4 Dec: no generic filler, no fact dump).
  const ownLines = items.filter((it) => it.layer === 'fact' && !it.profile && it.id !== 'note' && it.origin !== 'product_fact' && it.origin !== 'offer')
  const usedBy = new Map<string, number>()
  for (const it of ownLines) for (const w of new Set(tok(it.text).map(stemW))) usedBy.set(w, (usedBy.get(w) ?? 0) + 1)
  const sharp = topicWords(note).filter((w) => !nameStems.has(w) && !((usedBy.get(w) ?? 0) >= 5 && (usedBy.get(w) ?? 0) >= ownLines.length * 0.25))
  // The product a line was SAVED with. A tag guessed from its words keeps another product's line out; it does not make a line about this request.
  const statedProduct = new Map(items0.map((it) => [it.id, it.productId ?? null]))
  const fits = (it: WriterItem) => !!opts.anyTopic || (!productOnly && fitsTopic(it.text, note, prods.map((p) => p.name))) || (!!targetId && ((productOnly ? it.productId === targetId : statedProduct.get(it.id) === targetId) || namedProducts(it.text, prods).includes(targetId)))
  const saidRecent = recentSaid(opts.recentLines ?? [])
  const said = (t: string) => !opts.allowRepeats && saidRecent(t)
  if (!opts.productFactsOnly) {
    // THE LINE THAT ANSWERS THE REQUEST (her balm-versus-cream line, the items
    // of her list, her steps, her view on the belief): always planned, never
    // cut as a repeat or for topic fit (compare-7 requests 45 and 49).
    const answering = requestAnswerer(note, names0)
    const protectedIds = new Set<string>()
    for (const it of items.filter((x) => (usable(x) || (!!x.opinion && !x.profile && !wrongProduct(x) && !metaInstruction(x.text))) && !chosen.has(x.id) && !isStory(x) && x.origin !== 'product_fact' && (!x.productId || x.productId === targetId || allowedIds.has(String(x.productId))) && !borrowed(x) && answering(x)).slice(0, 4)) {
      protectedIds.add(it.id)
      add(it.opinion ? 'opinion' : 'fact', it, cleanHerText(it.text), true, null, 2)
    }
    // Her general facts and frameworks that fit the request (never another story).
    // A HOW-TO LINE IS FOR A HOW-TO (the 12, request 96: a comparison of two soils carried her repotting steps). In a comparison, a list, a belief or an update,
    // her steps for something are planned only when they are the line that answers the request (above).
    const kindOfRequest = classifyRequest(note)
    const stepsOut = (it: WriterItem) => !opts.anyTopic && (kindOfRequest === 'compare' || kindOfRequest === 'list' || kindOfRequest === 'belief' || kindOfRequest === 'news') && howToLine(it.text)
    const factPool = items.filter((it) => usable(it) && !protectedIds.has(it.id) && !it.opinion && !chosen.has(it.id) && !isStory(it) && (it.origin === 'her_fact' || it.origin === 'her_answer') && (!it.productId || it.productId === targetId) && !/^(?:product_slot|tagline)$/i.test(String(it.field ?? '')) && !borrowed(it))
    cuts.off_topic += factPool.filter((it) => fits(it) && stepsOut(it)).length
    cuts.off_topic += factPool.filter((it) => !fits(it)).length
    cuts.repeat += factPool.filter((it) => fits(it) && said(it.text)).length
    const fmt = opts.format ?? opts.reference?.format ?? null
    const facts = factPool.filter((it) => fits(it) && !said(it.text) && !stepsOut(it))
      .sort((a, b) => Number(formatLine(b.text, fmt)) - Number(formatLine(a.text, fmt)) || overlap(b.text, note) - overlap(a.text, note) || a.id.localeCompare(b.id))
    // NO FACT DUMP: a fact that shares two or more of the request's words is about it. Of those that share only one, at most two are told.
    const shared = (t: string) => { const have = new Set(tok(t).map(stemW)); return (sharp.length ? sharp : topicWords(note)).filter((w) => have.has(w)).length }
    // THE BUDGET IS A CEILING, NEVER A TARGET (owner, 10 Dec: the 5.0 live-38 padded every script to about 140 words).
    // A fact is planned only when it is about the request (two of its words, her product, or the format's own line); at most two; never to fill.
    let factsAdded = 0
    for (const f of facts) {
      if (factsAdded >= FINAL_MAX_FACTS) break
      if (total() + wc(f.text) > opts.budget.max) continue
      if (!opts.anyTopic && shared(f.text) < 2 && statedProduct.get(f.id) !== targetId && !formatLine(f.text, fmt)) { cuts.off_topic++; continue }
      const before = beats.length
      add('fact', f, cleanHerText(f.text), false, null, formatLine(f.text, fmt) ? 1 : 2)
      if (beats.length > before) factsAdded++
    }
    // Her stated opinions that fit the request: at most two. Her point comes before the product.
    const opPool = items.filter((it) => it.opinion && !protectedIds.has(it.id) && !it.profile && !borrowed(it) && !wrongProduct(it) && !metaInstruction(it.text))
    cuts.off_topic += opPool.filter((it) => !fits(it)).length
    cuts.repeat += opPool.filter((it) => fits(it) && said(it.text)).length
    cuts.off_topic += opPool.filter((it) => fits(it) && !said(it.text) && strictFit && !aboutIt(it, 2)).length
    // At most ONE opinion of hers, and only one about the request's own words (owner, 10 Dec).
    for (const op of opPool.filter((it) => fits(it) && !said(it.text) && (!strictFit || aboutIt(it, 2)) && (!!opts.anyTopic || shared(it.text) >= 1)).sort((a, b) => overlap(b.text, note) - overlap(a.text, note)).slice(0, beats.some((b) => b.role === 'opinion') ? 0 : 1)) {
      if (total() + wc(op.text) <= opts.budget.max) add('opinion', op, cleanHerText(op.text), false, null, formatLine(op.text, fmt) ? 1 : 2)
    }
  }
  // A SELL ASK needs a product picked and a sell or leads goal (no goal given: the product decides, as before).
  const sellGoal = opts.goal == null || /\b(?:sell|leads?)\b/i.test(String(opts.goal))
  // The script's product: its facts as lines that can be said, the ones that fit first. Only for a sell or leads goal (owner, 10 Dec).
  if (targetId && sellGoal) {
    const pf = items.filter((it) => usable(it) && it.origin === 'product_fact' && it.productId === targetId)
      .sort((a, b) => overlap(b.text, note) - overlap(a.text, note))
    let n = 0
    for (const f of pf) {
      const line = sayableProductFact(f.text, about!.name, f.field)
      if (n >= (opts.productFactsOnly ? FINAL_PRODUCT_ONLY_LINES : 2)) break
      // PRODUCT CLOSE (owner, 8 Dec): with a story of hers, one or two product lines, never a spec list.
      if (n >= FINAL_PRODUCT_LINES && !opts.productFactsOnly && beats.some((b) => b.role !== 'product' && b.role !== 'cta')) break
      if (total() + wc(line) > opts.budget.max) continue
      add('product', f, line, n < 2 && !!opts.productFactsOnly, null, 3); n++
    }
  }
  // NO STORY TO FILL THE LENGTH (owner, 10 Dec): the "still short, add another story" step is gone. A short plan is asked about, never padded.
  // The offer of the product this script is about, and of no other.
  // No offer beat when the product cannot be bought today (sold out) or she has
  // no commercial tie to it (review only): the script never ends on a buy ask.
  const offers = opts.noOffer ? [] : items.filter((it) => usable(it) && it.origin === 'offer')
  const offer = targetId ? offers.find((it) => it.productId === targetId) ?? (prods.length <= 1 ? offers.find((it) => !it.productId) : undefined) : offers.find((it) => !opts.product || !it.productId || it.productId === opts.product.id)
  if (offer && targetId && opts.product && sellGoal) add('cta', offer, offer.text.replace(/\s+/g, ' ').trim(), false, null, 5)
  // A leads script with no offer on file ends on the next step she gave when asked (leadsNextStepQuestion).
  else if (/\blead/i.test(String(opts.goal ?? '')) && !opts.noOffer) {
    // Her own answer for THIS request: it may name her product even when the script picked none.
    const next = items.find((it) => NEXT_STEP_KEY.test(it.id) && !!it.text.trim() && !metaInstruction(it.text))
    if (next) add('cta', next, next.text.replace(/\s+/g, ' ').trim(), false, null, 5)
  }
  // HER OWN CTA ENDS IT (owner, 13 Dec): the one she picked in Create, else her best fit for the goal, when no offer or answer did.
  const herCta = typeof opts.herCta === 'string' ? opts.herCta.replace(/\s+/g, ' ').trim() : ''
  if (herCta && !(opts.noOffer && SALE_ASK.test(herCta)) && !beats.some((b) => b.role === 'cta')) beats.push({ n: 0, role: 'cta', source: HER_CTA_SOURCE, ref: 'CTA', origin: 'her_cta', text: herCta, story: null, must: false, g: 5 })
  // A "CONVERSATIONS" GOAL ENDS ON ONE QUESTION TO THE VIEWER (owner, 10 Dec). Fact-free, built in code, said last, as the close.
  const convo = conversationQuestion(opts.goal, note, !!lead)
  if (convo && !beats.some((b) => b.role === 'cta')) beats.push({ n: 0, role: 'cta', source: CONVERSATION_SOURCE, ref: 'Q1', origin: 'craft', text: convo, story: null, must: false, g: 5 })
  // THE ORDER (owner, 4 Dec): her story, the supporting story, her point (facts
  // and view), then the product as one block near the end, then the call to
  // action. No line of her story is moved behind the product any more: a
  // story's last line said after the specs read as an orphan ("Slowly, it came
  // right." in compare-7 request 31), and a setup must come before what follows it.
  // A LIST REFERENCE (owner, 8 Dec: reference before plan): the plan is a list. Her lines that carry the list's own beat (a mistake,
  // a lesson) are its items, said first and numbered in order; her story follows as the context of the list, then the product and the offer.
  const shape = opts.reference?.shape ?? null
  const fmtL = opts.format ?? opts.reference?.format ?? null
  // Her own list line ("The mistakes I see in small shop inboxes. Answering from personal accounts. No saved replies.") is said as
  // the list: its first sentence introduces it, each following sentence of hers is one item. Her words only, split at her full stops.
  const LIST_INTRO = /\b(?:mistakes?|errors?|things|ways|reasons|tips|steps|signs|rules|lessons|myths|setups?|kinds|types)\b/i
  const FORMAT_INTRO: Record<FinalFormat, RegExp> = { mistakes: /\b(?:mistakes?|errors?|wrong)\b/i, wish_knew: /\b(?:wish|lessons?|learn\w*|things)\b/i, confession: /\b(?:confess\w*|admit\w*|truth|never told)\b/i }
  let listSplit = false
  type B = PlanBeat & { g: G; intro?: boolean }
  const split: B[] = []
  for (const b of beats as B[]) {
    const ss = b.text.split(SENT).map((x) => x.trim()).filter(Boolean)
    if (!listSplit && shape === 'list' && (b.role === 'fact' || b.role === 'opinion') && ss.length >= 3 && LIST_INTRO.test(ss[0]!) && (!fmtL || FORMAT_INTRO[fmtL].test(ss[0]!)) && ss.slice(1).every((x) => wc(x) <= 12)) {
      listSplit = true
      split.push({ ...b, text: ss[0]!, intro: true })
      for (const x of ss.slice(1)) split.push({ ...b, text: x, item: -1 })
    } else split.push(b)
  }
  const isItem = (b: B) => shape === 'list' && b.role !== 'product' && b.role !== 'cta' && !b.intro && (b.item === -1 || formatLine(b.text, fmtL ?? 'mistakes') || listOrdinal(b.text) != null)
  const listItems = shape === 'list' ? split.filter(isItem).length : 0
  const gOf = (b: B) => (listItems >= 2 ? (b.intro || isItem(b) ? -1 : b.g) : b.g)
  const src = listItems >= 2 ? split : (beats as B[])
  const ordered = src.map((b, i) => ({ b, i })).sort((x, y) => gOf(x.b) - gOf(y.b) || x.i - y.i).map(({ b }, i) => { const { g: _g, intro: _in, item: _it, ...rest } = b; return { ...rest, n: i + 1 } as PlanBeat })
  if (listItems >= 2) { let k = 0; src.map((b, i) => ({ b, i })).sort((x, y) => gOf(x.b) - gOf(y.b) || x.i - y.i).forEach(({ b }, i) => { if (isItem(b)) ordered[i]!.item = ++k }) }
  // A spoken aside ("mind you") is said once per script; a later one goes, and its commas close up properly.
  const ASIDE = /,\s*(mind you|you know|to be fair|as it does|as ever)\s*(,|(?=[.!?]$))/gi
  const asides = new Set<string>()
  for (const b of ordered) {
    b.text = b.text.replace(ASIDE, (m, a: string, tail: string) => {
      const k = a.toLowerCase()
      if (!asides.has(k)) { asides.add(k); return m }
      return tail === ',' ? ',' : ''
    }).replace(/\s{2,}/g, ' ')
  }
  // Her "mind you" is never inside a product fact (the offer is said as it is on file).
  for (const b of ordered) if (b.role === 'product') b.text = tidy(b.text.replace(/,?\s*\b(?:mind you|you know|to be fair|honestly)\b,?\s*/gi, ' ').replace(/\s+([.!?])/g, '$1'))
  // Her spoken tic ("In my experience,") opens at most one beat.
  let tic = false
  for (const b of ordered) if (TIC.test(b.text)) { if (tic) { const rest = b.text.replace(TIC, ''); b.text = rest.charAt(0).toUpperCase() + rest.slice(1) } tic = true }
  const names = prods.map((p) => p.name)
  const momentAsk = requestMoment(note, names)
  const momentMissing = momentAsk && !items.some((it) => usable(it) && (it.origin === 'her_story' || it.origin === 'her_answer') && (momentAsk.test(it.text) || (it.origin === 'her_answer' && it.id.includes(`:moment:${momentAsk.key}`)))) ? momentAsk.what : null
  return { ...(opts.reference ? { shape: listItems >= 2 ? 'list' as const : shape === 'list' ? null : shape, hookPromise: opts.reference.hookPromise, pacing: /\b(?:pacing|pace|rhythm|structure|format|same way|like this|copy)\b/i.test(note) && opts.reference.beats.length >= 2 ? opts.reference.beats.slice(0, 8) : null } : {}), ...(momentMissing ? { momentMissing } : {}), cuts, goal: opts.goal ?? null, beats: ordered, words: ordered.reduce((n, b) => n + wc(b.text), 0), budget: opts.budget, lead: lead?.id ?? null, support: sup?.id ?? null, product: targetId, unanswered: items.some((it) => usable(it) && it.origin === 'her_answer' && (storyOf(it.id) === thisRequest || it.id.includes(`mn:fo:${thisRequest}`))) ? null : requestUnanswered(note, items, names) ?? requestFormatGap(note, items)?.noun ?? null }
}

/**
 * THE WRITER CHOOSES THE THREAD (quality thread, 10 Dec). The plan's beats stay what is always said; her other usable lines for
 * this product scope are added as OPTIONAL beats, so the writer can build the one best thread (offline: 4.0 with the fixed plan
 * order, 7.6 when the writer chose from her material). Optional beats are checked like any planned line, never restored, never
 * counted in the plan's length (the ask-or-write decision is unchanged), and never another story's answers.
 */
export function widenPlan(plan: BeatPlan, items: readonly WriterItem[], opts: { note?: string; products?: ReadonlyArray<{ id: string; name: string }>; recentLines?: readonly string[]; max?: number; audience?: readonly string[]; playbook?: readonly string[] } = {}): BeatPlan {
  if (!plan.beats.length) return plan
  if (opts.audience?.length) plan = { ...plan, audience: [...opts.audience] }
  if (opts.playbook?.length) plan = { ...plan, playbook: [...opts.playbook] }
  // ONE THREAD (offline real6: "drifts into an unrelated routine", "abandons the story to list setups"): only the lead story and
  // her answers must be said; her other planned lines become choices the writer takes only when they serve the same point.
  plan = { ...plan, writerOrder: true, beats: plan.beats.map((b) => (b.role === 'support' || b.role === 'opinion' || b.role === 'fact') && plan.beats.some((x) => x.role === 'lead') ? { ...b, optional: true, must: false } : b) }
  const prods = opts.products ?? []
  const allowedIds = allowedProducts(plan.product ?? null, opts.note ?? '', prods)
  const tagged = tagProducts(items, prods, allowedIds.size > 0)
  const have = new Set(plan.beats.map((b) => b.source))
  const said = recentSaid(opts.recentLines ?? [])
  const sellGoal = plan.goal == null || /\b(?:sell|leads?)\b/i.test(String(plan.goal))
  const texts = plan.beats.map((b) => normT(b.text))
  const pool = tagged.filter((it) => {
    if (have.has(it.id) || it.profile || it.id === 'note' || !it.text.trim() || metaInstruction(it.text)) return false
    if (!(it.layer === 'fact' || it.opinion)) return false
    if (it.origin === 'offer' || it.origin === 'urgency') return false
    if (it.origin === 'product_fact' && (!sellGoal || !plan.product || it.productId !== plan.product)) return false
    if (!productAllowed(it, allowedIds, prods)) return false
    // Another story's answer is a detail of THAT event: never offered on its own.
    if (/(?:^|:)mn:fo:piece:/.test(it.id)) return false
    if (said(it.text) || texts.some((t) => t === normT(it.text))) return false
    return true
  })
  // (Tried 10 Dec: offering only lines that share words with the request or the lead story made scripts shorter and scored lower
  // offline, 6.43 → 5.45. The writer picks the thread from the full set.)
  const ranked = pool.map((it, i) => ({ it, i, o: overlap(it.text, opts.note ?? '') })).sort((a, b) => b.o - a.o || a.i - b.i).slice(0, opts.max ?? 24).map((x) => x.it)
  if (!ranked.length) return plan
  const tail = plan.beats.filter((b) => b.role === 'product' || b.role === 'cta')
  const head = plan.beats.filter((b) => !(b.role === 'product' || b.role === 'cta'))
  const extra: PlanBeat[] = ranked.map((it) => ({ n: 0, role: it.origin === 'product_fact' ? 'product' : it.opinion ? 'opinion' : it.origin === 'her_story' ? 'support' : 'fact', source: it.id, ref: it.ref, origin: it.origin, text: it.origin === 'product_fact' && plan.product ? sayableProductFact(it.text, prods.find((p) => p.id === plan.product)?.name ?? '', it.field) : cleanHerText(it.text), story: it.origin === 'her_story' ? it.id : null, must: false, optional: true }))
  const beats = [...head, ...extra, ...tail].map((b, i) => ({ ...b, n: i + 1 }))
  return { ...plan, beats, words: plan.words }
}

/** THE HOOK BEAT (quality thread, 10 Dec): the planned line of her lead story with the most pull (a number, a turn word, a feeling, a result). */
export function hookBeat(plan: BeatPlan): PlanBeat | null {
  const own = plan.beats.filter((b) => !b.optional && (b.role === 'lead' || b.role === 'answer' || b.role === 'support'))
  const score = (b: PlanBeat) => (numbersOf(b.text).length ? 3 : 0) + (b.role === 'lead' ? 2 : b.role === 'answer' ? 1 : 0) + (HOOK_PULL.test(b.text) ? 2 : 0) + (feelingsOf(b.text).length ? 1 : 0) + (wc(b.text) >= 6 && wc(b.text) <= 22 ? 1 : 0) - (answerDetail(b.text, [b.source]) ? 4 : 0)
  return own.map((b, i) => ({ b, i, s: score(b) })).sort((x, y) => y.s - x.s || x.i - y.i)[0]?.b ?? null
}

/** THE GOAL'S STRUCTURE AND ENDING (createFlowV1 ENDING, quality thread 10 Dec): one writing rule per goal. */
export function goalEnding(goal: string | null, hasCta: boolean): string {
  const g = String(goal ?? '').toLowerCase()
  if (/sell/.test(g)) return '- GOAL SELL: her story first, then what the product is (its planned facts, the price if planned), then the call to action, last. One craft bridge from her story to the product is welcome ("So this is the one that came out of it.").'
  if (/lead/.test(g)) return `- GOAL LEADS: the problem in her story, her proof, what the product does (planned facts), then ${hasCta ? 'the planned next step, last' : 'end on her point'}. No price push.`
  if (/educat|teach|authority/.test(g)) return '- GOAL TEACH: her story shows why, then her rule or steps (planned), then ONE craft takeaway line the viewer can act on, e.g. "Save this for your next label check." or "Check yours tonight."'
  if (/conversation/.test(g)) return '- GOAL CONVERSATION: her story or stance, then end on ONE question to viewers about their own experience, in the request\'s words (a craft line, e.g. "What would you have done?").'
  if (/follow/.test(g)) return '- GOAL FOLLOWERS: one story of hers, then her point (a planned beat), then end on her point or ONE question to viewers about their own experience. Never promise future videos.'
  if (/entertain/.test(g)) return '- GOAL ENTERTAIN: the worst or funniest moment first, then what happened beat by beat, then what she does now. No call to action.'
  return '- GOAL STORY: the moment, what happened in order, the turn, then end on her lesson or what she does now (a planned beat). No call to action.'
}

/**
 * HER AUDIENCE, IN ITS OWN WORDS (owner, 10 Dec 21:58Z: "these fact free lines should be extracted from the corpus, the
 * learning loops and the Reddit; it will help fill in the gaps"). The outside items she is shown (her niche's top-video notes,
 * Reddit pains and phrases, the learning loop's pain themes, her audience line) are ranked by how close they are to this request
 * and her planned lines; the closest few become the words her fact-free craft lines (the hook frame, the line to the viewer,
 * a bridge) may use. Never a fact about her: her facts still come word for word from her items only.
 */
/** At most this many outside audience phrases reach one script, hook and bridge lines only (second brain, owner 12 Dec). */
export const MAX_AUDIENCE_PHRASES = 2
const AUDIENCE_ORIGINS = new Set(['background', 'outside_research', 'outside_moment', 'niche_note', 'audience_question', 'outside', 'audience', 'niche', 'world'])
const AUDIENCE_PREFIX = /^(?:Her audience says \(outside research, never her experience\):|Her audience:|Her niche:|Her content pillar:|Reddit \w*:|Niche \w*:)\s*/i
export function audienceWordsFrom(items: readonly WriterItem[], plan: BeatPlan, note: string, max = 1 + MAX_AUDIENCE_PHRASES): string[] {
  const want = craftTopic([note, ...plan.beats.filter((b) => !b.optional).map((b) => b.text)])
  const seen = new Set<string>()
  // A question a TEST viewer asked (the old viewer panel filed them as niche objections, body 'asked by a test viewer') is not her audience.
  const rows = items.filter((it) => it.layer === 'background' && !it.opinion && !it.profile && AUDIENCE_ORIGINS.has(String(it.origin)) && !/asked by a test viewer/i.test(String(it.text ?? '')))
    .map((it, i) => ({ t: String(it.text ?? '').replace(AUDIENCE_PREFIX, '').replace(/\s+/g, ' ').trim(), i, aud: /^Her audience:/i.test(String(it.text ?? '')) }))
    .filter((r) => r.t.length >= 8 && r.t.length <= 240 && !seen.has(r.t.toLowerCase()) && (seen.add(r.t.toLowerCase()), true))
    // An outside phrase is a short line in THEIR words: never first person (it would read as her claim), at most 14 words.
    .filter((r) => r.aud || (r.t.split(/\s+/).length <= 14 && !/\b(?:I|my|me|we|our)\b/.test(r.t)))
    .map((r) => ({ ...r, s: tok(r.t).map(stemW).filter((w) => w.length > 2 && !COMMON.has(w) && want.has(w)).length }))
  const aud = rows.filter((r) => r.aud).slice(0, 1)
  const rest = rows.filter((r) => !r.aud).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, Math.min(MAX_AUDIENCE_PHRASES, Math.max(0, max - aud.length)))
  return [...aud, ...rest].map((r) => r.t)
}
/** The words her audience's own lines add to a craft line's topic: never a word about other people, never a number or a quantity. */
export function audienceTopic(plan: BeatPlan): string[] {
  return (plan.audience ?? []).map((t) => t.replace(/\[[^\]]*\]/g, ' ').replace(/\d[\d.,]*/g, ' ').replace(new RegExp(CRAFT_OTHERS.source, 'gi'), ' ').replace(QUANTITY, ' '))
}

/**
 * THE NICHE PLAYBOOK, AS THE WRITER IS TOLD IT (owner, 10 Dec: the craft lines draw on the corpus). The playbook (#1455) counts
 * how her niche's top talking-head videos, for this goal, hook, open, place the story and close. It is structure only: it shapes
 * the fact-free hook frame and ending, and never supplies a word or a fact.
 */
export interface WriterPlaybook { key?: string; videos?: number; playbook?: { hook?: { moves?: Array<{ id: string; share: number }>; median_sec?: number | null }; opening?: Array<{ id: string; share: number }>; close?: Array<{ id: string; share: number }>; story?: { share?: number; median_at_pct?: number | null }; cta?: { share?: number; types?: Array<{ id: string; share: number }> } } | null }
const PB_WORDS: Record<string, string> = { bold_claim: 'a bold claim', question: 'a question to the viewer', story_cold_open: 'dropping straight into the story', result_first: 'the result first', problem_first: 'the viewer\'s problem first', list_promise: 'a list promise', direct_callout: 'calling out who it is for', punchline: 'a punchline', loop_back: 'looping back to the hook', question_to_viewer: 'a question to the viewer', summary: 'a one-line summary', cliffhanger: 'a cliffhanger', cta: 'the call to action', follow: 'follow', comment: 'comment', link_or_dm: 'link or DM', buy: 'buy', save_or_share: 'save or share', watch_next: 'watch next' }
export function playbookLines(p: WriterPlaybook | null | undefined): string[] {
  const pb = p?.playbook
  if (!pb || !(Number(p?.videos) >= 10)) return []
  const top = (xs: Array<{ id: string; share: number }> | undefined) => (xs ?? []).filter((x) => x.id !== 'other' && x.id !== 'abrupt' && x.id !== 'none' && Number(x.share) >= 0.1).slice(0, 2).map((x) => `${PB_WORDS[x.id] ?? x.id.replace(/_/g, ' ')} (${Math.round(Number(x.share) * 100)}%)`)
  const out: string[] = []
  const open = top(pb.opening), hook = top(pb.hook?.moves), close = top(pb.close)
  if (open.length) out.push(`They open with ${open.join(' or ')}.`)
  if (hook.length) out.push(`Their hook move: ${hook.join(' or ')}.`)
  if (typeof pb.story?.share === 'number' && pb.story.share >= 0.3 && typeof pb.story.median_at_pct === 'number') out.push(`${Math.round(pb.story.share * 100)}% tell a story, starting about ${Math.round(pb.story.median_at_pct * 100)}% of the way in.`)
  if (close.length) out.push(`They close with ${close.join(' or ')}.`)
  return out.length ? [`(from ${Number(p!.videos)} top videos)`, ...out] : []
}

/**
 * THE WIDENED PLAN, AS THE WRITER IS TOLD IT (quality thread, 10 Dec; offline: the writer's own draft 6.1 → 6.9 on the
 * blind grader with these instructions). Her lead story and answers are the thread; her other lines are choices; every
 * fact is hers and is checked line by line after; fact-free craft lines make it a video.
 */
export function renderWidePlan(plan: BeatPlan): string {
  const role: Record<PlanRole, string> = { lead: 'lead story', answer: 'her answer', support: 'another story of hers', fact: 'her fact', opinion: 'her stated opinion', product: 'product fact', cta: 'call to action, as written' }
  const must = plan.beats.filter((b) => !b.optional && b.role !== 'cta')
  const more = plan.beats.filter((b) => b.optional && b.role !== 'cta')
  const hasCta = plan.beats.some((b) => b.role === 'cta')
  const pk = hookBeat(plan)
  return [
    'HER MATERIAL FOR THIS SCRIPT (the only facts you may use).',
    'THE THREAD (her lead story and her answers about it; tell it):',
    ...must.map((b) => `[${b.ref}] (${role[b.role]}${b.item ? `, item ${b.item}` : ''}) "${b.text}"`),
    ...(more.length ? ['MORE OF HERS (use one only when it serves the SAME point: her rule, her steps, her lesson, another telling of the same moment; leave the rest out, even if true):', ...more.map((b) => `[${b.ref}] (${role[b.role]}) "${b.text}"`)] : []),
    ...(hasCta ? [`${plan.beats.find((b) => b.role === 'cta')!.origin === 'her_cta' ? 'HER OWN CALL TO ACTION (how she usually ends her videos)' : 'CALL TO ACTION ON FILE'}: "${plan.beats.find((b) => b.role === 'cta')!.text}"`] : []),
    ...(plan.shape === 'list' ? ['FORMAT (from the reference): a list. Her items marked "item k" are said in that order, each as its own line.'] : []),
    ...(plan.hookPromise ? [`THE REFERENCE'S HOOK PROMISE: ${plan.hookPromise}. Line 1 keeps that promise with her own words.`] : []),
    ...(plan.audience?.length ? ['HER AUDIENCE, IN THEIR OWN WORDS (outside research: her niche\'s top videos, its Reddit, her past results; never her experience, never a fact about her or her product; never quote it as a fact):', ...plan.audience.map((t) => `- ${t}`), '(Lines with [brackets] are hook shapes that work in her niche: a shape only, filled with her own facts.)'] : []),
    ...(plan.playbook?.length && !plan.pacing?.length ? ['HOW THE TOP VIDEOS IN HER NICHE ARE BUILT (structure only: never their words, never a fact): ' + plan.playbook.join(' ') + ' When her material allows, your hook and your ending follow the most common move here, told with her own facts or as a fact-free craft line.'] : []),
    ...(plan.pacing?.length ? [`PACING (the request asks to copy the reference's pacing): the reference moves like this, in order: ${plan.pacing.map((x, k) => `${k + 1}) ${x}`).join(' ')}. Follow its order of moves and its sentence length with her material only; never say anything the reference says.`] : []),
    'HOW TO WRITE IT:',
    '- THE ONE HARD RULE: never invent a fact. Every event, number, time, name, place, person, result, feeling, claim about her, her customers or her product comes from ONE item above, with the same meaning, numbers exact. Never merge two different events. Never turn her story into a promise to the viewer.',
    '- CRAFT LINES (you may, and should): short lines of your own that carry no fact at all, to make it a real video: a hook frame, a bridge ("That is where it went wrong."), the turn ("That is when it changed."), a line to the viewer about their situation in the request\'s own words ("If your skin stings after every new cream, this one\'s for you."), and the ending the goal needs. A craft line has no number, name, event, result or claim, is never about other people ("most", "many", "people", "customers"), never says I, my, we or our, never adds a feeling, and never gives advice she did not give. At most one craft line for every two lines of hers. Give it source_ids [] and layer_tag "style".',
    pk
      ? `- LINE 1 IS THE HOOK: one full spoken sentence of 6 to 14 words, never a fragment: the most concrete, surprising moment of the thread (a failure, a number, a result, a reaction), e.g. [${pk.ref}] cut to its sharpest words, moved to the front. Or a craft line naming the viewer\'s specific pain in the request\'s own words. Never a general statement, a title, a setup or background line, "In this video" or "Did you know". After the hook, tell the story from its start without repeating the hook\'s words.`
      : '- LINE 1 IS THE HOOK: one full spoken sentence of 6 to 14 words: her most concrete line, cut to its sharpest words. Never a setup line, "In this video" or "Did you know".',
    '- ONE THREAD: the lead story, told in order (setup, what happened, the turn), with her answers about it. Add an item from MORE OF HERS only when it serves the same point.',
    '- Her answers that are only a time, a place or who was there are context: never a line of their own ("It was that winter.").',
    ...(plan.audience?.length ? ['- YOUR CRAFT LINES SPEAK HER AUDIENCE\'S LANGUAGE: the line to the viewer, a craft hook and a bridge name the pain or question in the words of HER AUDIENCE above when one fits this request, never a generic line. They still carry no fact, number, result or promise.'] : []),
    '- Every line is a full spoken sentence (or two short ones); no fragments. Plain spoken connectors between lines. Say each thing once. Remove her filler ("mind you", "in my experience", "honestly", "kind of"); her signature word ("look") at most once.',
    '- TALK, DON\'T LIST: say it the way she would tell one person, in connected sentences with plain links (so, because, then, that is why). Her short sayings may stay short, but never three short lines in a row, and never a string of sayings with nothing between them.',
    goalEnding(plan.goal ?? null, hasCta),
    hasCta ? '- End on the call to action on file, word for word, after the goal\'s ending. Never say a URL.' : '- There is no call to action on file: never invent an offer, a link or a "DM me".',
    '- Set `source_ids` to the item\'s ref, and `layer_tag` to "fact" (or "opinion" for her stated opinion).',
    '- `hook_options`: 3 to 5 different openings, each a different angle (the moment, the result, the contrast), each ONE full sentence of 6 to 14 words, under the same rules as line 1.',
    // SOFT RANGE (held for the owner's OK, 10 Dec): the writer is told the requested length as a range it reaches only with more of
    // the same thread; a short thread still makes a short script. Offline real13: draft 5.9 → 6.8 on the blind grader, 0 invented.
    `LENGTH: about ${plan.budget.min}-${plan.budget.max} spoken words, never more than ${plan.budget.max}, reached only with more of the SAME thread (her details, her rule, her lesson), never with craft lines and never with a second unrelated story. If her thread is short, the script is short.`,
  ].join('\n')
}

/** The plan, as the writer is told it. */
export function renderBeatPlan(plan: BeatPlan): string {
  if (!plan.beats.length) return ''
  if (plan.writerOrder) return renderWidePlan(plan)
  const role: Record<PlanRole, string> = { lead: 'lead story', answer: 'her answer', support: 'supporting story', fact: 'her fact', opinion: 'her stated opinion', product: 'product fact', cta: 'call to action, as written' }
  return [
    'BEAT PLAN. This is the content of the script, built from her own words. Every beat above OPTIONAL is said; you choose the order the goal needs and make it sound like her, speaking.',
    ...plan.beats.filter((b) => !b.optional).map((b) => `${b.n}. [${b.ref}] (${role[b.role]}${b.item ? `, item ${b.item}` : ''}) "${b.text}"`),
    ...(plan.beats.some((b) => b.optional) ? ['OPTIONAL (also hers): ONE THREAD. Use the ones that serve the SAME point as the beats above (her rule, her steps, her lesson, a detail of the same story) to make the script long enough; leave the rest out, even if true.', ...plan.beats.filter((b) => b.optional).map((b) => `${b.n}. [${b.ref}] (${role[b.role]}, optional) "${b.text}"`)] : []),
    ...(plan.shape === 'list' ? [`FORMAT (from the reference): a list. Beats marked "item k" are the list's items, said in this order, each as its own beat.`] : []),
    ...(plan.hookPromise ? [`THE REFERENCE'S HOOK PROMISE: ${plan.hookPromise}. The first beat keeps that promise with her own line.`] : []),
    ...(plan.pacing?.length ? [`PACING (the request asks to copy the reference's pacing): the reference moves like this, in order: ${plan.pacing.map((x, k) => `${k + 1}) ${x}`).join(' ')}. Follow its order of moves and its sentence length with her planned lines only; never say anything the reference says.`] : []),
    'HOW TO WRITE IT:',
    '- THE ONE HARD RULE: every fact (event, number, time, name, person, result, feeling, a claim about her, her customers or her product) is one planned beat of hers, said with the same meaning. Keep every number, name, time and feeling exactly as planned. Never add a new event, number, feeling, result, advice or product claim, and never join two events into one.',
    ((pk) => pk
      ? `- LINE 1 IS THE HOOK: one full spoken sentence of 6 to 14 words (a subject and a verb, never a fragment like "One week of peeling."): planned beat ${pk.n} ("${pk.text}") cut down to its sharpest words of hers (its number, result or reaction exactly as planned), said first. Then tell the story from its start, in plan order; when you reach beat ${pk.n}, say only what the hook did not. Never open on a setup or background line, a greeting, who she is, "In this video" or "Did you know".`
      : '- LINE 1 IS THE HOOK: one full spoken sentence of 6 to 14 words (never a fragment): her most concrete planned line, cut to its sharpest words. Never a setup line, a greeting, "In this video" or "Did you know".')(hookBeat(plan)),
    '- After the hook: every beat above OPTIONAL is said; a story is told in its own order; the rest in the order the goal below needs. Her answers that are only a time, a place or who was there are context: never a line of their own ("It was that winter.") and never joined into another sentence; say them only where her own planned sentence already does. Never join two planned beats into one sentence. Every line is a full spoken sentence (or two short ones); no fragments.',
    '- CRAFT LINES: you may add short lines of your own that carry NO fact, to make it a video: a bridge ("Here\'s the part you don\'t see."), the turn ("So here\'s what changed after that."), one line to the viewer in the request\'s own words ("If your cheeks sting by lunch, this one\'s for you."), and the ending below. A craft line has no number, name, event, feeling or claim, says nothing about other people, and promises the viewer nothing. Each craft line is 6 to 14 words, speaks to the viewer or frames the story, and never says "I", "my", "we" or "our". At most one craft line for every two planned beats. Its `source_ids` is [] and its `layer_tag` is "style".',
    '- Make it read as one person talking: plain connecting words between beats. Say each thing once. Remove her spoken filler ("mind you", "in my experience", "honestly", "kind of"); her signature word ("look") at most once.',
    goalEnding(plan.goal ?? null, plan.beats.some((b) => b.role === 'cta')),
    '- Set `source_ids` to the planned beat\'s ref, and `layer_tag` to "fact" (or "opinion" for her stated opinion).',
    '- `hook_options`: 3 to 5 different openings, each a different angle (the moment, the result, the contrast), each ONE line of 12 words or fewer: a planned line of hers cut to its sharpest words (her number and result exactly as planned), or a craft line naming the viewer\'s problem in the request\'s words. Never start one with "I think", "In my experience", "Honestly", "So", "Look" or "Did you know". Never a product spec line.',
    plan.beats.some((b) => b.role === 'cta' && b.origin === 'her_cta') ? '- End on her own call to action, said her way for this video: the same ask and the same place to go, in one short sentence. Add no link, number, name or offer.' :
    plan.beats.some((b) => b.role === 'cta') ? '- End on the planned call to action, word for word, after the goal\'s ending.' : '- There is no call to action on file: never invent an offer, a link or a "DM me".',
    `LENGTH: the plan holds about ${plan.beats.some((b) => b.optional) ? plan.beats.filter((b) => !b.optional && b.role !== 'cta').reduce((n, b) => n + wc(b.text), 0) : plan.words} spoken words; say all of it, plus any optional lines of hers that serve the same point (her rule, her steps, her lesson). Never longer than ${plan.budget.max} words. Craft lines never pad, and never add a line to reach a length: a short true script is right.`,
  ].join('\n')
}

// ── 5b. THE FACT-FREE CRAFT LAYER, AND WHAT NEVER SHIPS ───────────────────
/** Internal instruction text, or the app's skip text: never a spoken line, never a planned beat. */
const LEAK = /\bnothing specific,?\s*keep it general\b|\bkeep it general\b|\b(?:beat plan|planned beat|source_ids|layer_tag|hook_options|context only|not told in this script|her stated opinion|lead story|supporting story|skip and write now|twin chooses|as written, word for word)\b|\[(?:F|S|B|O)\d+\]/i
export function instructionLeak(text: string): boolean { return LEAK.test(String(text ?? '')) }
/** The whole text is an instruction to the tool, or a skip, and nothing she said about her work. */
const META = /^(?:nothing(?: specific| really| much)?(?:,? keep it general)?|keep it general|none|n\/?a|idk|i don'?t know|not sure|no idea|not really|skip(?: (?:this|it|that|and write now))?|pass|whatever(?: (?:works|you think))?|up to you|you (?:choose|decide|pick)|surprise me|(?:just |please )?write (?:it|this|the script|anything|something)(?: anyway| now)?|(?:just )?make (?:it|something) up|no comment)[.!\s]*$/i
/**
 * META-INSTRUCTION TEXT: the app's skip ("Nothing specific, keep it general."),
 * a bare skip or "just write it", or internal instruction text. It is a
 * non-answer: never saved as hers, never a planned beat, never a spoken line.
 */
export function metaInstruction(text: unknown): boolean {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim()
  // A real sentence of hers may hold the words "keep it general"; only the skip text itself, or tool text, is a non-answer.
  return !t || META.test(t) || /\bnothing specific,?\s*keep it general\b/i.test(t) || instructionLeak(t.replace(/\bkeep it general\b/gi, ' '))
}
/**
 * Words the craft layer may use that are not hers: the plain vocabulary of a
 * hook, a transition, a closing question or an ending. None of them is a
 * number, a name, a product, an event, a result or a claim.
 */
const CRAFT_VOCAB = new Set('want hear watch wait stay listen tell told show guess wonder wondered ask asked happen happened happens story part bit version short quick real really honest truth question answer reason idea thought start begin end ending finish next first last before after later soon moment minute second ever yet already anyone someone people person friend try tried think thinking know knew feel look looked see hear heard say said mean matter matters care love like hate mind surprise surprised expect expected believe sure maybe probably different same thing things stuff way ways time times today day here there this that what why how who when where which comments comment below share save follow sound sounds familiar relate curious secret simple hard easy small big little whole point lesson change changed work works'.split(' ').map((w) => (w.length > 4 ? w.replace(/(?:ing|ed|es|ly|s)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w)))
const CLAIM_WORD = /\b(?:best|worst|always|never|every(?:one|body|thing)?|nobody|no one|guarantee[ds]?|proven|proof|fastest|easiest|cheapest|only|most|all|double[ds]?|triple[ds]?|halved?|results?|works every|percent|studies|science|experts?)\b/i
const PAST_EVENT = /\b(?:i|we|she|he|they|my|our)\b[^.!?]*\b(?:[a-z]{3,}ed|went|got|made|took|came|saw|found|gave|lost|built|sold|bought|wrote|broke|threw|spent|won|quit|began|learned|learnt)\b/i
/**
 * FACT-FREE: a hook, transition, closing question or ending the writer may
 * write freely. It carries no number, no name, no product, no event of hers,
 * no result and no claim; every content word is plain craft vocabulary or a
 * word of `topic` (her planned beats and her request). A viewer question may
 * not be about her ("Have you ever…" is fine; "Did I…" is not).
 */
export function factFree(sentence: string, topic: readonly string[] = [], productNames: readonly string[] = []): boolean {
  const s = String(sentence ?? '').replace(/\s+/g, ' ').trim()
  if (!s || instructionLeak(s)) return false
  if (/\d/.test(s) || numbersOf(s).length) return false
  if (CLAIM_WORD.test(s) || PAST_EVENT.test(s) || FIRST_PERSON_HISTORY.test(s)) return false
  if (/[$€£%]|https?:/i.test(s)) return false
  const low = s.toLowerCase()
  if (productNames.some((n) => { const ws = nameWords(n); return ws.length > 0 && ws.every((w) => low.includes(w)) })) return false
  // A name: a capital inside the sentence that is not "I".
  if (/(?<=[a-z,;:]\s)(?!I\b|I')[A-Z][a-z]+/.test(s)) return false
  if (!/\?\s*$/.test(s) && statesAFact(s)) return false
  const have = new Set(topic.flatMap((t) => tok(t).map(stemW)))
  return tok(s).filter((w) => !COMMON.has(w)).map(stemW).every((w) => w.length < 3 || have.has(w) || CONNECT.has(w) || CRAFT_VOCAB.has(w))
}

// ── 5c. THE CRAFT LINE (quality thread, 10 Dec: blind live-38 3.1 → offline 7.6) ──
// A line of the writer's own that carries NO fact: a hook frame, a bridge, the
// turn, a line to the viewer in the request's own words, the goal's ending. It
// makes the script a video instead of a list of her sentences. It may say
// nothing she did not say: no number, no name, no event, no feeling, no claim,
// nothing about other people, no promise to the viewer, and every content word
// is the request's, her planned lines', or plain framing vocabulary.
const CRAFT_SELF = /\b(?:i|i'm|i've|i'd|i'll|me|my|mine|we|we're|we've|we'd|us|our|ours)\b/i
const CRAFT_OTHERS = /\b(?:most|many|people|everyone|everybody|nobody|someone|anyone|customers?|clients?|founders?|buyers?|experts?|doctors?|they|them|their|he|she|his|her)\b/i
const CRAFT_PROMISE = /\b(?:will|'ll|can|could|would)\s+(?:\w+\s+)?(?:help|fix|change|save|make|get|stop|cure|clear|heal|grow|double|cut|transform|solve|end|boost)\b|\bguarantee|\bin (?:just )?\d|\bresults?\b/i
const CRAFT_SAFE_QUANTITY = new Set(['about', 'over', 'more', 'first', 'last', 'once', 'whole'])
const CRAFT_EXTRA_WORDS = ('new old good bad right wrong hard easy one ones yours mine check checking keep try trying read reading go going come coming next part bit whole kind sort nobody\'s here\'s there\'s that\'s what\'s it\'s you\'re you\'ve you\'ll let\'s don\'t can\'t won\'t isn\'t doesn\'t pick choose which fit fits worth before save saved later tonight comment comments tell follow share watch consider take step steps yourself difference understand place start remember reminder run simple detail matter matters product products label setup point lesson lessons thing things way spot sign signs moment mistake mistakes happen happens piece pause online miss many began beginning project complete completely decides decided formula rule rules exact choice choices cause caused add added misunderstand decide move moves favorite single')
let craftExtra: Set<string> | null = null
const CRAFT_EXTRA = { has: (w: string) => (craftExtra ??= new Set(CRAFT_EXTRA_WORDS.split(' ').map((x) => stemW(x)))).has(w) }
/** Topic words a craft line may use: the request's and her planned lines' content words. */
export function craftTopic(texts: readonly string[]): Set<string> { return new Set(texts.flatMap((t) => tok(String(t ?? '')).map(stemW))) }
export function craftLineOk(sentence: string, topic: ReadonlySet<string>): boolean { return craftLineWhy(sentence, topic) === null }
/** Why a line is not a craft line (null: it is one). */
export function craftLineWhy(sentence: string, topic: ReadonlySet<string>): string | null {
  // "The part nobody sees" is a framing idiom, not a claim about people.
  const s = String(sentence ?? '').replace(/\s+/g, ' ').trim().replace(/\b(?:nobody|no one) (?:ever )?sees\b/i, 'you miss')
  // A question to the viewer about their own life states nothing ("Which customer question do you keep answering every single day?").
  // So is a line that names the viewer it is for ("If your skin stings after every new cream, this is for you.").
  const ask = (/\?\s*$/.test(s) && /\byou(?:r)?\b/i.test(s)) || (/^if\s+you(?:r|'re|'ve)?\b/i.test(s) && /\bfor you\b[.!]?\s*$/i.test(s))
  if (!s || instructionLeak(s) || metaInstruction(s)) return 'leak'
  const n = wc(s)
  if (n < 3 || n > 18) return 'length'
  if (/\d/.test(s) || numbersOf(s).length || /[$€£%]|https?:|www\./i.test(s)) return 'number'
  if (!ask && CLAIM_WORD.test(s)) return 'claim'
  if (PAST_EVENT.test(s) || FIRST_PERSON_HISTORY.test(s)) return 'event'
  if (feelingsOf(s).length || FEELING_CRAFT.test(s)) return 'feeling'
  // About her is a fact about her: a craft line never speaks in her first person.
  // The request's own audience ("customer email", "if you run a shop") is the topic, not a claim about people.
  if ((s.match(new RegExp(CRAFT_OTHERS.source, 'gi')) ?? []).some((w) => !topic.has(stemW(w.toLowerCase())) && !(ask && /^(?:many|most)$/i.test(w)))) return 'others'
  if (CRAFT_PROMISE.test(s)) return 'promise'
  if (CRAFT_SELF.test(s)) return 'self'
  if (!ask && (s.match(QUANTITY) ?? []).some((w) => !CRAFT_SAFE_QUANTITY.has(w.toLowerCase()) && !topic.has(stemW(w.toLowerCase())))) return 'quantity'
  // A name: a capital inside the sentence that is not "I".
  if (/(?<=[a-z,;:]\s)(?!I\b|I')[A-Z][a-z]+/.test(s)) return 'name'
  const off = tok(s).filter((w) => !COMMON.has(w)).map(stemW).filter((w) => !(w.length < 3 || topic.has(w) || CONNECT.has(w) || CRAFT_VOCAB.has(w) || CRAFT_EXTRA.has(w)))
  // A question to the viewer about their own life may use their words ("How does your skin respond to a simpler routine?"): it states nothing.
  if (ask && off.length <= 3) return null
  return off.length ? `words:${off.join(',')}` : null
}
const FEELING_CRAFT = /\b(?:felt|feel|feels|feeling|scared|afraid|proud|nervous|excited|angry|cried|happy|sad|worried|relieved|love[ds]?|hate[ds]?)\b/i
/** At most one craft line for every two lines of hers. */
export function craftBudget(planBeats: number): number { return Math.max(2, Math.ceil(planBeats / 2)) }

// ── 6. THE SINGLE CHECK ────────────────────────────────────────────────────
export type PlanWhy = 'required_line' | 'voiced' | 'her_words' | 'cta_on_file' | 'viewer_question' | 'connecting' | 'replaced_added_number' | 'replaced_added_detail' | 'replaced_moved_feeling' | 'cut_no_plan' | 'cut_profile' | 'cut_other_product' | 'cut_cta_not_on_file' | 'cut_repeat' | 'cut_leak' | 'cut_repeat_recent' | 'cut_off_topic' | 'restored' | 'lengthened'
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
  /** The request, in her words (a fact-free craft line may use its words). */
  note?: string
  /** Lines the law or the shop requires (a paid-relationship disclosure, a sold-out notice): kept as written, never cut. */
  requiredLines?: readonly string[]
  /** Spoken lines of her last scripts (up to 5): a fact, opinion or supporting-story line said there is cut. */
  recentLines?: readonly string[]
  /** More words a craft line may use (her audience line, her niche): the request's and her planned lines' words always count. */
  craftTopicTexts?: readonly string[]
}
/** A line that only announces what comes next says nothing. */
/** "Here is what changed after that.": a promise the next line rarely keeps (the blind grader marked it filler 4 times in offline real12). */
const HERE_IS = /^(?:so,?\s+)?here(?:'s| is| are)\b/i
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
const NUM_WORD_VALUE: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90, hundred: 100 }
const UNIT_WORD: Record<string, RegExp> = { dollar: /\$|\bdollars?\b|\busd\b/, milliliter: /\bml\b|millilit/, ounce: /\boz\b|ounce/, percent: /%|percent/, gram: /\d\s*g\b|gram/ }
const LIGHT_VERB = new Set('last lasted see saw seen send sent spend spent build built building leave leaving left happen happened happens believe believed take takes took taken give gave given come came comes run ran work worked working share shared hold holds cost costs make made get got go went keep kept start started try tried use used'.split(' ').map((w) => w.replace(/(?:ing|ed|es|s)$/, '')).concat('last lasted see saw seen send sent spend spent build built building leave leaving left happen happened happens believe believed take takes took taken give gave given come came comes run ran work worked working share shared hold holds cost costs make made get got go went keep kept start started try tried use used'.split(' ')))
/** Past forms that do not stem to their verb. */
const IRREGULAR: Record<string, string> = { threw: 'throw', thrown: 'throw', began: 'begin', begun: 'begin', wove: 'weave', woven: 'weave', spoke: 'speak', spoken: 'speak', broke: 'break', broken: 'break', wrote: 'write', written: 'write', sold: 'sell', bought: 'buy', taught: 'teach', thought: 'think', felt: 'feel', found: 'find', lost: 'lose', kept: 'keep', left: 'leave', made: 'make', took: 'take', taken: 'take', gave: 'give', given: 'give', came: 'come', ran: 'run', sent: 'send', spent: 'spend', built: 'build', told: 'tell', said: 'say', saw: 'see', seen: 'see', got: 'get', went: 'go', gone: 'go', held: 'hold', brought: 'bring', caught: 'catch', fell: 'fall', grew: 'grow', grown: 'grow', knew: 'know', known: 'know', paid: 'pay', stood: 'stand', sat: 'sit', won: 'win', meant: 'mean', heard: 'hear', fed: 'feed', led: 'lead', drew: 'draw', drawn: 'draw', wore: 'wear', worn: 'wear', chose: 'choose', chosen: 'choose', froze: 'freeze', frozen: 'freeze', hung: 'hang', shook: 'shake', stuck: 'stick', swore: 'swear', tore: 'tear', torn: 'tear', woke: 'wake', ate: 'eat', eaten: 'eat', drove: 'drive', driven: 'drive', rode: 'ride', rose: 'rise', fought: 'fight', sought: 'seek', dug: 'dig', spun: 'spin', bent: 'bend', lent: 'lend', burnt: 'burn', dealt: 'deal', learnt: 'learn' }
/** A word compared by its verb and stem, with no final e ("threw" = "throw", "firing" = "fire"). */
function normW(w: string): string { return stemW(IRREGULAR[w] ?? w).replace(/e$/, '') }
for (const w of 'running building spending getting leaving taking giving coming working sharing holding making going keeping starting trying using sending'.split(' ')) LIGHT_VERB.add(stemW(w))
/** Plain words a retelling may add that carry no fact ("the exact same email", "a single month", "it includes"). */
const NEUTRAL_ADD = new Set('exact exactly single inside include includes included including during end getting leaving stopped spoke caused cause piece together price priced'.split(' ').flatMap((w) => [stemW(w), normW(w)]))
for (const w of [...LIGHT_VERB]) LIGHT_VERB.add(normW(w))
for (const w of 'last lasted see saw seen send sent spend spent build built building leave leaving left happen happened happens believe believed take takes took taken give gave given come came comes run ran work worked working share shared hold holds cost costs make made get got go went keep kept start started try tried use used'.split(' ')) LIGHT_VERB.add(normW(w))
const NUM_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|half'
export function addedToBeat(sentence: string, sources: readonly string[]): { words: string[]; quantities: string[]; numbers: string[] } {
  const src = sources.join(' ')
  const have = new Set(tok(src).flatMap((w) => [stemW(w), normW(w)]))
  // Numbers said in words, hyphenated or not ("twenty-eight dollars"), are compared as numbers below, never as words.
  // "throw" says her "threw", "firing" her "fire" (offline real13).
  const words = [...new Set(tok(normalizeNumbers(sentence)).filter((w) => !COMMON.has(w)).filter((w) => !CONNECT.has(stemW(w))).map(normW).filter((w) => w.length >= 3 && !have.has(w)))]
  // "over" and "about" are a quantity only before a number ("over 40", "about two weeks"); "over most of that winter" adds nothing.
  const q = (t: string) => [...new Set((t.match(QUANTITY) ?? []).filter((w) => !/^(?:over|about)$/i.test(w) || new RegExp(`\\b${w}\\s+(?:\\d|a (?:dozen|hundred|thousand)|${NUM_WORDS})`, 'i').test(t)).map((w) => stemW(w.toLowerCase())))]
  const haveQ = new Set(q(src))
  // "Each mug is $38" says her "$38 per mug".
  // "The second mistake is…" numbers an item of her own list ("…: a, b, and c"): the place is not a new fact.
  const listItems = Math.max(0, ...sources.map((x) => String(x ?? '').split(SENT).filter((t) => t.trim()).length - 1).filter((k) => k >= 2), ...src.split(SENT).map((t) => (/:/.test(t) || (t.match(/,/g) ?? []).length >= 2 ? (t.match(/,|\band\b|\bor\b/g) ?? []).length + 1 : 0)))
  // "every single" says no more than "every".
  // "only two", "exactly two", "just two" say her number, no more.
  const quantities = q(sentence.replace(/\b(every|each|a|one)\s+single\b/gi, '$1').replace(new RegExp(`\\b(?:only|exactly|just)\\s+(?=\\d|(?:${NUM_WORDS})\\b)`, 'gi'), '')).filter((w) => !haveQ.has(w) && !(/^(?:each|every)$/.test(w) && /\bper\b/i.test(src)) && !(ORD_PLACE[w] != null && ORD_PLACE[w]! <= listItems))
  const srcNums = new Set(numbersOf(src))
  // A number said in words ("twelve dollars", "fifty milliliters") is the same number as her digits ("$12", "50 ml"): it is checked
  // as a number, never as an added word (offline real10: "FlowDesk is twelve dollars per month…").
  const srcLow = src.toLowerCase()
  const wordNums: string[] = []
  const kept = words.filter((w0) => {
    const w = UNIT_WORD[w0] || NUM_WORD_VALUE[w0] != null || ORD_PLACE[w0] != null ? w0 : UNIT_WORD[`${w0}e`] || NUM_WORD_VALUE[`${w0}e`] != null ? `${w0}e` : w0
    const v = NUM_WORD_VALUE[w]
    if (v != null) { if (!srcNums.has(String(v)) && !have.has(w)) wordNums.push(String(v)); return false }
    if (UNIT_WORD[w]) return !UNIT_WORD[w]!.test(srcLow)
    if (ORD_PLACE[w] != null && ORD_PLACE[w]! <= listItems) return false
    return true
  })
  return { words: kept, quantities, numbers: [...numbersOf(sentence).filter((n) => !srcNums.has(n)), ...wordNums] }
}
const ORDINAL_WORD = /\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b/gi
const ORD_PLACE: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 }
const LIST_ORDINAL = /^the\s+(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+([a-z][a-z'-]*)\b/i
// A story id may hold a colon of its own ("glow-lab:s1"): the piece is the last part of the key.
const DETAIL_PIECE = /(?:^|:)mn:fo:piece:.+:(when|where|who)$/
const DETAIL_SAYS = /^(?:that|it|this)\s+(?:was|happened)\s+(.+?)[.!]?$/i
const PRONOUN_SUBJECT = /\b(?:i|we|she|he|they|you)\s+[a-z]+/i
const TIME_WORD = /\b(?:ago|last|early|late|year|month|week|day|morning|evening|night|afternoon|spring|summer|autumn|fall|winter|christmas|weekend|season|launch|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december)s?\b/i
const PART_START = /^(?:right (?:after|before)|just|only|within|after|before|around|about|during|since|until|over|nearly|almost)\b/i
/**
 * A sentence of hers that is only a detail, not a line: a time or place said on its own ("That was an evening last autumn.") → 'when';
 * a part-sentence ("Just me, and a pharmacist who told me to stop.", "Within one hour, and it took four days to settle.") or a short
 * answer to who or where ("The loom was the grandmother's.") → 'part'. Else null.
 */
export function answerDetail(sentence: string, sources: readonly string[] = []): 'when' | 'part' | null {
  const t = String(sentence ?? '').trim()
  const m = DETAIL_SAYS.exec(t)
  if (m && wc(t) <= 10 && !PRONOUN_SUBJECT.test(m[1]!)) return TIME_WORD.test(m[1]!) && !numbersOf(m[1]!).length ? 'when' : 'part'
  if (PART_START.test(t)) { const after = t.split(',').slice(1).join(',').trim(); if (after ? /^(?:and|or|but)\b/i.test(after) : !subjectAndVerb(t)) return 'part' }
  const piece = sources.map((x) => DETAIL_PIECE.exec(x)?.[1]).find(Boolean)
  if (piece && wc(t) <= 6 && !PRONOUN_SUBJECT.test(t)) return 'part'
  return null
}
/** "That was an evening last autumn." joined to its story sentence: "…, an evening last autumn." Null when the sentence is long or already says when. */
export function joinDetail(host: string, detail: string): string | null {
  const m = DETAIL_SAYS.exec(String(detail ?? '').trim())
  const h = String(host ?? '').trim()
  if (!m || !h || wc(h) + wc(m[1]!) > 36 || /\?$/.test(h)) return null
  const what = m[1]!.replace(/[.!]+$/, '').trim()
  if (!what || h.toLowerCase().includes(what.toLowerCase())) return null
  return `${h.replace(/[.!]+$/, '')}, ${what.charAt(0).toLowerCase()}${what.slice(1)}.`
}
/** A sentence that names an item of her list by its place ("The second mistake is …"): its place and the list word. */
export function listOrdinal(sentence: string): { k: number; noun: string } | null {
  const m = LIST_ORDINAL.exec(String(sentence ?? '').trim())
  return m ? { k: ORD_PLACE[m[1]!.toLowerCase()]!, noun: m[2]!.toLowerCase() } : null
}
/** Her list sentence said without its place, when the items before it are not in the script ("The second mistake is X." → "One mistake is X."). */
export function withoutListOrdinal(sentence: string): string {
  return String(sentence ?? '').trim().replace(/^the\s+(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+/i, 'One ')
}
/**
 * NUMBER FIDELITY (the 12: her "second mistake" was said as "The first
 * mistake"). The numbers and ordinals a spoken line says that none of its
 * source lines say. Empty when the line is faithful.
 */
export function numbersNotInSource(line: string, sources: readonly string[]): string[] {
  const src = sources.join(' ')
  const srcNums = new Set(numbersOf(src))
  const srcOrd = new Set((src.match(ORDINAL_WORD) ?? []).map((w) => w.toLowerCase()))
  return [...numbersOf(line).filter((n) => !srcNums.has(n)).map(String), ...(line.match(ORDINAL_WORD) ?? []).map((w) => w.toLowerCase()).filter((w) => !srcOrd.has(w))]
}
/** The share of a planned beat's content words that a text says. */
export function saysBeat(text: string, beatText: string): number {
  const want = [...new Set(tok(beatText).filter((w) => !COMMON.has(w)).map(stemW).filter((w) => !CONNECT.has(w)))]
  if (!want.length) return 1
  const got = new Set(tok(text).map(stemW))
  return want.filter((w) => got.has(w)).length / want.length
}
/**
 * A LINE WITH NO FACT BEHIND IT IS DROPPED (owner, 4 Dec). There is no
 * allowance for free lines any more: no transition, no closing question to
 * the viewer, no generic ask ("Tell me in the comments."). Every kept line
 * voices a planned beat of hers, or is a line the law or the shop requires.
 */
export const CRAFT_LINES_MAX = 0
/** A clause that only sets a scene ("The first time I poured Melt Balm into tins.", "When I read a label.") and never reaches its main clause. */
export function sceneOnly(sentence: string): boolean {
  const p = String(sentence ?? '').replace(/[.!?]+$/, '').trim()
  if (!/^(?:the first time|every time|the day|the moment|the night|the week|the year|when|while|if|once|since|as soon as|after|before|because|until|although|though)\b/i.test(p)) return false
  if (/^(?:after|before|since|once)\s+(?:that|this|then|all)\b/i.test(p)) return false
  // "When a leaf turns yellow: check the soil first": what follows the colon (or the comma) is her instruction, a main clause of its own.
  if (/[:,]\s+(?:check|do|don't|never|always|send|start|stop|wait|ask|use|keep|put|take|make|try|let|leave|move|add|open|look|go|tell|give|set|pick|push|water|wash|call|write|count|read|find|change|turn|hold|cut|pour|mix|test|buy|skip|slow|play|clap)\b/i.test(p)) return false
  // Its main clause: after a comma, a subject and a verb of its own.
  for (const m of p.matchAll(/,\s+/g)) { const rest = p.slice((m.index ?? 0) + m[0].length); if (/^(?:i|we|she|he|they|it|you|my|our|the|a|an|every|each|there|that|this|nothing|nobody|everything|[A-Z][a-z]+)\b/i.test(rest) && VERBISH.test(rest)) return false }
  // "The day I quit was a Tuesday": the opener is the subject of a verb that follows its own clause.
  if (/^(?:the first time|the day|the moment|the night|the week|the year)\b/i.test(p) && /\b(?:was|is|were|felt|changed|taught|cost|took)\b/i.test(p.replace(/^(?:the first time|the day|the moment|the night|the week|the year)\s+(?:i|we|she|he|they)\s+\w+/i, ''))) return false
  return true
}
/** A voiced line covers a planned beat only if it really says it: at least this share of the beat's content words. */
export const COVERS_BEAT = 0.6
/** In a widened plan, half her story beat said across its story's lines is the beat told: putting her whole sentence back tells it twice (offline real12, request 40). */
export const STORY_COVERS_WIDE = 0.5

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
  // WRONG PRODUCT: a line naming a product this script is not about is cut, whoever wrote it.
  const allowedIds = allowedProducts(opts.targetProductId, opts.note ?? '', opts.products ?? [])
  const namesUnpicked = (t: string) => !productAllowed({ text: t }, allowedIds, opts.products ?? [])
  const ctaPlanned = plan.beats.find((x) => x.role === 'cta') ?? null
  let ctaSaid = false
  // Her own CTA said her way for this video (owner, 13 Dec: "use them again after changing them up"): the writer's wording is kept when it adds nothing.
  let ctaSpoken: string | null = null
  const voicesHerCta = (sentence: string) => { if (!ctaSaid && ctaPlanned?.origin === 'her_cta' && ctaRewordOk(sentence, ctaPlanned.text)) ctaSpoken = sentence }
  const profileTexts = [...items.filter((it) => it.profile).map((it) => it.text), ...(opts.profileTexts ?? [])].filter((t) => t.trim().split(/\s+/).length >= 3)
  const required = new Set((opts.requiredLines ?? []).map((x) => normT(x)).filter(Boolean))
  const allText = items.map((it) => it.text).join(' ')
  const itemText = new Map(items.map((it) => [it.id, cleanHerText(it.text)]))
  const targetName = (opts.products ?? []).find((p) => p.id === opts.targetProductId)?.name ?? ''
  // Her item, cleaned (a retracted "first hour" is not hers), plus the beat's own line.
  // Two of the product's planned facts in one line ("It is $38 a mug and holds about 12 oz.") add nothing either: both are on file for it.
  // ONE EVENT, ITS OWN WORDS (offline real10): in a widened plan a line may say one story's planned lines in other words or in
  // another order ("Her eyelids swelled within one hour of trying a rose-scented cream."): every word and number is still that
  // one event's, so nothing is added. Two different events never share a line this way.
  // ONE WORD OF HERS FROM ANOTHER LINE (widened plan, offline real10: "I fixed it live on a call…" took "live" from her other
  // telling of that call). One plain word that is in her planned lines, no number, no feeling: not a new fact.
  const planStems = new Set(plan.beats.flatMap((x) => tok(x.text).flatMap((w) => [stemW(w), normW(w)])))
  // Plain verbs a retelling uses for her own event ("lasted", "saw", "spent", "happened") add no fact either, when every noun and number is hers.
  const borrowedWord = (a: readonly string[], b: readonly string[]) => {
    const all = [...new Set([...a, ...b])]
    const u = all.filter((w) => !NEUTRAL_ADD.has(w))
    if (!plan.writerOrder || !all.length || all.length - u.length > 2) return false
    if (!u.length) return true
    return u.length <= 2 && u.every((w) => planStems.has(w) || LIGHT_VERB.has(w)) && u.filter((w) => !LIGHT_VERB.has(w)).length <= 1
  }
  const srcTexts = (pb: PlanBeat) => [pb.text, itemText.get(pb.source) ?? '', targetName, ...(plan.writerOrder && pb.story ? plan.beats.filter((x) => x.n !== pb.n && x.story === pb.story).flatMap((x) => [x.text, itemText.get(x.source) ?? '']) : []), ...(pb.role === 'product' ? plan.beats.filter((x) => x.n !== pb.n && x.role === 'product').map((x) => x.text) : [])]
  const groupFeel = (pb: PlanBeat) => new Set(plan.beats.filter((x) => (pb.story ? x.story === pb.story : x.n === pb.n)).flatMap((x) => [...feelingsOf(x.text), ...feelingsOf(itemText.get(x.source) ?? '')]))
  const lines: PlanLine[] = []
  type Part = { text: string; plan: number | null; log: number }
  const plannedSentences = new Set(plan.beats.flatMap((pb) => pb.text.split(SENT).map((x) => normT(x)).filter(Boolean)))
  const craftTopicSet = craftTopic([opts.note ?? '', ...plan.beats.map((pb) => pb.text), ...(opts.craftTopicTexts ?? []), ...audienceTopic(plan)])
  const craftMax = opts.complete === false ? 1 : craftBudget(plan.beats.filter((pb) => pb.role !== 'cta').length)
  let craftUsed = 0
  type Out = { b: B; parts: Part[]; srcs: string[]; maxPlan: number }
  const out: Out[] = []
  const emitted = new Set<number>()
  let replaced = 0
  /** The draft's words after this sentence of line i. */
  const laterText = (i: number, sentence: string) => {
    const own = typeof beats[i]?.line === 'string' ? beats[i]!.line : ''
    const at = own.indexOf(sentence)
    return [at >= 0 ? own.slice(at + sentence.length) : '', ...beats.slice(i + 1).map((x) => (typeof x?.line === 'string' ? x.line : ''))].join(' ')
  }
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
    // A CRAFT LINE (quality thread, 10 Dec): a sentence that would be cut for having no planned beat, for speaking to the viewer, or for
    // adding words to a beat is kept instead when it carries no fact at all (craftLineOk), within the craft budget.
    const craft = (sentence: string) => { if (craftUsed >= craftMax || !craftLineOk(sentence, craftTopicSet) || (plan.writerOrder && HERE_IS.test(sentence))) return false; craftUsed++; keep(sentence, 'connecting', null); return true }
    for (const sentence0 of raw.split(SENT).map((x) => x.trim()).filter(Boolean)) {
      // Her plan-stage filler ("mind you") is not hers any more: it is not counted as added, and not said.
      const sentence1 = /\bmind you\b|\bwhole point\b/i.test(sentence0) ? cleanHerText(sentence0) : sentence0
      // Her spoken filler at the start ("In my experience, …", "Honestly, …") is not a fact: said without it (offline real10).
      const unfilled = sentence1.replace(/^(?:in my experience|honestly|to be honest|truthfully),\s*/i, '')
      const sentence = unfilled !== sentence1 && wc(unfilled) >= 3 ? unfilled.charAt(0).toUpperCase() + unfilled.slice(1) : sentence1
      if (!sentence) continue
      if (metaInstruction(sentence)) { cut(sentence, 'cut_leak'); continue }
      if (required.has(normT(sentence))) { keep(sentence, 'required_line', null); continue }
      if (SELF_INTRO.test(sentence) || profileTexts.some((t) => (wc(sentence) >= 4 && overlap(sentence, t) >= 0.5) || normT(t).includes(normT(sentence)))) { cut(sentence, 'cut_profile'); continue }
      // THE PLAN DECIDED THE PRODUCT TAG (owner, 4 Dec: nothing cuts after the plan). A sentence that is her planned line, word for word, is not judged again by its words.
      if (!plannedSentences.has(normT(sentence)) && (otherProductWords(sentence, scope).length || namesUnpicked(sentence))) { cut(sentence, 'cut_other_product'); continue }
      const cta = ctaCheck(sentence, allText)
      const ctaBeat = plan.beats.find((x) => x.role === 'cta') ?? null
      // Her own planned sentence is hers, whatever it sounds like ("Most beginners buy yarn that is too fine."); a fact-free
      // takeaway ("Save this reminder for your next label check.") is a craft line, not an offer.
      if (cta === 'not_on_file' && !plannedSentences.has(normT(sentence))) { if (!/\b(?:link|shop|buy|order|get yours|grab|checkout|sign up|trial|dm|discount|code)\b/i.test(sentence) && craft(sentence)) continue; cut(sentence, 'cut_cta_not_on_file'); continue }
      if (cta === 'on_file') {
        // THE CALL TO ACTION is never left where the writer put it: it is said once, last, exactly as on file.
        if (ctaBeat && overlap(sentence, ctaBeat.text) >= 0.5) { voicesHerCta(sentence); cut(sentence, ctaSaid ? 'cut_repeat' : 'cta_on_file', ctaBeat); ctaSaid = true; continue }
        // A viewer ask that states nothing ("Tell me in the comments.") stays, once.
        // …unless it points at an offer this script does not have ("Tap the link to get yours" with no product).
        if (!ctaBeat && /\b(?:link|shop|buy|order|get yours|grab|checkout|sign up|trial)\b/i.test(sentence)) { cut(sentence, 'cut_cta_not_on_file'); continue }
        // A generic ask ("Tell me in the comments.") is not hers and is not on file: dropped.
        if (!statesAFact(sentence) && !numbersOf(sentence).length) { if (!craft(sentence)) cut(sentence, 'cut_no_plan'); continue }
      }
      // A question to the viewer traces to nothing she said: dropped, unless it is her own planned line, word for word.
      if (/\?\s*$/.test(sentence) && !plan.beats.some((x) => x.role !== 'cta' && x.text.split(SENT).some((t) => normT(t) === normT(sentence)))) { if (!craft(sentence)) cut(sentence, 'cut_no_plan'); continue }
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
      // No planned beat behind it: dropped (no free transition, ending or claim).
      if (!best) { if (!craft(sentence)) cut(sentence, 'cut_no_plan'); continue }
      const { pb, add } = best
      // A line that voices the offer is the offer: said once, last, exactly as on file (no colon, no added word).
      if (pb.role === 'cta') { voicesHerCta(sentence); cut(sentence, ctaSaid ? 'cut_repeat' : 'cta_on_file', pb); ctaSaid = true; continue }
      // A short sentence is held to the beat's own sentence, not the whole item it came from.
      const strict = wc(sentence) < 7 ? addedToBeat(sentence, [pb.text, targetName]) : add
      const feel = groupFeel(pb)
      const why: PlanWhy | null = add.numbers.length || add.quantities.length || strict.quantities.length ? 'replaced_added_number'
        : feelingsOf(sentence).some((f) => !feel.has(f)) ? 'replaced_moved_feeling'
          : ((add.words.length || strict.words.length) && !borrowedWord(add.words, strict.words))
            || (ADVICE.test(sentence) && !ADVICE.test(pb.text))
            || (SECOND_PERSON.test(sentence) && !SECOND_PERSON.test(srcTexts(pb).join(' ')))
            || (FIRST_PERSON_PRONOUN.test(sentence) && !FIRST_PERSON_PRONOUN.test(srcTexts(pb).join(' ')))
            // A sentence cut in two ("The first time I poured Melt Balm into tins. I poured it too hot…") or a line that is no sentence.
            || (sceneOnly(sentence) && !pb.text.split(SENT).some((t) => normT(t) === normT(sentence)))
            || (!!brokenSentence(sentence) && !brokenSentence(pb.text)) ? 'replaced_added_detail'
            : null
      if (!why) {
        const prior = o.parts.concat(out.flatMap((x) => x.parts)).filter((x) => x.plan === pb.n).map((x) => x.text).join(' ')
        // A fact-free craft line ("So this is what came out of it.") shares only plain words with her beat: it is a craft line, not a retelling.
        if (prior && overlap(sentence, prior) >= 0.7) { if (!numbersOf(sentence).length && craft(sentence)) continue; cut(sentence, 'cut_repeat', pb); continue }
        if (normT(pb.text) === normT(sentence)) emitted.add(pb.n)
        keep(sentence, normT(pb.text) === normT(sentence) ? 'her_words' : 'voiced', pb)
        continue
      }
      // A fact-free craft line that only shares words with a beat ("Save this for your next label check.") is a craft line, not a retelling.
      if (why === 'replaced_added_detail' && !numbersOf(sentence).length && craft(sentence)) continue
      // It added to its beat: her own words for that beat take its place (once). A beat already said is not said again
      // (an audience line matched to the lead put the whole lead in twice and pushed the hook out; offline real6, request 69).
      cut(sentence, why, pb)
      replaced++
      if (pb.optional || o.parts.concat(out.flatMap((x) => x.parts)).some((x) => x.plan === pb.n)) continue
      // A beat a later line of the draft tells is not put in here too: the later line voices it, or the restore brings it back
      // (offline real12, request 5: an audience hook was swapped for the lead, then the next line told the lead again).
      if (plan.writerOrder && saysBeat(laterText(i, sentence0), pb.text) >= COVERS_BEAT) continue
      // …nor a beat whose moment an earlier line (the hook) already said: her whole sentence would tell it twice (offline real15, request 40).
      if (plan.writerOrder && out.concat([o]).some((x) => x.parts.some((p) => saysBeat(pb.text, p.text) >= 0.75 && wc(p.text) >= 6))) continue
      // Her answer to when, who or where is a detail woven into a line, never a line of its own (offline real12, request 6:
      // "The first winter I started making it." shipped alone).
      if (plan.writerOrder && pb.role === 'answer' && DETAIL_PIECE.test(pb.source)) continue
      herWords(pb)
    }
    if (o.parts.length) out.push(o)
  })
  let restored = 0
  const lengthened = 0
  const saidFor = (pb: PlanBeat) => out.flatMap((o) => o.parts).filter((p) => p.plan === pb.n).map((p) => p.text).join(' ')
  /** A beat is in the script when her own line is, or the kept lines voicing it really say it. */
  // A story beat the writer told across two lines (the hook, then the rest of it) is said: its story's kept lines together say it.
  const saidForStory = (pb: PlanBeat) => pb.story ? out.flatMap((o) => o.parts).filter((p) => p.plan != null && plan.beats.some((x) => x.n === p.plan && x.story === pb.story)).map((p) => p.text).join(' ') : ''
  // Her product line with a number (the price, the size) is said only when its number is (offline real13, request 67: "Melt Balm
  // comes in a 90 g tin." counted as "Melt Balm is $22 for a 90 g tin.").
  const numbersSaid = (pb: PlanBeat) => pb.role !== 'product' || numbersOf(pb.text).every((x) => out.some((o) => o.parts.some((p) => numbersOf(p.text).includes(x))))
  const covered = (pb: PlanBeat) => emitted.has(pb.n) || (numbersSaid(pb) && (saysBeat(saidFor(pb), pb.text) >= COVERS_BEAT || (!!pb.story && (wc(pb.text) >= 12 || !!plan.writerOrder) && saysBeat(saidForStory(pb), pb.text) >= (plan.writerOrder ? STORY_COVERS_WIDE : COVERS_BEAT)) || out.some((o) => o.parts.some((p) => saysBeat(p.text, pb.text) >= 0.9))))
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
  // A lost MUST beat (her lead story and its answers) is put back. Nothing is added to reach a length (owner, 10 Dec): the
  // "under the word budget, add her unused planned beats" step is gone; `lengthened` stays 0 for the record's shape.
  if (opts.complete !== false) {
    // A widened plan: her answer that is only a time, a place or who was there is context the writer may leave out (said on its
    // own it is a fragment the finish drops; offline real7, request 56: "My friend Noor, who has had eczema since school.").
    for (const pb of plan.beats) if (pb.must && !pb.optional && !(plan.writerOrder && pb.role === 'answer' && DETAIL_PIECE.test(pb.source)) && !covered(pb)) { insert(pb, 'restored'); restored++ }
  }
  // THE CALL TO ACTION IS ALWAYS LAST, as its own beat: an offer word for word as on file; her own CTA as the writer said it
  // for this video when that wording adds nothing (ctaRewordOk), else word for word.
  if (ctaPlanned && (ctaSaid || opts.complete !== false)) {
    if (!ctaSaid) restored++
    const ctaLine = ctaSpoken ?? ctaPlanned.text
    const nb = { section: 'CTA', line: ctaLine, source_ids: [ctaPlanned.source], layer_tag: 'fact' } as unknown as B
    out.push({ b: nb, parts: [{ text: ctaLine, plan: ctaPlanned.n, log: lines.length }], srcs: [ctaPlanned.source], maxPlan: ctaPlanned.n })
    emitted.add(ctaPlanned.n)
    lines.push({ beat: out.length - 1, line: ctaLine, source: ctaPlanned.source, origin: ctaPlanned.origin, plan: ctaPlanned.n, kept: opts.complete !== false, why: ctaSaid ? 'cta_on_file' : 'restored' })
  }
  const clean = out.map((o) => (o.parts.length ? { ...o.b, line: o.parts.map((p) => p.text).join(' '), source_ids: [...new Set(o.parts.map((p) => plan.beats.find((x) => x.n === p.plan)?.source).filter((x): x is string => !!x))] } : o.b) as B)
  const thin = scriptThin(clean as Array<{ line?: unknown }>)
  return { beats: clean, record: { lines, cut: lines.filter((x) => !x.kept).length, replaced, restored, lengthened, words: thin.words, spoken_lines: thin.lines, centerpiece: plan.lead, support: plan.support, off_request: plan.beats.length === 0, moved: 0 } }
}

// ═══ PART 3: THE QUALITY PASS (compare-3 quality round) ════════════════════
// Runs after the single check, on the edge and in the worker, in code. It
// adds no fact: it removes her spoken filler, a line said twice and a broken
// line, puts a clipped line back onto its neighbour, orders the ending, and
// builds the hook options from her own planned beats.

// ── 7. HER SPOKEN FILLER ───────────────────────────────────────────────────
const FILLER_RULES: ReadonlyArray<[string, RegExp]> = [
  ['mind you', /(^|[\s,])mind you\b,?\s*/gi],
  ['honestly', /(^|[\s,])honestly\b,?\s*/gi],
  ['you know', /(^|,)\s*you know\b,?\s*/gi],
  ['to be fair', /(^|[\s,])to be fair\b,?\s*/gi],
  ['in my experience', /(^|[\s,])in my experience\b,?\s*/gi],
  ['kind of', /(?<!\b(?:what|which|this|that|a|the|any|every|some|same|one|each|no|other|different|right|wrong|my|our)\s)\b(?:kind|sort) of\s+(?!(?:a|an|the)\b)/gi],
  ['basically', /\bbasically\b,?\s*/gi],
  ['like', /(?<=\b(?:and|just|it's|it’s|was|is) )like,?\s+/gi],
  ["that's the whole point", /,?\s*(?:and\s+)?that(?:'s|’s| is) (?:kind of |sort of |really )?the whole point(?: of [^,.!?]+?)?(?:,? honestly)?(?=[,.!?]|$)/gi],
  ['um', /\b(?:um+|uh+|erm+)\b[,.]?\s*/gi],
]
export const FILLER_PHRASES: readonly string[] = FILLER_RULES.map(([k]) => k)
/** The filler phrases a text uses. */
export function fillersIn(text: string): string[] {
  const t = String(text ?? '')
  return FILLER_RULES.filter(([, re]) => { re.lastIndex = 0; const hit = re.test(t); re.lastIndex = 0; return hit }).map(([k]) => k)
}
const tidy = (t: string) => {
  const x = t.replace(/\b(I think|I guess|I mean|more like),\s+/gi, '$1 ').replace(/\s{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/,\s*,/g, ',').replace(/,([.!?])/g, '$1').replace(/^[\s,]+/, '').trim()
  return x ? x.charAt(0).toUpperCase() + x.slice(1) : ''
}
/**
 * Her spoken filler out of a line. With `used`, ONE filler phrase may stay in
 * the whole script (the first one said); a phrase in `rested` (her last
 * script used it) never stays. Without `used`, all of it goes (hooks).
 */
export function stripFillers(text: string, opts: { used?: Set<string>; rested?: ReadonlySet<string> } = {}): string {
  let t = String(text ?? '')
  for (const [key, re] of FILLER_RULES) {
    re.lastIndex = 0
    t = t.replace(re, (m: string, p1: unknown) => {
      if (key !== 'um' && key !== 'like' && opts.used && opts.used.size === 0 && !opts.rested?.has(key)) { opts.used.add(key); return m }
      return typeof p1 === 'string' ? p1 : ''
    })
  }
  return tidy(t)
}

// ── 8. BROKEN, CLIPPED AND REPEATED LINES ──────────────────────────────────
/** A finite verb, roughly. Used only to spot a fragment; a wrong "yes" changes nothing. */
const VERBISH = /\b(?:am|is|are|was|were|be|been|have|has|had|do|does|did|can|could|will|would|should|may|might|must|[a-z]{2,}ed|[a-z]+n't|went|got|made|took|came|saw|said|told|found|gave|kept|left|felt|built|sold|bought|wrote|ran|cut|put|lost|spent|sent|met|knew|thought|began|broke|grew|held|paid|read|stood|won|threw|think|look|need|wax|fix|write|explain|leave|comes|holds|takes|makes|costs|ships|sorts|rinses|turns|shows|gets|keeps|fits|lasts|works|starts|drops|matters?|swells?|sits?|goes|go|means|tastes|smells|feels|sells?|uses?|tests?|wait|learn|taught|helps?|stops?|know|want|love|hate|start|tell|ask|give|take|make|keep|find|see|say|buy|pay|try)\b|['’](?:s|re|ve|d|ll|m)\b/i
/** Why a sentence is not a sentence, or null. Finds "comes in a holds", a line that stops on "is a", a doubled article or verb. */
export function brokenSentence(sentence: string): string | null {
  const s = String(sentence ?? '').trim()
  if (!s) return 'empty'
  if (/\b(?:a|an|the)\s+(?:holds|comes|is|are|was|has|fits|ships|lasts|takes|makes|costs)\b/i.test(s)) return 'article_then_verb'
  if (/\b(?:is|are|was|were|has|have|comes in|and|or|but|because)\s+(?:a|an|the)?\s*[.!?]?$/i.test(s) && !/\b(?:it|that|this|he|she|what it|who she|who he)\s+(?:is|was|has)\s*[.!?]?$/i.test(s)) return 'stops_short'
  if (/\b(?:a|an|the)\s*[.!?]?$/i.test(s)) return 'stops_short'
  if (/\b(?:is|are|was|were|it's|that's)\s+(?:usually|often|always|never|just|really|also|still|very|quite|so|too|mostly|sometimes|kind of|sort of)\s*[.!?]?$/i.test(s)) return 'stops_short'
  if (/\b(?:a|an|the)\s+(?:a|an|the)\b/i.test(s) || /\bthe same a few\b/i.test(s)) return 'doubled_article'
  if (/\b(?:is|are|was|has|comes in)\s+(?:is|are|was|has|holds|comes)\b/i.test(s)) return 'doubled_verb'
  return null
}
/** A stray clipped line ("Last spring, over two weeks.", "Annoyed. Then stubborn."): under seven words and no verb anywhere. */
export function clippedLine(line: string): boolean {
  const t = String(line ?? '').trim()
  if (!t || /https?:\/\//i.test(t) || /\?\s*$/.test(t)) return false
  if (wc(t) >= 7) return false
  // No verb, no subject for its verb ("Stubborn, then annoyed at myself."), or only scraps ("Annoyed. Then stubborn.").
  return !(VERBISH.test(t) || PRONOUN_VERB.test(t)) || !/\b(?:i|we|she|he|they|it|you|my|our|the|a|an|this|that|nobody|everyone|someone)\b/i.test(t) || t.split(SENT).filter(Boolean).every((x) => wc(x) < 4)
}
const contentOf = (t: string) => [...new Set(tok(t).filter((w) => !COMMON.has(w)).map(stemW).filter((w) => !CONNECT.has(w)))]
/** The same line twice: word for word, nearly word for word, or one line saying all of a shorter one. */
export function nearDuplicate(a: string, b: string): boolean {
  const na = normT(a), nb = normT(b)
  if (!na || !nb) return false
  if (na === nb) return true
  const [short, long] = wc(a) <= wc(b) ? [a, b] : [b, a]
  if (contentOf(short).length < 3) return false
  // A number or a fact word only one of them carries: two different lines
  // (two product facts share the product's name and nothing else).
  const nums = (t: string): string[] => t.match(/\d[\d.,]*/g) ?? []
  const na2 = nums(a), nb2 = nums(b)
  if (na2.some((n) => !nb2.includes(n)) || nb2.some((n) => !na2.includes(n))) return false
  if (overlap(a, b) >= 0.8 && Math.abs(wc(a) - wc(b)) <= 4) return true
  const longWords = new Set(contentOf(long))
  if (contentOf(short).length <= 6 && contentOf(short).some((w) => !longWords.has(w))) return false
  return saysBeat(long, short) >= 0.85
}

/**
 * T41: `later` says nothing `earlier` did not (the product's name aside): at least 80% of its content words (2 or more) are in `earlier`, and it carries no
 * number `earlier` lacks. "I wrote the replies." after "We wrote five saved replies and our inbox halved." repeats; "Inbox halved."
 * after "We wrote five saved replies." does not.
 */
export function repeatsMeaning(later: string, earlier: string, productNames: readonly string[] = []): boolean {
  // The product's name is not meaning: "Oak Spoon is carved by hand from fallen oak." is a fact, not her oak-spoon story again.
  const names = new Set(productNames.flatMap((p) => tok(p).map(stemW)))
  const lw = contentOf(later).filter((w) => !names.has(w))
  if (lw.length < 2) return false
  const ew = new Set(contentOf(earlier))
  const nums = (t: string): string[] => t.match(/\d[\d.,]*/g) ?? []
  const en = nums(earlier)
  if (nums(later).some((n) => !en.includes(n))) return false
  return lw.filter((w) => ew.has(w)).length / lw.length >= 0.8
}

// ── 8b. ONE EVENT, ONE TELLING (owner, 10 Dec: the 5.0 live-38) ────────────
// Her account often holds the same event told several times (the FlowDesk origin ×3 in S-087865, the kiln load ×3
// in S-675151, the first-customer bug ×2 in S-9CF0A9 and S-650D99). Two texts tell the same event when they share a
// key number and a key word, a name and two key words, or at least 35% of the shorter one's key words. A key word is
// a content word that most of her stories do NOT use (her brand or craft word is in every story and names no event).
/** The words that name no event for this creator: used by half or more of her stories (3 or more), and her products' names. */
export function eventCommonWords(texts: readonly string[], productNames: readonly string[] = []): Set<string> {
  const out = new Set(productNames.flatMap((p) => tok(p).map(stemW)))
  // Her retellings of one event count once (three tellings of one origin must not make that origin's own words "common").
  const rows: string[][] = []
  for (const t of texts.filter((x) => String(x ?? '').trim())) {
    const ws = [...new Set(contentOf(t))]
    const hit = rows.find((r) => { const set = new Set(r); const sh = ws.filter((w) => set.has(w)).length; return ws.length && sh / Math.min(ws.length, set.size || 1) >= 0.5 })
    if (hit) { for (const w of ws) if (!hit.includes(w)) hit.push(w) } else rows.push(ws)
  }
  if (rows.length >= 3) {
    const used = new Map<string, number>()
    for (const r of rows) for (const w of r) used.set(w, (used.get(w) ?? 0) + 1)
    for (const [w, n] of used) if (n >= Math.max(2, rows.length * 0.5)) out.add(w)
  }
  return out
}
const NAMES_IN = (t: string): string[] => [...new Set((String(t ?? '').match(/(?<=[a-z,;:]\s+)[A-Z][a-zA-Z]{2,}/g) ?? []).map((w) => stemW(w.toLowerCase())))]
const EVENT_NUMS = (t: string): string[] => numbersOf(String(t ?? '')).filter((n) => n !== '1' && n !== '0')
/** Two texts tell the same event (owner, 10 Dec: group her stories by event before planning). */
export function sameEvent(a: string, b: string, common: ReadonlySet<string> = new Set()): boolean {
  const ka = contentOf(a).filter((w) => !common.has(w))
  const kb = new Set(contentOf(b).filter((w) => !common.has(w)))
  if (!ka.length || !kb.size) return false
  const shared = ka.filter((w) => kb.has(w)).length
  const nb = new Set(EVENT_NUMS(b))
  if (shared >= 1 && EVENT_NUMS(a).some((n) => nb.has(n))) return true
  const nmB = new Set(NAMES_IN(b))
  if (shared >= 2 && NAMES_IN(a).some((n) => nmB.has(n) && !common.has(n))) return true
  return shared >= 2 && shared / Math.min(ka.length, kb.size) >= 0.35
}
/** The better telling of one event: more of her numbers and names, then more words. */
export function richerTelling(a: string, b: string): number {
  const score = (t: string) => EVENT_NUMS(t).length * 6 + NAMES_IN(t).length * 2 + Math.min(wc(t), 60)
  return score(b) - score(a)
}

// ── 8c. WHAT THE REQUEST ASKS FOR (owner, 10 Dec) ─────────────────────────
/** The source id of the code-built closing question of a "conversations" goal (it traces to no item: it states nothing). */
export const CONVERSATION_SOURCE = 'craft:viewer_question'
/** The plan source of her own CTA (scan-heard, confirmed by her, or picked in Create). */
export const HER_CTA_SOURCE = 'her:cta'
const CTA_WHERE = /\b(?:link|bio|comments?|dms?|message|follow|save|share|book|call|email|subscribe|join|shop|order|buy|website|site|newsletter|waitlist)\b/gi
/** Her CTA reworded for this video (owner, 13 Dec): same ask, same place to go, no added number, name, link or handle. */
export function ctaRewordOk(sentence: string, hers: string): boolean {
  const s = String(sentence ?? '').trim(); const h = String(hers ?? '').trim()
  if (!s || !h || wc(s) > Math.max(24, wc(h) + 10)) return false
  if (/https?:|www\.|[@#]/i.test(s) && !/https?:|www\.|[@#]/i.test(h)) return false
  const add = addedToBeat(s, [h])
  if (add.numbers.length || add.quantities.length || add.words.length > 4) return false
  const where = (t: string) => new Set((t.toLowerCase().match(CTA_WHERE) ?? []).map((w) => w.replace(/s$/, '')))
  const hw = where(h); const sw = where(s)
  if (hw.size && ![...hw].some((w) => sw.has(w))) return false
  return [...sw].every((w) => hw.has(w))
}
const SALE_ASK = /\b(?:link|shop|buy|order|get yours|grab|checkout|sign up|trial|discount|code|book)\b/i
/** "conversations" goal: one fact-free question to the viewer, said last. Null for any other goal. */
export function conversationQuestion(goal: unknown, note: unknown, hasStory: boolean): string | null {
  if (!/\bconversations?\b/i.test(String(goal ?? ''))) return null
  const kind = classifyRequest(note)
  if (kind === 'compare') return 'Which one would you pick?'
  if (kind === 'belief') return 'Do you agree, or have you seen the opposite?'
  if (kind === 'how_to' || kind === 'list') return 'What would you add?'
  return hasStory ? 'What would you have done?' : 'What is your take?'
}
/**
 * A MOMENT THE REQUEST NAMES ("my almost-quit moment", "my first customer", "our launch"). Her script needs that moment
 * in her own words; with none on file she is asked for it, never handed another story in its place.
 */
const MOMENTS: ReadonlyArray<{ ask: RegExp; has: RegExp; what: string; key: string }> = [
  { key: 'almost_quit', ask: /\b(?:almost|nearly)[ -](?:quit|gave up|giving up|stopp?ed|closed|walked away)|\balmost-quit\b|\b(?:wanted|ready|about) to (?:quit|give up)\b|\bwhen i (?:almost|nearly) quit\b/i, has: /\b(?:quit|quitting|give up|gave up|giving up|walk(?:ed)? away|close (?:the|my|our) (?:shop|business|store|doors)|shut (?:it|the shop) down|throw in the towel|threw in the towel|ready to stop|almost stopped)\b/i, what: 'the moment you almost quit' },
  { key: 'first_customer', ask: /\bfirst (?:ever )?(?:customer|sale|order|client|buyer|booking)\b/i, has: /\bfirst (?:ever )?(?:customer|sale|order|client|buyer|booking)\b/i, what: 'your first customer or sale' },
  { key: 'launch', ask: /\blaunch(?:ed|ing|es)?\b|\bgo(?:ing)? live\b|\bopening day\b/i, has: /\blaunch(?:ed|ing|es)?\b|\bwent live\b|\bopening day\b|\bopened (?:the|my|our) (?:shop|doors|store)\b/i, what: 'your launch: what launched, when, and what happened' },
]
export function requestMoment(note: unknown, productNames: readonly string[] = []): { key: string; what: string; test: (text: string) => boolean } | null {
  const n = String(note ?? '')
  // "Calm Cream launch" (full-path round 1, request 5): a request that names her product and says launch is selling the
  // product as new, not asking for the story of her launch day. Her product's facts and her stories about it carry it.
  const namesProduct = productNames.some((p) => p.trim().length > 2 && n.toLowerCase().includes(p.trim().toLowerCase()))
  const m = MOMENTS.find((x) => x.ask.test(n) && !(x.key === 'launch' && namesProduct))
  return m ? { key: m.key, what: m.what, test: (t: string) => m.has.test(String(t ?? '')) } : null
}
/** The question for a leads script with no call to action on file: her next step for the viewer, in her exact words. */
export function leadsNextStepQuestion(req: FoRequest): FoQuestion {
  return { key: `mn:fo:request:${foSlug(String(req.note ?? ''))}:next_step`, kind: 'product_fact', question: `For "${String(req.note ?? '').replace(/\s+/g, ' ').trim()}": what should a viewer do next to work with you (for example book a call, start a free trial, or message you)? Write the exact words and where they find it.` }
}
/** Her answer to the next-step question: the call to action of a leads script. */
export const NEXT_STEP_KEY = /^mn:fo:request:.*:next_step$/
/** The one question for a moment the request names and nothing of hers tells. */
export function requestMomentQuestion(req: FoRequest): FoQuestion | null {
  const m = requestMoment(req.note, req.product?.name ? [String(req.product.name)] : [])
  if (!m) return null
  return { key: `mn:fo:request:${foSlug(String(req.note ?? ''))}:moment:${m.key}`, kind: 'story', question: `For "${String(req.note ?? '').replace(/\s+/g, ' ').trim()}": tell ${m.what.replace(/^your /, 'your own ').replace(/^the /, 'the real ')} in your own words. When was it, what happened, and what did you do next?` }
}

// ── 9. THE REQUEST THAT ASKS A QUESTION ────────────────────────────────────
const ASKS =/^(?:can|could|does|do|is|are|will|would|should|has|have|did)\b/i
/**
 * The request is a question ("can a Moss Bowl go in the microwave") and none
 * of her material answers it: the words it turns on, else null. The script
 * then says nothing about it (and she is asked once, before writing).
 */
export function requestUnanswered(note: string, items: readonly WriterItem[], productNames: readonly string[] = []): string | null {
  const n = String(note ?? '').replace(/\s+/g, ' ').trim()
  // A topic question ("what fragrance free actually means on a label", "balm or cream, which one fits your skin") asks for an answer
  // too: written from material that does not answer it, the script is off the request (the blind grader's top miss in offline real13).
  // A request about her own story ("how I started weaving") is not one.
  const topicAsk = !!n && (/^(?:what|which|why|how)\b/i.test(n) || /\bwhich one\b/i.test(n)) && !/\b(?:i|my|me|we|our|us)\b/i.test(n)
  if (!n || !(ASKS.test(n) || /\?\s*$/.test(n) || topicAsk)) return null
  const nameStems = new Set(productNames.flatMap((p) => tok(p).map(stemW)))
  const keys = contentOf(n).filter((w) => !nameStems.has(w))
  if (!keys.length) return null
  const need = Math.max(1, Math.ceil(keys.length * 0.6))
  const hits = (it: WriterItem) => { const have = new Set(tok(it.text).map(stemW)); return keys.filter((k) => have.has(k)) }
  const answered = items.some((it) => it.layer === 'fact' && !it.profile && it.id !== 'note' && hits(it).length >= need)
  if (answered) return null
  if (topicAsk && !ASKS.test(n)) {
    // Any line of hers may answer a topic question, alone or with one other line of hers.
    const own = items.filter((it) => !it.profile && it.id !== 'note').map(hits).filter((h) => h.length).sort((a, b) => b.length - a.length)
    const two = new Set([...(own[0] ?? []), ...(own[1] ?? [])])
    if (two.size >= need) return null
  }
  return keys.join(' ')
}
/** T41: the request is a yes-or-no question ("can a Moss Bowl go in the microwave", "is it safe…?"). */
export function yesNoRequest(note: unknown): boolean { return ASKS.test(String(note ?? '').replace(/\s+/g, ' ').trim()) }
/** T41: this line of hers answers the yes-or-no request: it says the words the question turns on (the product's name aside). */
export function answersYesNo(note: string, line: string, productNames: readonly string[] = []): boolean {
  const nameStems = new Set(productNames.flatMap((p) => tok(p).map(stemW)))
  const keys = contentOf(note).filter((w) => !nameStems.has(w))
  if (!keys.length) return false
  const have = new Set(tok(line).map(stemW))
  return keys.filter((k) => have.has(k)).length >= Math.max(1, Math.ceil(keys.length * 0.6))
}
/** Her answer addresses the request's question: a plain yes or no, or it speaks of what was asked. */
export function answersRequest(note: string, answer: string, productNames: readonly string[] = []): boolean {
  const a = String(answer ?? '').trim()
  if (!a) return false
  const nameStems = new Set(productNames.flatMap((p) => tok(p).map(stemW)))
  const keys = contentOf(String(note ?? '')).filter((w) => !nameStems.has(w))
  const have = new Set(tok(a).map(stemW))
  if (keys.some((k) => have.has(k))) return true
  // A yes or a no answers it when it is short, or speaks of "it". A yes or no
  // that goes on about something else does not (compare-7 request 38: the
  // microwave question got a dishwasher line).
  const yn = /^(?:yes|no|yeah|yep|nope|never|always|sometimes|it (?:can|can't|cannot|does|doesn't|is|isn't|will|won't|depends)|you (?:can|can't|cannot|should|shouldn't)|i (?:do|don't|would|wouldn't))\b/i.test(a)
  return yn && (wc(a) <= 6 || /\b(?:it|they|them|that|this|mine|ours|these|those)\b/i.test(a))
}
const STATES_NEW = /\b(?:new|now|changed?|changes|launch(?:ed|es|ing)?|released?|adds?|added|removed?|updated?|moved|switched|started|stopped|announced|raised|dropped|rolled out|shipp(?:ed|ing)|restock(?:ed)?|back in stock|sold out|this week|this month|today|yesterday|last (?:week|month)|since|no longer|as of|from (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i
/**
 * HER ANSWER IS AN ANSWER OF THE KIND THE REQUEST NEEDS (owner, 4 Dec). News
 * must state something new: a view is not news (compare-7 requests 33 and 35).
 * A question must be answered about what it asks. Any other kind takes her
 * own words on it. A skip text is never an answer.
 */
export function answerFitsRequest(note: unknown, answer: unknown, productNames: readonly string[] = []): boolean {
  const a = String(answer ?? '').replace(/\s+/g, ' ').trim()
  if (!a || metaInstruction(a)) return false
  switch (classifyRequest(note)) {
    case 'news': return STATES_NEW.test(a)
    case 'question': return answersRequest(String(note ?? ''), a, productNames)
    default: return true
  }
}
const FORMAT_WORDS = /^(?:list|format|structure|video|style|pacing|template|kinds?|types?|sorts?)$/
/**
 * The request is a LIST of something ("mistakes list", "the kinds of shared
 * inbox setups…") and her material never names two of that thing: what the
 * list is of, else null. A script cannot be written around a list she never gave.
 */
export function requestFormatGap(note: string, items: readonly WriterItem[]): { noun: string; have: number } | null {
  const noun = listNoun(note)
  if (!noun) return null
  const stem = stemW(noun.replace(/s$/, ''))
  const have = items.filter((it) => it.layer === 'fact' && !it.profile && it.id !== 'note' && it.origin !== 'product_fact' && it.origin !== 'offer' && tok(it.text).map((w) => stemW(w.replace(/s$/, ''))).includes(stem)).length
  return have >= 2 ? null : { noun, have }
}
// ── 9b. WHAT KIND OF REQUEST IT IS, AND WHETHER HER MATERIAL ANSWERS IT ────
export type RequestKind = 'compare' | 'list' | 'belief' | 'how_to' | 'news' | 'question' | 'topic'
const NEWS = /\b(?:latest|newest|updates?|this week|this month|just (?:launched|released|announced|changed)|what changed|announcement|news|new (?:feature|rule|law|version|release|algorithm))\b/i
const COMPARE = /\bvs\.?\b|\bversus\b|\bbefore and after\b|\bdifference between\b|\bcompared? (?:to|with)\b|\b[a-z-]+ or [a-z-]+\b[^.]*\bwhich\b|\bwhich\b[^.]*\b[a-z-]+ or [a-z-]+\b/i
const LISTY = /\b(?:kinds|types|sorts) of\b|\b[a-z]{4,}s list\b|\blist of\b|\b(?:\d+|two|three|four|five|six|seven) (?:things|mistakes|ways|reasons|tips|steps|signs|rules|lessons|myths)\b/i
const BELIEF = /\b(?:belief|beliefs|myth|myths|misconception|is it true|people think|everyone thinks|they say|wrong about)\b/i
// "how I started" asks for a story, not for steps: it is a plain topic.
const HOWTO = /\bhow to\b|\bhow (?:a|an|the|your|you)\b[^.]*\b(?:made|make|works?|done|do)\b|\bstep by step\b|\bmy routine\b/i
/** The kind of a request, read from its own words. */
export function classifyRequest(note0: unknown): RequestKind {
  const n = String(note0 ?? '').replace(/\s+/g, ' ').trim()
  if (!n) return 'topic'
  if (NEWS.test(n)) return 'news'
  if (COMPARE.test(n)) return 'compare'
  if (LISTY.test(n)) return 'list'
  if (BELIEF.test(n)) return 'belief'
  if (HOWTO.test(n)) return 'how_to'
  // "do this … format with …" points at a reference video; it asks nothing.
  if ((ASKS.test(n) && !/^do (?:this|that|the|a|an)\b/i.test(n)) || /\?\s*$/.test(n)) return 'question'
  return 'topic'
}
/** A line of hers that dates itself as recent: only such a line is an update on file. */
const RECENT_NEWS = /\b(?:this (?:week|month)|today|yesterday|last (?:week|month)|as of|just (?:launched|released|added|changed|shipped|moved|switched|started|updated))\b/i
const CHANGE_LIKE = /\b(?:before|after|used to|now|since|until|no longer|stopped|started|halved|doubled|went from|instead|anymore|finally)\b/i
const SAYS_OPINION = /\bi (?:think|believe|reckon|find|don'?t think|do not think)\b|\bin my (?:experience|view|opinion)\b/i
export interface RequestNeed { kind: Exclude<RequestKind, 'topic'>; /** What is missing, in a few words. */ what: string }
/**
 * ANSWER THE REQUEST (owner, 4 Dec). The request is classified, and her own
 * material must hold the thing that answers it:
 *  - compare: both sides in her own words, or a before and an after;
 *  - list: two or more of the thing listed;
 *  - belief: a stated opinion of hers on it;
 *  - how-to: her own steps or process for it;
 *  - news: outside facts, which Twin never has, so only her own answer;
 *  - question: a line that speaks of what is asked.
 * Returns what is missing, or null when a planned beat can answer it (or the
 * request is a plain topic). The caller asks one question, never pads.
 */
export function requestNeed(note0: unknown, items: readonly WriterItem[], productNames: readonly string[] = []): RequestNeed | null {
  const note = String(note0 ?? '').replace(/\s+/g, ' ').trim()
  const kind = classifyRequest(note)
  if (kind === 'topic') return null
  const answering = requestAnswerer(note, productNames)
  const have = items.filter(answering).length
  switch (kind) {
    // An update she already told (dated in her own words: "this month we changed…") is the update. With none known, she is asked.
    case 'news': return have ? null : { kind, what: 'what changed, in your own words' }
    case 'question': { const u = requestUnanswered(note, items, productNames); return u ? { kind, what: u } : null }
    case 'list': { const g = requestFormatGap(note, items); return g ? { kind, what: g.noun } : null }
    case 'belief': return have ? null : { kind, what: 'what you think about it' }
    case 'how_to': return have ? null : { kind, what: 'your own steps' }
    case 'compare': { const m = compareSides(note); return have ? null : { kind, what: m ? `${m[0]} and ${m[1]}` : 'the before and the after' } }
  }
}
const compareSides = (note: string): [string, string] | null => {
  const m = /\b([a-z-]{3,})\s+(?:or|vs\.?|versus)\s+(?:a |an |the )?([a-z-]{3,})\b/i.exec(note) ?? /\bdifference between (?:a |an |the )?([a-z-]{3,}) and (?:a |an |the )?([a-z-]{3,})\b/i.exec(note)
  return m ? [m[1]!.toLowerCase(), m[2]!.toLowerCase()] : null
}
/** The thing a list request lists ("mistakes list" → "mistakes"), or ''. */
export function listNoun(note0: unknown): string {
  const n = String(note0 ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
  const a = /\b([a-z]{4,}s)\s+list\b/.exec(n) ?? /\blist of (?:[a-z]+\s+){0,2}?([a-z]{4,}s)\b/.exec(n)
  if (a && !FORMAT_WORDS.test(a[1]!)) return a[1]!
  const k = /\b(?:kinds|types|sorts) of ((?:[a-z-]+\s*){1,6})/.exec(n)
  return (k ? k[1]!.trim().split(' ').find((w) => /^[a-z]{4,}s$/.test(w) && !/ss$/.test(w)) : null) ?? ''
}
/**
 * WHETHER A LINE OF HERS ANSWERS THE REQUEST, by the request's kind: both
 * sides of a comparison (or a before and an after), an item of the list, her
 * view on the belief, her steps for the how-to, the answer to the question.
 * One rule for two uses: the gap ("does she have it?") and the plan (a line
 * that answers the request is always planned and is never cut as a repeat;
 * compare-7 requests 45 and 49 lost exactly that line).
 */
export function requestAnswerer(note0: unknown, productNames: readonly string[] = []): (it: WriterItem) => boolean {
  const note = String(note0 ?? '').replace(/\s+/g, ' ').trim()
  const kind = classifyRequest(note)
  const names = new Set(productNames.flatMap((p) => tok(p).map(stemW)))
  const topic = topicWords(note).filter((w) => !names.has(w))
  const stems = (t: string) => new Set(tok(t).map(stemW))
  // A request that is only a product's name plus its format ("the latest Drip Stake update") is about that product.
  const namesProduct = (it: WriterItem) => productNames.some((n) => n.trim() && it.text.toLowerCase().includes(n.trim().toLowerCase()))
  const shares = (it: WriterItem, min: number) => { const have = stems(it.text); return topic.filter((w) => have.has(w)).length >= Math.min(min, Math.max(1, topic.length)) }
  const own = (it: WriterItem) => !it.profile && it.id !== 'note' && !metaInstruction(it.text) && (it.layer === 'fact' || !!it.opinion) && it.origin !== 'offer' && it.origin !== 'urgency'
  const sides = compareSides(note)
  const noun = listNoun(note)
  const listStem = noun ? stemW(noun.replace(/s$/, '')) : ''
  const qKeys = contentOf(note).filter((w) => !names.has(w))
  return (it: WriterItem) => {
    if (!own(it)) return false
    switch (kind) {
      case 'news': return it.layer === 'fact' && !it.opinion && it.origin !== 'product_fact' && (topic.length ? shares(it, 1) : namesProduct(it)) && RECENT_NEWS.test(it.text) && STATES_NEW.test(it.text)
      case 'belief': return (!!it.opinion || SAYS_OPINION.test(it.text)) && shares(it, 2)
      // A HOW-TO NEEDS HER OWN STEPS (the 12b, request 63: a story that shared "first", "winter" and "scarf" with the request counted as its answer).
      // Shared words alone never answer it, and a story never does: only a line of hers that reads as steps, about this request.
      case 'how_to': return it.origin !== 'her_story' && !PAST_EVENT.test(it.text) && shares(it, 1) && (howToLine(it.text) || /process|step|routine|framework/i.test(String(it.field ?? '')) || (it.text.match(/\b(?:first|then|next|finally|after that|step)\b/gi) ?? []).length >= 2 || it.text.split(SENT).filter((x) => wc(x) <= 6).length >= 3)
      case 'compare': {
        if (it.origin === 'product_fact') return false
        if (sides) { const have = stems(it.text); return have.has(stemW(sides[0])) && have.has(stemW(sides[1])) }
        return shares(it, 1) && CHANGE_LIKE.test(it.text)
      }
      case 'list': return !!listStem && it.layer === 'fact' && it.origin !== 'product_fact' && tok(it.text).map((w) => stemW(w.replace(/s$/, ''))).includes(listStem)
      case 'question': { if (it.layer !== 'fact' || !qKeys.length) return false; const have = stems(it.text); return qKeys.filter((k) => have.has(k)).length >= Math.max(1, Math.ceil(qKeys.length * 0.6)) }
      default: return false
    }
  }
}
/** The one question for a request her material cannot answer, by the kind of the request. */
export function requestNeedQuestion(req: FoRequest, need: RequestNeed): FoQuestion | null {
  const note = String(req.note ?? '').replace(/\s+/g, ' ').trim()
  if (!note) return null
  const key = `mn:fo:request:${foSlug(note)}`
  const topic = quote(note.replace(/\?+$/, ''))
  switch (need.kind) {
    case 'question': return requestAnswerQuestion(req)
    case 'list': return requestFormatQuestion(req, need.what)
    case 'compare': return { key, kind: 'opinion', question: `Your request compares ${need.what} (${topic}). In your own words: how do they differ, and who is each one for?` }
    case 'belief': return { key, kind: 'opinion', question: `Your request is about ${topic}. What do you think about it, and what have you seen that makes you think so?` }
    case 'how_to': return { key, kind: 'steps', question: `Your request asks ${topic}. How do you actually do it? Your own steps, in order.` }
    case 'news': return { key, kind: 'opinion', question: `Your request is about something recent (${topic}), and Twin has no outside facts on it. What exactly changed, and what does it mean, in your own words?` }
  }
}
/** The one question for a request her material does not answer. */
export function requestAnswerQuestion(req: FoRequest): FoQuestion | null {
  const note = String(req.note ?? '').replace(/\s+/g, ' ').trim()
  if (!note) return null
  return { key: `mn:fo:request:${foSlug(note)}`, kind: req.product ? 'product_fact' : 'opinion', ...(ASKS.test(note) ? { quick: ['Yes', 'No'] } : {}), question: `Your request asks ${quote(note.replace(/\?+$/, ''))}. What is the true answer, and what do you tell people who ask? Yes or no is fine, or one line in your own words.` }
}
/** The one question for a list her material cannot fill: the items of the list, in her words. */
export function requestFormatQuestion(req: FoRequest, noun: string): FoQuestion | null {
  const note = String(req.note ?? '').replace(/\s+/g, ' ').trim()
  if (!note || !noun) return null
  return { key: `mn:fo:request:${foSlug(note)}`, kind: 'steps', question: `Your request is a list of ${noun} (${quote(note)}), and Twin has none of your own on file. Name the ${noun} you would put in it, one short line each.` }
}
/** The one question for a product with no story of its own: one real moment with that product. */
export function productMomentQuestion(req: FoRequest): FoQuestion | null {
  const name = String(req.product?.name ?? '').trim()
  if (!name) return null
  return { key: `mn:fo:product:${foSlug(name)}:moment`, kind: 'story', question: `Tell one real moment with ${name}: making it, testing it, or someone using it. What happened, and what did you notice?` }
}

// ── 10. THE FINISH ─────────────────────────────────────────────────────────
export interface FinishOpts { /** Filler phrases her last script used: none of them in this one. */ rested?: readonly string[]; productName?: string | null; /** The opening lines of her last scripts (up to 5): this one opens differently. */ recentOpenings?: readonly string[]; /** Required lines (disclosure, sold-out notice): never dropped, never moved off the opening half. */ requiredLines?: readonly string[]; /** The request (topic fit, and the topic-bound question that may open a script). */ note?: string; /** Spoken lines of her last scripts (up to 5). */ recentLines?: readonly string[]; productNames?: readonly string[] }
export interface FinishRecord { /** A time or place of hers joined to its story sentence. */ details_joined?: number; /** A detail or a part-sentence of hers said on its own: dropped. */ details_dropped?: number; /** List sentences put back in their order. */ ordinals_reordered?: number; /** List sentences whose earlier items were not in the script: said without the place, or dropped. */ ordinals_unplaced?: number; /** A line that began "And …" joined back to the sentence before it (or dropped). */ and_joined?: number; /** A line that began "And" and has a subject of its own: said without the "And". */ and_dropped?: number; /** Lines one of her last five scripts already said. */ repeats_recent?: number; /** A yes-or-no request: her line that answers it moved to the opening (T41). */ answer_first?: boolean; /** Fact or opinion lines that do not touch the request. */ off_topic?: number; filler_removed: number; fillers_kept: string[]; duplicates: number; broken: number; clipped_joined: number; moved: number; unanswered_dropped: number; leaks?: number; fragments?: number; opening?: 'fresh' | 'changed' | 'repeat'; /** Product lines past the first two, with a story of hers in the script. */ product_cut?: number; /** A failure line moved before its fix. */ failure_first?: number; /** The opening is a fact-free question to the viewer (every opening beat of hers had opened a recent script). */ craft_opening?: boolean }
/** A spoken line has a subject and a verb. */
const SUBJECT = /\b(?:i|we|you|she|he|they|it|this|that|these|those|there|here|my|our|your|her|his|their|the|a|an|what|who|why|how|every|each|some|most|one|no|nobody|people|let|stay|listen|hear|watch|want|tell|look|try|stop|start|keep|take|make|ask|read|check|save|follow|tap|get|go|come|do|don't)\b/i
/** A name opening the sentence ("Calm Cream costs…"), not a lone participle ("Frustrated."). */
const NAME_SUBJECT = /^[A-Z][a-z]+(?<!ed|ing)(?:\s+[A-Z][a-z]+)*\s+[a-z]/
export function subjectAndVerb(sentence: string): boolean {
  const t = String(sentence ?? '').trim()
  return wc(t) >= 3 && VERBISH.test(t) && (SUBJECT.test(t) || NAME_SUBJECT.test(t))
}
/** A line that is itself a list ("My carving order: rough shape with the axe, the bowl with the hook knife, and the handle last."). */
/** A name opening a clause ("FlowDesk is $12 per month…", "Root Mix holds water…"). */
const NAME_CLAUSE = /^(?:[A-Z][A-Za-z0-9'-]+\s+){1,3}(?:is|are|was|were|has|had|have|does|did|can|will|costs?|holds?|comes?|ships?|takes?|makes?|keeps?|works?|uses?|needs?|lasts?|gets?|gives?|helps?|fits?|starts?|runs?|sells?|includes?)\b/
const LIST_LINE = /^[^:]{3,60}:\s*[^,]+,[^,]+/
/** A short noun subject, then a verb, then not a preposition ("Acrylic shows every mistake"; not "Forwarding rules to each person"). */
const NOUN_CLAUSE = /^(?:[A-Za-z'-]+,?\s+){0,4}(?:[a-z]{3,}s|is|are|was|were|has|had)\s+(?!(?:to|of|for|with|in|on|at|from|by|and|or|ago)\b)[a-z]/i
/** An imperative to the viewer is a whole sentence ("Save this for your next label check.", "Check the bottom of yours tonight."). */
const IMPERATIVE = /^(?:so,?\s+)?(?:save|check|try|tell|comment|follow|share|watch|keep|turn|look at|take|write|start|stop|ask|pick|choose|read|test|wax|tag|find)\s+(?:this|that|it|yours?|the|a|an|every|one|me|before|for|your|them)\b/i
const PRONOUN_VERB = /\b(?:i|we|they|she|he|it|you|nobody|everyone|everybody|someone|no one)\s+(?:(?:just|still|never|always|also|only|really|all|both|then|now|finally|even)\s+)?(?!(?:and|or|but|with|at|in|on|of|for|to|from|by|the|a|an|my|our|your|their|his|her)\b)[a-z]{2,}\b/i
/** Owner, 10 Dec: a spoken clause, a subject and a verb ("I run a two-person support desk." counts; "Three summers ago, at my kitchen table." does not). */
export function spokenClause(sentence: string): boolean {
  const t = String(sentence ?? '').trim()
  return subjectAndVerb(t) || (wc(t) >= 2 && PRONOUN_VERB.test(t))
}
/** The first spoken sentence of a script line. */
const firstSentence = (line: string) => String(line ?? '').split(SENT).map((x) => x.trim()).filter(Boolean)[0] ?? ''
/** Two openings are the same line: word for word, nearly so, or one saying all of the other. */
export function sameOpening(a: string, b: string): boolean {
  const x = firstSentence(a), y = firstSentence(b)
  if (!x || !y) return false
  return normT(x) === normT(y) || nearDuplicate(x, y) || overlap(x, y) >= 0.7
}
/** What follows a leading "And" has a subject of its own ("And it grew four new leaves."). */
const AND_SUBJECT = /^(?:then\s+|so\s+|now\s+)?(?:i|we|you|she|he|they|it|this|that|these|those|there|my|our|your|her|his|their|the|a|an|every|each|some|most|one|no|nobody|everyone|nothing|[A-Z][a-z]+)\b/
const PROMISED = /\ba few (things|ways|reasons|mistakes|steps|tips|checks|rules|lessons|signs|habits|questions)\b/i
/**
 * The finished script. No fact is added: filler out (each phrase at most once,
 * none her last script used), her number put back where a pass blurred it, a
 * product line said as its planned sentence, a broken line replaced by her
 * planned words or dropped, a repeated line dropped, an answer after the
 * story it belongs to, a clipped line joined to its neighbour, the product's
 * name not repeated line after line, and the ending on her own line, then
 * the call to action.
 */
/**
 * OFF-TOPIC LEAD → ASK (Quill fix 2, 12 Dec). Word overlap cannot tell whether her story is about the request (offline: 10 of 38
 * flagged, most of them good stories), so one tiny yes/no model call decides. A "no" makes the gap step leave that story out as
 * the lead, and with no fitting story she is asked for one (the existing first-story question). Fail-open: no answer = it fits.
 * Offline (live-38 + Slice set, flash-lite): 9 of 63 flagged; those scripts averaged 4.4 against ~5.9.
 */
export const LEAD_FIT_SYSTEM = 'You check a short-video plan. Given the creator\'s REQUEST (what the video is about) and the STORY of hers picked to lead it, answer whether the story is about the request\'s topic closely enough that a viewer would see the link. Reply ONLY JSON {"fits":true|false,"why":"few words"}.'
export function leadFitUser(note: unknown, story: unknown): string { return `REQUEST: ${String(note ?? '').trim()}\nSTORY: ${String(story ?? '').trim()}` }
/** true / false from the model's reply; null when it cannot be read (the caller then keeps the story). */
export function parseLeadFit(text: unknown): boolean | null {
  try { const j = JSON.parse(String(text ?? '')) as { fits?: unknown }; return typeof j.fits === 'boolean' ? j.fits : null } catch { return null }
}
/**
 * ONE THREAD, CHECKED ON THE WRITTEN SCRIPT (finish plan 19 Dec, lane D; owner 13 Dec "one main thread").
 * The grader's top complaint on low scripts is drift: a tip, a fact, an opinion or a second story the viewer cannot link
 * to the request (A1 run: n62 washing instructions in a yarn lesson, n66 label reading in a patch-test lesson, n45 factory
 * anecdotes in "balm or cream"). Word-overlap rules could not tell drift from a needed line (replay 19 Dec: price lines,
 * CTAs and method steps were flagged), so one flash-lite call names the off-thread lines and code cuts them under guards.
 * Fail-open: no answer, nothing cut. Replaces the old oneStory cut the final path skipped.
 */
export const ONE_THREAD_SYSTEM = 'You edit a short talking-head video script. You get the creator\'s REQUEST (what the video is about), its GOAL, and the script as numbered LINES. List the lines that leave the script\'s one thread: a line about a different subject than the request and the script\'s main story, which a viewer would not connect to them (an unrelated tip, fact, opinion, or a second story about something else). A line that sets up, tells, explains, proves or pays off the request or the main story is ON the thread, and so are the product\'s name, offer, price and the call to action. When unsure, leave the line on. Reply ONLY JSON {"off":[line numbers]}.'
export function oneThreadUser(note: unknown, goal: unknown, lines: readonly string[]): string {
  return `REQUEST: ${String(note ?? '').trim()}\nGOAL: ${String(goal ?? '').trim() || 'not given'}\nLINES:\n${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}`
}
/** The off-thread line numbers (1-based, in range, deduped); null when the reply cannot be read (the caller then cuts nothing). */
export function parseOneThread(text: unknown, n: number): number[] | null {
  try {
    const j = JSON.parse(String(text ?? '')) as { off?: unknown }
    if (!Array.isArray(j.off)) return null
    return [...new Set(j.off.map((x) => Number(x)).filter((x) => Number.isInteger(x) && x >= 1 && x <= n))].sort((a, b) => a - b)
  } catch { return null }
}
/** The spoken lines the check reads, in order (the numbers it answers with are their places, from 1). */
export function oneThreadLines(beats: ReadonlyArray<{ line?: unknown }>): string[] {
  return beats.map((b) => (typeof b?.line === 'string' ? b.line.trim() : '')).filter(Boolean)
}
export const ONE_THREAD_MAX_SHARE = 1 / 3
/**
 * Cuts the lines the one-thread check named. Never the first spoken line, never the call to action, never a line of her
 * lead story or its answers, never more than a third of the spoken lines, and never below the thin bar: when the guards
 * would leave too little, nothing is cut. Returns the cut count.
 */
export function cutOffThread<B extends { section?: unknown; line?: unknown; source_ids?: unknown }>(beats: readonly B[], off: readonly number[] | null, plan: BeatPlan): { beats: B[]; cut: number; named: number } {
  const named = off?.length ?? 0
  if (!named) return { beats: [...beats], cut: 0, named }
  const leadSources = new Set(plan.beats.filter((pb) => plan.lead && pb.story === plan.lead).map((pb) => pb.source))
  const drop = new Set<number>()
  let k = 0
  beats.forEach((b, i) => {
    if (!(typeof b?.line === 'string' && b.line.trim())) return
    k++
    if (k === 1 || !off!.includes(k) || String(b.section ?? '') === 'CTA') return
    const srcs = Array.isArray(b.source_ids) ? b.source_ids.map(String) : []
    if (srcs.some((x) => leadSources.has(x))) return
    drop.add(i)
  })
  if (!drop.size || drop.size > Math.floor(k * ONE_THREAD_MAX_SHARE)) return { beats: [...beats], cut: 0, named }
  const out = beats.filter((_, i) => !drop.has(i))
  if (finalScriptThin(out).thin) return { beats: [...beats], cut: 0, named }
  return { beats: out, cut: drop.size, named }
}
export function finishScript<B extends { section?: unknown; line?: unknown; source_ids?: unknown }>(beats: readonly B[], plan: BeatPlan, opts: FinishOpts = {}): { beats: B[]; record: FinishRecord } {
  const rec: FinishRecord = { filler_removed: 0, fillers_kept: [], duplicates: 0, broken: 0, clipped_joined: 0, moved: 0, unanswered_dropped: 0, leaks: 0, fragments: 0, opening: 'fresh' }
  // Her own short lines ("Same message, two cards.") may stand without a verb; nothing else may.
  const requiredF = new Set((opts.requiredLines ?? []).map((x) => normT(x)).filter(Boolean))
  const herSentences = new Set(plan.beats.flatMap((pb) => pb.text.split(SENT).map((x) => normT(x)).filter(Boolean)))
  const bySource = new Map<string, PlanBeat>()
  for (const pb of plan.beats) if (!bySource.has(pb.source)) bySource.set(pb.source, pb)
  const productBeats = plan.beats.filter((x) => x.role === 'product')
  const name = String(opts.productName ?? '').trim()
  type L = { b: B; sents: string[]; role: PlanRole | null; story: string | null; srcs: string[]; item?: boolean }
  const rows: L[] = []
  // A beat with no spoken line stays in front of the spoken beat it preceded.
  const passthrough: Array<{ b: B; before: number }> = []
  for (const b of beats) {
    const raw = typeof b?.line === 'string' ? b.line.trim() : ''
    if (!raw) { passthrough.push({ b, before: rows.length }); continue }
    const srcs = Array.isArray(b.source_ids) ? b.source_ids.map(String) : []
    const pb = srcs.map((s) => bySource.get(s)).find(Boolean) ?? plan.beats.find((x) => normT(x.text) === normT(raw)) ?? null
    rows.push({ b, sents: raw.split(SENT).map((x) => x.trim()).filter(Boolean), role: pb?.role ?? null, story: pb?.story ?? null, srcs, item: pb?.item != null })
  }
  // 0. A SHORT SENTENCE OF HER STORY IS SAID WITH ITS STORY (owner, 10 Dec): a beat of one short sentence ("Fixed it live.") that follows
  // a beat of the same story is said in that beat, as its own sentence (never glued into another), so it is not a stand-alone fragment.
  for (let k = rows.length - 1; k > 0; k--) {
    const r = rows[k]!, prev = rows[k - 1]!
    if (!r.story || r.story !== prev.story || r.role === 'cta' || prev.role === 'cta' || r.item || r.sents.length !== 1 || wc(r.sents[0]!) >= FINAL_MIN_LINE_WORDS) continue
    prev.sents = [...prev.sents, ...r.sents]
    prev.srcs = [...new Set([...prev.srcs, ...r.srcs])]
    rows.splice(k, 1)
  }
  // ...and one that OPENS its story's beats (no beat of that story before it) is said with the beat after it, as its first sentence.
  for (let k = 0; k < rows.length - 1; k++) {
    const r = rows[k]!, next = rows[k + 1]!
    if (!r.story || r.story !== next.story || r.role === 'cta' || next.role === 'cta' || r.item || r.sents.length !== 1 || wc(r.sents[0]!) >= FINAL_MIN_LINE_WORDS) continue
    next.sents = [...r.sents, ...next.sents]
    next.srcs = [...new Set([...r.srcs, ...next.srcs])]
    rows.splice(k, 1); k--
  }
  // 1. Filler: each phrase at most once, never one her last script used.
  const used = new Set<string>()
  const rested = new Set((opts.rested ?? []).map((x) => x.toLowerCase()))
  for (const r of rows) {
    if (r.role === 'cta') continue
    // Her "mind you" may be said once in a script, never inside a product fact.
    r.sents = r.sents.map((s) => { const t = r.role === 'product' ? stripFillers(s) : stripFillers(s, { used, rested }); if (t !== tidy(s)) rec.filler_removed++; return t }).filter(Boolean)
  }
  rec.fillers_kept = [...used]
  // 2. Her number, where a pass turned it into "a few".
  for (const r of rows) r.sents = r.sents.map((s) => {
    const m = PROMISED.exec(s)
    if (!m) return s
    const her = plan.beats.map((pb) => new RegExp(`\\b(two|three|four|five|six|[2-6])\\s+${m[1]}\\b`, 'i').exec(pb.text)).find(Boolean)
    return her ? s.replace(PROMISED, `${her[1]!.toLowerCase()} ${m[1]}`).replace(/\bthe same a few\b/i, 'the same few') : s.replace(/\bthe same a few\b/i, 'the same few')
  })
  // 3. A product line is its planned sentence; any other broken line gives way to her planned words.
  // Her own planned sentence with a short noun subject and a verb ("Wool forgives uneven tension.", "A first winter scarf wants
  // plain wool, not a blend.") is a clause, though no pronoun starts it (offline real6/7, request 62). Never an answer's detail.
  const herSents = new Set(plan.beats.flatMap((pb) => pb.text.split(SENT).map((x) => normT(x)).filter(Boolean)))
  const herText = plan.beats.map((pb) => normT(pb.text)).join(' | ')
  const herClause = (s: string, role: string | null) => role !== 'answer' && wc(s) >= 3 && (herSents.has(normT(s)) || (!!plan.writerOrder && herText.includes(normT(s)))) && !timeFragment(s) && !/^(?:one|two|three|four|five|six|seven|eight|nine|ten|\d)/i.test(s) && NOUN_CLAUSE.test(s)
  for (const r of rows) {
    if (r.role === 'cta') continue
    // NO LEAKS, NO FRAGMENTS: internal instruction text never ships; a line that is
    // not one of her own short lines needs a subject and a verb (a question aside).
    r.sents = r.sents.filter((s) => {
      if (metaInstruction(s)) { rec.leaks = (rec.leaks ?? 0) + 1; return false }
      if (/\?\s*$/.test(s) || requiredF.has(normT(s))) return true
      // NO FRAGMENT SHIPS (owner, 10 Dec: "Three summers ago, at my kitchen table."). A sentence with no subject and verb goes, even
      // when it is her own; a stand-alone beat under 6 words goes too, unless it is a list item or a product or offer line.
      // "First, answering from personal accounts.": an item of her own list ("…inboxes. Answering from personal accounts. No saved replies.") said in its place.
      const placed = /^(?:first|second|third|fourth|fifth|next|last|finally),\s+(.+)$/i.exec(s)
      const listItem = !!r.item || (plan.shape === 'list' && listOrdinal(s) != null) || LIST_LINE.test(s) || (!!placed && !!plan.writerOrder && wc(placed[1]!) >= 2 && herText.includes(normT(placed[1]!)))
      // A short sentence that is one of several of her planned beat ("I unpicked it twice.") is not a stand-alone beat.
      const pbText = r.srcs.map((x) => bySource.get(x)?.text).find(Boolean) ?? ''
      // …or one item of her own list sentence said on its own ("Warping takes longer than weaving."), in a widened plan.
      const ofLonger = (pbText.split(SENT).filter((x) => x.trim()).length > 1 || (!!plan.writerOrder && normT(pbText) !== normT(s) && (spokenClause(s) || NOUN_CLAUSE.test(s)))) && normT(pbText).includes(normT(s))
      if (!listItem && r.role !== 'product' && (!(spokenClause(s) || NAME_CLAUSE.test(s) || IMPERATIVE.test(s) || herClause(s, r.role)) || (r.sents.length === 1 && !ofLonger && wc(s) < FINAL_MIN_LINE_WORDS))) { rec.fragments = (rec.fragments ?? 0) + 1; return false }
      return true
    })
    r.sents = r.sents.flatMap((s) => {
      const isProduct = r.role === 'product'
      // "The Moss Bowl is…", "Each one holds about 20 oz…" name her product as well as "Moss Bowl is…" (offline real12, request 38).
      const bad = brokenSentence(s) || (isProduct && (!VERBISH.test(s) || (!!name && !new RegExp(`^(?:(?:the\\s+)?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|it|each one|this one|every one)\\b`, 'i').test(s.replace(/^(?:the|each|every|one|a|this)\s+/i, '')) && !/^(?:the|this|that|each|every|my|our)\s+[a-z]+(?:\s+[a-z]+)?\s+(?:is|are|was|has|holds|comes|costs)\b/i.test(s))))
      if (!bad) return [s]
      rec.broken++
      const pool = (isProduct ? productBeats : plan.beats.filter((x) => r.srcs.includes(x.source))).filter((x) => !brokenSentence(x.text))
      const best = pool.map((x) => ({ x, o: overlap(s, x.text) })).sort((p, q) => q.o - p.o)[0]
      return best && best.o > 0 ? [best.x.text] : []
    })
  }
  // 3b. NO LINE STARTS WITH "And …" (the 12, request 96: "…on my balcony. And tested it on twelve of my own plants…").
  // A sentence of hers that was cut in two is said as she said it. Any other "And" with no subject joins the sentence before it, or goes.
  {
    let host: { r: L; i: number } | null = null
    for (const r of rows) {
      if (r.role === 'cta') { host = null; continue }
      for (let i = 0; i < r.sents.length; i++) {
        const s = r.sents[i]!
        const m = /^and\b,?\s+(.+)$/i.exec(s)
        if (!m) { host = { r, i }; continue }
        const rest = m[1]!
        const before = host ? host.r.sents[host.i]!.replace(/[.!?]+$/, '') : ''
        const hers = before ? plan.beats.filter((x) => x.role !== 'cta').flatMap((x) => [x.text, ...x.text.split(SENT)]).find((t) => normT(t) === normT(`${before} and ${rest}`)) : undefined
        if (host && hers) { host.r.sents[host.i] = hers; host.r.srcs = [...new Set([...host.r.srcs, ...r.srcs])]; r.sents[i] = ''; rec.and_joined = (rec.and_joined ?? 0) + 1; continue }
        // A line with a subject of its own (the 12d, request 112: "And a client of mine found…") is said without the "And".
        if (AND_SUBJECT.test(rest)) { r.sents[i] = rest.charAt(0).toUpperCase() + rest.slice(1); host = { r, i }; rec.and_dropped = (rec.and_dropped ?? 0) + 1; continue }
        // NEVER GLUED (owner, 10 Dec): an "And …" piece that is not her own sentence is not joined onto another line; it goes.
        r.sents[i] = ''
        rec.fragments = (rec.fragments ?? 0) + 1
      }
      r.sents = r.sents.filter(Boolean)
    }
  }
  // 3c. A DETAIL OF HERS IS NOT A LINE ON ITS OWN (compare-8: "Just me, and a pharmacist who told me to stop.", "Within one hour, and it
  // took four days to settle.", "The loom was the grandmother's.", "That was an evening last autumn.", "It was early this year."). Her answer
  // that is only a time, a place or who was there is never joined to another sentence (owner, 10 Dec): a whole clause stays, the rest goes.
  {
    for (const r of rows) {
      if (r.role === 'cta' || r.role === 'product') continue
      for (let i = 0; i < r.sents.length; i++) {
        const t = r.sents[i]!
        const frag = !answerDetail(t, r.srcs) && timeFragment(t)
        if (frag) {
          // NEVER GLUED (owner, 10 Dec): a time said on its own ("The spring after we launched.") is dropped, never joined into another sentence.
          rec.details_dropped = (rec.details_dropped ?? 0) + 1
          r.sents[i] = ''
          continue
        }
        const kind = answerDetail(t, r.srcs)
        if (!kind) continue
        // NEVER GLUED (owner, 10 Dec: "It was just me, with the notebook…"): a detail of hers is never joined into another sentence.
        // Said on its own it leans on a sentence it is not in ("It was just me."), so it goes.
        rec.details_dropped = (rec.details_dropped ?? 0) + 1
        r.sents[i] = ''
      }
      r.sents = r.sents.filter(Boolean)
    }
  }
  // 4. The request's own question, when her material does not answer it.
  if (plan.unanswered) for (const r of rows) r.sents = r.sents.filter((s) => { const drop = /\?\s*$/.test(s) && saysBeat(s, plan.unanswered!) >= 0.5; if (drop) rec.unanswered_dropped++; return !drop })
  // 5. Said once. Of two lines that say the same, the one with less filler stays, then the fuller one, in the first one's place.
  const kept: Array<{ r: L; i: number }> = []
  for (const r of rows) {
    if (r.role === 'cta') continue
    for (let i = 0; i < r.sents.length; i++) {
      const s = r.sents[i]!
      const hit = kept.find((k) => nearDuplicate(k.r.sents[k.i]!, s))
      if (!hit) { kept.push({ r, i }); continue }
      const first = hit.r.sents[hit.i]!
      const better = fillersIn(s).length < fillersIn(first).length || (fillersIn(s).length === fillersIn(first).length && wc(s) >= wc(first) + 3)
      if (better) hit.r.sents[hit.i] = s
      r.sents[i] = ''
      rec.duplicates++
    }
  }
  for (const r of rows) r.sents = r.sents.filter(Boolean)
  // 5a. ONE EVENT, ONE TELLING (owner, 10 Dec): in a widened plan, a later line whose words are mostly the words of an earlier line (or
  // the other way round) tells it again: "We once paid for a big help desk for three months…" then "My partner and I spent three months
  // paying for that big help desk." (the blind grader's top flow complaint in offline real15). The later one goes.
  if (plan.writerOrder) {
    const words = (t: string) => new Set(contentOf(t).map(normW).filter((w) => w.length >= 3))
    const said: Array<Set<string>> = []
    for (const r of rows) {
      if (r.role === 'cta' || r.role === 'product') continue
      r.sents = r.sents.filter((s) => {
        if (/\?\s*$/.test(s) || requiredF.has(normT(s))) return true
        const w = words(s)
        const again = w.size >= 4 && said.some((p) => { const small = p.size <= w.size ? p : w, big = small === p ? w : p; return small.size >= 4 && [...small].filter((x) => big.has(x)).length / small.size >= 0.75 })
        if (again) { rec.duplicates++; return false }
        said.push(w)
        return true
      })
    }
  }
  // 5a2. A YES-OR-NO REQUEST IS ANSWERED FIRST (owner, T41): "can a Moss Bowl go in the microwave" opens on her line that answers
  // it, said plainly, before anything else. (When nothing of hers answers it, the plan marked it unanswered and nothing here moves.)
  if (!plan.unanswered && yesNoRequest(opts.note)) {
    const body = rows.filter((r) => r.role !== 'cta')
    const hit = body.flatMap((r) => r.sents.map((x, i) => ({ r, i, x }))).find((c) => answersYesNo(opts.note ?? '', c.x, opts.productName ? [opts.productName] : []))
    const first = body.find((r) => r.sents.length)
    if (hit && first && !(hit.r === first && hit.i === 0)) {
      hit.r.sents.splice(hit.i, 1)
      first.sents.unshift(hit.x)
      rec.answer_first = true
    }
  }
  // 5b. PRODUCT CLOSE (owner, 8 Dec): with a story of hers in the script, her product is one or two spoken lines, then the call to action.
  if (plan.beats.some((x) => x.role !== 'product' && x.role !== 'cta')) {
    // Her price is the line a sale needs most (the blind grader marked 5 sell scripts "no price" in offline real13): when product
    // lines must go, the price line stays and a line without a number goes first.
    const all = rows.filter((r) => r.role === 'product').flatMap((r) => r.sents.map((x) => ({ r, x })))
    if (all.length > FINAL_PRODUCT_LINES) {
      const price = all.find((c) => /[$€£]|\b(?:dollars?|usd|eur|euros?|gbp|pounds?|price[ds]?|costs?)\b/i.test(c.x) && numbersOf(c.x).length > 0)
      const keep = new Set(all.slice(0, FINAL_PRODUCT_LINES).map((c) => c.x))
      if (price && !keep.has(price.x)) { keep.delete(all.slice(0, FINAL_PRODUCT_LINES).reverse().find((c) => !numbersOf(c.x).length)?.x ?? all[FINAL_PRODUCT_LINES - 1]!.x); keep.add(price.x) }
      for (const r of rows) {
        if (r.role !== 'product') continue
        r.sents = r.sents.filter((x) => { if (keep.has(x)) return true; rec.product_cut = (rec.product_cut ?? 0) + 1; return false })
      }
    }
  }
  // (Nothing is cut here for repeats or topic fit: those rules run once, at the
  // plan, before the ask-or-write decision. A cut after the plan made scripts
  // thin with no question asked; compare-7, 19 stops of 38.)
  // 5c. The call to action is one beat of its own: a line that carries it with other words is split.
  const ctaPlan = plan.beats.find((x) => x.role === 'cta') ?? null
  if (ctaPlan) {
    let had = false
    for (const r of rows) {
      const before = r.sents.length
      r.sents = r.sents.filter((x) => !(normT(x) === normT(ctaPlan.text) || (r.role !== 'cta' && overlap(x, ctaPlan.text) >= 0.8 && /https?:\/\/|\blink\b/i.test(x))))
      if (r.sents.length !== before || r.role === 'cta') { had = true; if (r.role === 'cta') r.sents = [] }
    }
    if (had) rows.push({ b: { section: 'CTA', line: ctaPlan.text, source_ids: [ctaPlan.source] } as unknown as B, sents: [ctaPlan.text], role: 'cta', story: null, srcs: [ctaPlan.source] })
  }
  let live = rows.filter((r) => r.sents.length)
  // 6. Order: an answer after the story it belongs to; the call to action last.
  // A widened plan keeps the writer's order here too (offline real11: an answer moved after its story turned the story backwards).
  if (!plan.writerOrder) for (const r of [...live]) {
    if (r.role !== 'answer' || !r.story) continue
    const at = live.indexOf(r)
    const mine = live.map((x, i) => ({ x, i })).filter(({ x }) => x !== r && x.story === r.story && (x.role === 'lead' || x.role === 'support'))
    if (mine.length && mine.every(({ i }) => i > at)) { live.splice(at, 1); live.splice(live.indexOf(mine[mine.length - 1]!.x) + 1, 0, r); rec.moved++ }
  }
  // THE PLAN'S ORDER IS THE SCRIPT'S ORDER: each line sits where the beat it
  // voices sits in the plan, so a setup always comes before what follows it
  // ("That support email is why…" opened compare-7 request 8, before the email
  // itself), and the product lines stay together near the end. A required
  // line (no planned beat) stays with the line before it.
  // A widened plan (the writer chose the order: hook first, then the story in
  // its own order) keeps the writer's order: the plan's order put the hook and
  // the story's turn back in the middle (quality thread, 10 Dec, offline real3).
  if (!plan.writerOrder) {
    // Inside one planned beat (an answer of three sentences is one beat), her sentences keep her own order
    // (the 12, request 63: "Slowly, it came right." opened the script, before the scarf it is about).
    const posIn = (sn: string, beatText: string): number => {
      const parts = beatText.split(SENT)
      if (parts.length < 2) return 0
      const c = parts.map((t, at) => ({ at, o: Math.max(saysBeat(t, sn), overlap(sn, t)) })).sort((x, y) => y.o - x.o || x.at - y.at)[0]!
      return c.o > 0 ? c.at : 0
    }
    const planN = (r: L): { n: number; pos: number } | null => {
      let best: { n: number; pos: number } | null = null
      for (const sn of r.sents) {
        const c = plan.beats.filter((x) => x.role !== 'cta').map((x) => ({ n: x.n, text: x.text, o: Math.max(saysBeat(sn, x.text), overlap(sn, x.text)), src: r.srcs.includes(x.source) ? 1 : 0 })).filter((x) => x.o >= 0.5).sort((x, y) => y.src - x.src || y.o - x.o || x.n - y.n)[0]
        if (!c) continue
        const pos = posIn(sn, c.text)
        if (best === null || c.n < best.n || (c.n === best.n && pos < best.pos)) best = { n: c.n, pos }
      }
      return best
    }
    let prev = { n: 0, pos: 0 }
    const ranked = live.filter((r) => r.role !== 'cta').map((r, i) => { const k = planN(r) ?? prev; prev = k; return { r, i, k: k.n, pos: k.pos } })
    const sorted = [...ranked].sort((x, y) => x.k - y.k || x.pos - y.pos || x.i - y.i)
    if (sorted.some((x, i) => x.r !== ranked[i]!.r)) {
      rec.moved++
      // The section names stay where they were: the first line is still the opening.
      const sections = ranked.map((x) => x.r.b.section)
      sorted.forEach((x, i) => { x.r.b = { ...x.r.b, section: sections[i] } })
      live = [...sorted.map((x) => x.r), ...live.filter((r) => r.role === 'cta')]
    }
  }
  // 6b. FAILURE BEFORE FIX (owner, 8 Dec): in one story, what went wrong is said before what fixed it. (A widened plan: the writer told it in order.)
  if (!plan.writerOrder) {
    const body = live.filter((r) => r.role !== 'cta' && r.role !== 'product')
    const sections = body.map((r) => r.b.section)
    let changed = false
    for (let j = 1; j < body.length; j++) {
      const fail = body[j]!
      if (!fail.story || !failureLine(fail.sents.join(' '))) continue
      // Never before the story's own first line: only a fix told later in the story gives way.
      const firstOf = body.findIndex((x) => x.story === fail.story)
      const i = body.findIndex((x, k) => k < j && k > firstOf && fixLine(x.sents.join(' ')) && x.story === fail.story)
      if (i < 0) continue
      body.splice(j, 1); body.splice(i, 0, fail); changed = true
    }
    if (changed) {
      body.forEach((r, k) => { r.b = { ...r.b, section: sections[k] } })
      let k = 0
      live = live.map((r) => (r.role !== 'cta' && r.role !== 'product' ? body[k++]! : r))
      rec.moved++; rec.failure_first = (rec.failure_first ?? 0) + 1
    }
  }
  const ctas = live.filter((r) => r.role === 'cta')
  if (ctas.length && live.slice(-ctas.length).some((r) => r.role !== 'cta')) rec.moved++
  live = [...live.filter((r) => r.role !== 'cta'), ...ctas]
  // 7. A clipped line joins the line before it (or the next, when it is first).
  for (let i = 0; i < live.length; i++) {
    const r = live[i]!
    if (r.role === 'cta' || !clippedLine(r.sents.join(' '))) continue
    const prev = i > 0 && live[i - 1]!.role !== 'cta' ? live[i - 1]! : null
    const next = !prev && i + 1 < live.length && live[i + 1]!.role !== 'cta' ? live[i + 1]! : null
    const host = prev ?? next
    if (!host) continue
    host.sents = prev ? [...host.sents, ...r.sents] : [...r.sents, ...host.sents]
    host.srcs = [...new Set([...host.srcs, ...r.srcs])]
    live.splice(i, 1); i--
    rec.clipped_joined++
  }
  // 8. OPENING VARIETY, WITHOUT BREAKING THE ORDER (owner, 4 Dec). A script may
  // tell a story a recent script told, but it may not open on the same line.
  // The lead is rotated at the story choice. If the opening still repeats, her
  // point (a fact or her view that stands alone) opens, else the supporting
  // story goes first as a whole. A later line of the same story is never
  // pulled to the front (compare-7 requests 10, 31, 44 and 67 opened on a
  // consequence: "Every new customer gets a call now.").
  const recentOpen = (opts.recentOpenings ?? []).filter((x) => String(x ?? '').trim())
  if (recentOpen.length && live.length) {
    const repeats = (r: L) => recentOpen.some((o) => sameOpening(r.sents.join(' '), o))
    if (repeats(live[0]!)) {
      const opens = (r: L) => r.role !== 'cta' && r.role !== 'product' && !repeats(r) && canOpen(r.sents[0] ?? '')
      // Her view or a plain fact opens before her steps for something do.
      const points = live.slice(1).filter((r) => (r.role === 'fact' || r.role === 'opinion') && opens(r))
      const point = points.find((r) => !howToLine(r.sents.join(' '))) ?? points[0]
      const sup = live.slice(1).find((r) => r.role === 'support')
      const sections = live.map((r) => r.b.section)
      if (point) { live.splice(live.indexOf(point), 1); live.unshift(point) }
      else if (sup && opens(sup)) { const block = live.filter((r) => r.story === sup.story && r.role !== 'cta'); live = [...block, ...live.filter((r) => !block.includes(r))] }
      // A script of product facts only: another of the facts opens (they do not lean on each other).
      else if (live[0]!.role === 'product') { const other = live.slice(1).find((r) => r.role === 'product' && !repeats(r)); if (other) { live.splice(live.indexOf(other), 1); live.unshift(other) } }
      if (!repeats(live[0]!)) { live.forEach((r, i) => { r.b = { ...r.b, section: sections[i] } }); rec.opening = 'changed'; rec.moved++ } else rec.opening = 'repeat'
    }
  }
  // 9. The product is named once in a run of its lines; after that it is "It".
  if (name) {
    const re = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(?=(?:is|has|comes|[a-z]+s)\\b)`)
    let prevNamed = false
    for (const r of live) {
      if (r.role === 'cta') { prevNamed = false; continue }
      r.sents = r.sents.map((s) => { const named = re.test(s); const out = named && prevNamed ? s.replace(re, 'It ') : s; prevNamed = named; return out })
    }
  }
  // 9b. LISTED ORDINALS IN ORDER (the 12c: request 95 said the second, third, then first mistake; request 112 opened a how-to on "The second
  // mistake …" with no first). Her list sentences keep their places, lowest first. One whose earlier items are not in the script is said
  // without its place when it is her own sentence ("One mistake is …"), and dropped when it is not.
  {
    const at: Array<{ r: L; i: number; k: number; noun: string }> = []
    for (const r of live) { if (r.role === 'cta') continue; r.sents.forEach((s, i) => { const o = listOrdinal(s); if (o) at.push({ r, i, ...o }) }) }
    for (const noun of new Set(at.map((x) => x.noun))) {
      const g = at.filter((x) => x.noun === noun)
      const sorted = [...g].sort((a, b) => a.k - b.k)
      if (sorted.some((x, j) => x !== g[j])) {
        const texts = sorted.map((x) => ({ t: x.r.sents[x.i]!, srcs: x.r.srcs, one: x.r.sents.length === 1 }))
        g.forEach((x, j) => { x.r.sents[x.i] = texts[j]!.t; if (x.r.sents.length === 1 && texts[j]!.one) x.r.srcs = texts[j]!.srcs })
        rec.ordinals_reordered = (rec.ordinals_reordered ?? 0) + 1
      }
      const have = new Set(g.map((x) => x.k))
      for (const x of g) {
        const t = x.r.sents[x.i]!
        const o = listOrdinal(t)
        if (!o) continue
        let gap = false
        for (let j = 1; j < o.k; j++) if (!have.has(j)) gap = true
        if (!gap) continue
        x.r.sents[x.i] = herSentences.has(normT(t)) || plan.beats.some((pb) => normT(pb.text).includes(normT(t))) ? withoutListOrdinal(t) : ''
        rec.ordinals_unplaced = (rec.ordinals_unplaced ?? 0) + 1
      }
    }
    for (const r of live) r.sents = r.sents.filter(Boolean)
    live = live.filter((r) => r.sents.length)
  }
  // THE CALL TO ACTION IS LAST, whatever moved above.
  live = [...live.filter((r) => r.role !== 'cta'), ...live.filter((r) => r.role === 'cta').slice(0, 1)]
  // 4. NEVER A SPOKEN URL: "link in bio".
  // The call to action on file is said as a spoken sentence in a widened plan ("Calm Cream, 50 ml jar, link in bio" → "Calm Cream is at
  // the link in my bio."): the caption form read as ad copy to the blind grader (offline real13, 5 scripts). No fact is added.
  const out = live.map((r) => ({ ...r.b, line: r.sents.map((x) => (r.role === 'cta' && plan.writerOrder ? spokenCta(spokenLink(x), opts.productName ?? null) : spokenLink(x))).join(' '), ...(r.srcs.length ? { source_ids: r.srcs } : {}) }) as B)
  const beatsOut: B[] = [...out]
  for (const pt of [...passthrough].reverse()) {
    const next = rows[pt.before]
    const at = next ? live.indexOf(next) : -1
    if (at >= 0) beatsOut.splice(beatsOut.indexOf(out[at]!), 0, pt.b); else beatsOut.push(pt.b)
  }
  return { beats: beatsOut, record: rec }
}
/**
 * THE CLEAN-UP RUNS LAST (owner, 10 Dec: the 5.0 live-38). It used to run before the final writer's check, which then put back
 * what it cut. Now it runs on the finished script, on every account, and nothing refills after it. Cuts only, never a word added:
 *  - a sentence that says again what an earlier sentence said (word for word, or by meaning);
 *  - a sentence that tells an event an earlier sentence of ANOTHER story already told (one event, one telling): no cap.
 * The first spoken sentence (the hook line), the call to action and a question are never cut.
 */
export interface FinalCleanupRecord { repeat: number; story_repeat: number }
export function finalRepeatCleanup<B extends { section?: unknown; line?: unknown; source_ids?: unknown }>(beats: readonly B[], plan: BeatPlan, items: readonly WriterItem[] = [], productNames: readonly string[] = []): { beats: B[]; record: FinalCleanupRecord } {
  const rec: FinalCleanupRecord = { repeat: 0, story_repeat: 0 }
  const storyOfSource = new Map<string, string>()
  for (const pb of plan.beats) storyOfSource.set(pb.source, pb.story ?? pb.source)
  const common = eventCommonWords(items.filter((it) => it.layer === 'fact' && !it.profile && (it.origin === 'her_story' || it.origin === 'her_answer')).map((it) => it.text), productNames)
  const kept: Array<{ text: string; story: string | null }> = []
  let first = true
  const out: B[] = []
  for (const b of beats) {
    const raw = typeof b?.line === 'string' ? b.line.trim() : ''
    if (!raw) { out.push(b); continue }
    const isCta = String(b.section ?? '') === 'CTA'
    const srcs = Array.isArray(b.source_ids) ? b.source_ids.map(String) : []
    const story = srcs.map((x) => storyOfSource.get(x)).find(Boolean) ?? null
    const sents = raw.split(SENT).map((x) => x.trim()).filter(Boolean)
    const keep: string[] = []
    for (const sn of sents) {
      if (first || isCta || /\?\s*$/.test(sn)) { first = false; keep.push(sn); kept.push({ text: sn, story }); continue }
      if (kept.some((k) => nearDuplicate(k.text, sn) || repeatsMeaning(sn, k.text, productNames))) { rec.repeat++; continue }
      if (story && PAST_EVENT.test(sn) && kept.some((k) => k.story && k.story !== story && sameEvent(sn, k.text, common))) { rec.story_repeat++; continue }
      keep.push(sn); kept.push({ text: sn, story })
    }
    if (!keep.length) continue
    out.push(keep.length === sents.length ? b : ({ ...b, line: keep.join(' ') } as B))
  }
  return { beats: out, record: rec }
}
/**
 * CHECKS NEVER LEAVE A SCRIPT EMPTY (owner, 4 Dec). When the checked and
 * finished script is under the bar, her planned beats that are not in it are
 * put back, in plan order, before the call to action. With nothing left of the
 * script at all, it is the plan's own lines. Returns how many beats came back.
 */
export function refillFromPlan<B extends { section?: unknown; line?: unknown; source_ids?: unknown }>(beats: readonly B[], plan: BeatPlan): { beats: B[]; refilled: number } {
  const out: B[] = [...beats]
  let refilled = 0
  const spoken = () => out.map((b) => (typeof b.line === 'string' ? b.line : '')).join(' ')
  for (const pb of plan.beats) {
    if (!finalScriptThin(out).thin) break
    // Owner, 10 Dec: only her lead story and its answers (a MUST beat) or the offer come back; a refill never pads with her other lines.
    if (!pb.must && pb.role !== 'cta') continue
    if (pb.role === 'cta' ? out.some((b) => normT(String(b.line ?? '')) === normT(pb.text)) : saysBeat(spoken(), pb.text) >= COVERS_BEAT) continue
    // A detail of hers that the finish step joined or dropped is never put back on its own.
    if (pb.role !== 'cta' && pb.text.split(SENT).some((x) => answerDetail(x.trim(), [pb.source]))) continue
    const nb = { section: pb.role === 'cta' ? 'CTA' : pb.role === 'lead' || pb.role === 'answer' || pb.role === 'support' ? 'Story' : 'Payoff', line: pb.text, source_ids: [pb.source], layer_tag: pb.role === 'opinion' ? 'opinion' : 'fact' } as unknown as B
    const end = out.findIndex((b) => String(b.section ?? '') === 'CTA')
    out.splice(pb.role !== 'cta' && end >= 0 ? end : out.length, 0, nb)
    refilled++
  }
  return { beats: out, refilled }
}
/** A line that follows from something said before it ("After, …", "Now I wait…", "Every new customer gets a call now."): never an opening. */
const LEANS_BACK = /^(?:after|afterwards|then|so|now|since|later|slowly|eventually|finally|and|but|because|which|still)\b|\b(?:now|since then|ever since|anymore|any more|these days|from then on|that(?:'s| is) why)\b/i

// ── 11. THE HOOK OPTIONS ───────────────────────────────────────────────────
export const HOOK_MAX_WORDS = 16
/** Her whole sentence may be a hook up to this length when no shorter piece of it stands alone. */
export const HOOK_WHOLE_MAX_WORDS = 24
/** Owner, 10 Dec: 3 to 5 hooks, each a different angle. */
export const HOOK_MAX_OPTIONS = 5
/** A script of 4 or more beats gets at least this many hook options. */
export const HOOK_MIN_OPTIONS = 3
export const HOOK_MIN_BEATS = 4
/**
 * GENERIC FILLER HOOKS (owner, 4 Dec): lines that could open any video about
 * anything. Never an option, never an opening, whoever wrote them.
 */
export const GENERIC_HOOK = /\b(?:does this sound familiar|sound familiar|can i tell you|let me tell you|let me show you|stay with me|stick around|what would you do|want to hear|i want to tell you|you won'?t believe|wait for it|here'?s the thing|listen up|quick story|guess what|have you ever wondered|ever feel like|story time|this one is short|watch (?:this|till the end)|you need to hear this)\b/i
const HOOK_FILLER_START = /^(?:oh no|oh|ok(?:ay)?(?: so)?|real talk|honestly though|i think|i believe|i guess|i feel like|in my experience|honestly|to be honest|to be fair|look|listen|so|well|and|but|mind you)\b[,:]?\s+/i
const HOOK_LEANS = /^(?:it|this|that|these|those|they|then|there|which)\b/i
const HOOK_PULL = /\b(?:never|every|first|only|lost|threw|wrong|mistake|stuck|glued|broke|cracked|failed|finally|stopped|learned|fixed|halved|twice|sick|crushed|terrifying|whole)\b/i
/** A hook option, cleaned: no filler anywhere, no filler start, one sentence with its full stop. */
export function hookLine(text: string): string {
  let t = stripFillers(String(text ?? '').replace(/\s+/g, ' ').trim())
  for (let g = 0; g < 3 && HOOK_FILLER_START.test(t); g++) t = tidy(t.replace(HOOK_FILLER_START, ''))
  t = t.replace(/[,;:\s]+$/, '')
  return t ? (/[.!?]$/.test(t) ? t : `${t}.`) : ''
}
const DANGLING_END = /\b(?:like|just|more|really|basically|and|or|but|so|then|that|which|who|the|a|an|my|our|is|was|were|it's|i|we|because|before|after|when|while|until|than)$/i
/** A short piece of her sentence that still stands as a line on its own. */
function standsAlone(piece: string): boolean {
  const p = piece.replace(/[.!?]+$/, '').trim()
  if (wc(p) < 4 || wc(p) > HOOK_MAX_WORDS || !(VERBISH.test(p) || PRONOUN_VERB.test(p)) || DANGLING_END.test(p) || brokenSentence(`${p}.`)) return false
  // A clause opened by "because", "which", "when"… must be finished inside the piece.
  let last = -1
  for (const m of p.matchAll(/\b(?:because|before|after|when|until|while|which|who|that)\b/gi)) if ((m.index ?? 0) > 0) last = (m.index ?? 0) + m[0].length
  if (last > 0 && !VERBISH.test(p.slice(last)) && !/^\s*\w+ing\b/i.test(p.slice(last))) return false
  // A list of three things is a script line, not a hook.
  if ((p.match(/,/g) ?? []).length >= 2) return false
  // "The first time I tested it on my cheek" and "Before we had a shared inbox, my partner" only set a scene:
  // a hook needs its main clause, and the main clause needs its verb.
  if (sceneOnly(p)) return false
  // What follows the last comma is a clause of its own or a short tail, never a bare subject ("…, my partner").
  const tail = p.slice(p.lastIndexOf(',') + 1).trim()
  if (p.includes(',') && /^(?:i|we|she|he|they|my|our)\b/i.test(tail) && !VERBISH.test(tail)) return false
  return true
}
/** Her sentence as short lines that stand alone: the whole sentence, its longest opening that stands, and a later main clause of hers ("…, and I fixed it on a call"). */
const HOOK_OPENER = /^(?:here'?s the thing|the thing is|you know|i mean|truth is|fun fact|real talk)\b[,:]?\s+/i
// After a cut at a comma, what follows must open a new clause; else the cut
// left a list or a trailing action behind ("…picked up a mug, turned it over").
const CLAUSE_OPEN = /^(?:and|but|so|because|which|when|while|until|then|i|we|she|he|they|it|my|our|the|a|an)\b/i
export function hookPieces(sentence: string): string[] {
  const out: string[] = []
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
  const push = (p0: string) => { const p = cap(p0.replace(/[,;:\s]+$/, '').replace(/[.!?]+$/, '')); if (standsAlone(p) && !out.includes(`${p}.`)) out.push(`${p}.`) }
  const trim = (c0: string) => {
    // Spoken asides ("…, mind you, …") are filler in a hook, never content.
    let c = hookLine(String(c0 ?? '').replace(/,\s*(?:mind you|you know|honestly|like|i mean|to be fair)\s*,/gi, '')
      // A lead-in time clause ("After that first kiln load I spent …") opens on her main clause instead.
      .replace(/^(?:after|before) (?:that|this|the|my|our) [^,]{3,40}?,?\s+(?=(?:I|we|she|he|they)\s)/i, ''))
    for (let g = 0; g < 2 && HOOK_OPENER.test(c); g++) c = hookLine(c.replace(HOOK_OPENER, ''))
    if (!c) return
    if (wc(c) <= HOOK_MAX_WORDS) { push(c); return }
    const cuts: Array<{ at: number; comma: boolean }> = []
    const re = /[,;]\s+|\s+(?=(?:because|before|after|and|but|so|which|when|until|while)\b)/g
    for (let m = re.exec(c); m; m = re.exec(c)) cuts.push({ at: m.index, comma: /^[,;]/.test(m[0]) })
    for (const cut of cuts.reverse()) {
      const p = c.slice(0, cut.at).replace(/[,;:\s]+$/, '')
      if (wc(p) < (cut.comma ? 5 : 8) || wc(p) > HOOK_MAX_WORDS) continue
      const rest = c.slice(cut.at).replace(/^[,;\s]+/, '')
      if (cut.comma && !CLAUSE_OPEN.test(rest)) continue
      // "mixing personal and business money": a cut at "and" is a cut only when a clause of its own follows it (its subject, then its verb).
      const afterAnd = /^(?:and|but|so)\s+/i.test(rest) ? rest.replace(/^(?:and|but|so)\s+/i, '') : null
      // What follows must carry a verb of its own ("…and spent the rest of the day…"); "…and business money in one account" does not.
      if (afterAnd !== null && !(VERBISH.test(afterAnd) || /\b(?:[a-z]{3,}ed|spent|went|came|got|took|made|found|lost|sold|told|said|grew|fell|left|kept|ran|gave|saw|did|began|broke|built|bought|brought|wrote|paid|sent|stood|threw|woke)\b/i.test(afterAnd))) continue
      if (/^\w+ing\b/i.test(rest)) continue
      // A list the cut broke off inside the piece itself.
      if (/,\s+(?!and\b|but\b|so\b|i\b|we\b|she\b|he\b|they\b|it\b|my\b|our\b|the\b|a\b|an\b)[a-z']+\b[^,]*$/i.test(p)) continue
      if (standsAlone(p)) { push(p); return }
    }
    // No shorter piece stands alone: her whole sentence is the hook when it is one complete line (never a cut that changes it).
    const w = cap(c.replace(/[,;:\s]+$/, '').replace(/[.!?]+$/, ''))
    if (wc(w) <= HOOK_WHOLE_MAX_WORDS && subjectAndVerb(w) && !sceneOnly(w) && !DANGLING_END.test(w) && !brokenSentence(`${w}.`) && (w.match(/,/g) ?? []).length <= 1 && !out.includes(`${w}.`)) out.push(`${w}.`)
  }
  const whole = hookLine(String(sentence ?? '').replace(/,\s*(?:mind you|you know|honestly|like|i mean|to be fair)\s*,/gi, ''))
  trim(whole)
  // A later main clause of hers is a hook of its own only when what stands
  // before the split is a whole clause. "my partner and I forwarded…" is never
  // split before "I": that changes who did it.
  const splitAt = /;\s+|,?\s+which is (?:how|why)\s+(?=(?:i|we)\b)|(?:[,;]?\s+(?:and|but|so|then|because)\s+|,\s+)(?=(?:i|we|she|he|they|my|our)\b)/gi
  for (const m of whole.matchAll(splitAt)) {
    const left = whole.slice(0, m.index ?? 0).trim()
    const lastClause = left.slice(left.lastIndexOf(',') + 1).trim()
    if (!subjectAndVerb(left) || sceneOnly(left) || !VERBISH.test(lastClause)) continue
    const rest = whole.slice((m.index ?? 0) + m[0].length)
    trim(rest.split(splitAt)[0] ?? rest)
  }
  return out
}
/** A hook that promises or claims ("the best…", "you will never…"). */
export function hookOk(h: string): boolean {
  const t = String(h ?? '').trim()
  if (!t || wc(t) < 4 || wc(t) > HOOK_WHOLE_MAX_WORDS) return false
  if (t.split(SENT).filter(Boolean).length > 1) return false
  if (HOOK_FILLER_START.test(t) || fillersIn(t).length) return false
  if (brokenSentence(t) || clippedLine(t)) return false
  return true
}
/**
 * The hook options. Two kinds, and nothing else:
 *  - HER OWN: a planned beat of hers, trimmed to one short line (never a
 *    product spec or the call to action). It goes through the same check as a
 *    script line: one that adds anything to her beat is dropped.
 *  - FREE CRAFT: a line of the writing call's that carries no fact at all (no
 *    number, name, product, event, result or claim; `factFree`).
 * Each is 14 words or fewer, with no filler start. A plan of 4 or more beats
 * gets 6 to 8 options: the code's own fact-free hooks fill any gap. No model call.
 */
export function buildHooks(plan: BeatPlan, items: readonly WriterItem[], modelHooks: readonly string[] = [], ckOpts: PlanCheckOpts = {}, hookOpts: { /** The script's first spoken line: a hook is never a copy of it. */ opening?: string | null } = {}): string[] {
  const hers = plan.beats.filter((b) => b.role !== 'product' && b.role !== 'cta' && !b.optional)
  // A script that is only her product's facts opens on one of them: still her own stated line, never a made one.
  const factsOnly = hers.length === 0
  const own = factsOnly ? plan.beats.filter((b) => b.role === 'product') : hers
  // 6 (owner, 10 Dec): 3 TO 5 HOOKS. With one event planned, her OTHER tellings of that same event (kept out of the script as repeats) still give
  // her own opening lines about it. Each is traced to its source row exactly like a planned line; nothing else is ever a hook.
  const leadB = plan.beats.find((b) => b.role === 'lead')
  const alts = leadB && !factsOnly
    ? (() => {
      const stories = items.filter((it) => it.origin === 'her_story' && it.id)
      const common = eventCommonWords(stories.map((it) => String(it.text ?? '')))
      return stories.filter((it) => !plan.beats.some((b) => b.source === it.id) && sameEvent(String(it.text ?? ''), leadB.text, common)).slice(0, 3)
    })()
    : []
  const hookPlan: BeatPlan = alts.length ? { ...plan, beats: [...plan.beats, ...alts.map((it, i) => ({ ...leadB!, n: 900 + i, role: 'support' as PlanRole, source: String(it.id), story: String(it.id), text: String(it.text ?? ''), must: false }))] } : plan
  if (hookPlan !== plan) plan = hookPlan
  const cands: Array<{ t: string; score: number; q: boolean; free: boolean }> = []
  const hookTopic = craftTopic([ckOpts.note ?? '', ...plan.beats.map((b) => b.text), ...(ckOpts.craftTopicTexts ?? []), ...audienceTopic(plan)])
  const scoreOf = (t: string, role: PlanRole | null) => (numbersOf(t).length ? 3 : 0) + (role === 'lead' ? 2 : role === 'answer' || role === 'support' ? 1 : 0) + (HOOK_PULL.test(t) ? 1 : 0) + (feelingsOf(t).length ? 1 : 0) + (wc(t) >= 6 && wc(t) <= 12 ? 1 : 0)
  for (const b of [...own, ...plan.beats.filter((x) => x.n >= 900)]) for (const s of b.text.split(SENT).map((x) => x.trim()).filter(Boolean)) {
    for (const t of hookPieces(s)) if (hookOk(t) && !HOOK_LEANS.test(t) && !/^(?:after|afterwards|then|so|now|later)\b/i.test(t) && !/\?\s*$/.test(t)) cands.push({ t, score: scoreOf(t, b.role), q: false, free: false })
  }
  for (const h of modelHooks) {
    const t = hookLine(String(h ?? ''))
    if (!hookOk(t) || GENERIC_HOOK.test(t)) continue
    // HER OWN LINES ONLY (owner, 4 Dec): no free hook, no question to the viewer. A hook the writing call offers stays only if the check finds it is her planned line.
    if (/\?\s*$/.test(t) || sceneOnly(t)) continue
    // A fact-free craft hook (the viewer's problem in the request's words) is a hook option too; it is checked by craftLineOk, not against a beat.
    const free = craftLineOk(t, hookTopic)
    cands.push({ t, score: scoreOf(t, null) + (free ? 0 : 1), q: false, free })
  }
  const out: string[] = []
  let questions = 0
  const take = (c: { t: string; q: boolean; free: boolean }) => {
    if (out.length >= HOOK_MAX_OPTIONS) return
    if (c.q && questions >= 3) return
    if (out.some((x) => nearDuplicate(x, c.t) || overlap(x, c.t) >= 0.6)) return
    // 8 (owner, 8 Dec): never a copy of the script's own first line.
    if (hookOpts.opening && (sameOpening(c.t, hookOpts.opening) || nearDuplicate(c.t, firstSentence(hookOpts.opening)))) return
    if (!c.free) {
      const hk = checkAgainstPlan([{ section: 'Hook', line: c.t }], plan, items, { ...ckOpts, complete: false })
      const ls = hk.record.lines
      if (!ls.length || !ls.every((l) => l.kept && (l.why === 'voiced' || l.why === 'her_words' || l.why === 'viewer_question'))) return
      const role = plan.beats.find((x) => x.n === ls[0]!.plan)?.role ?? null
      if ((role === 'product' && !factsOnly) || role === 'cta') return
      // A HOOK IS HELD TO WHAT A SCRIPT LINE IS HELD TO: every number and ordinal is in her source line, it is a whole sentence, and it does not start on "And".
      const src = plan.beats.find((x) => x.n === ls[0]!.plan)
      if (!src || numbersNotInSource(c.t, [src.text, items.find((it) => it.id === src.source)?.text ?? '']).length) return
      if (/^and\b/i.test(c.t) || !spokenClause(c.t) || sceneOnly(c.t)) return
      // A hook stands alone, so it never names a later place in her list ("The second mistake is …").
      if ((listOrdinal(c.t)?.k ?? 1) > 1) return
      if (answerDetail(c.t, [src.source])) return
    }
    out.push(c.t); if (c.q) questions++
  }
  const ranked = cands.map((c, i) => ({ c, i })).sort((x, y) => y.c.score - x.c.score || x.i - y.i).map(({ c }) => c)
  // 8 (owner, 8 Dec): THREE KINDS FIRST. The best of each type (outcome, contrast, curiosity) of her own lines, then the rest by score.
  for (const ty of ['outcome', 'contrast', 'curiosity'] as const) {
    for (const c of ranked.filter((x) => hookType(x.t) === ty)) { const before = out.length; take(c); if (out.length > before) break }
  }
  for (const c of ranked) take(c)
  // NO FILL: fewer real hooks are fine ("Do you know about …?" is gone).
  return out
}

/**
 * THE HOOK WHEN THE SCRIPT FALLS BACK TO HER PLAN LINES (the 12b, request 63). It is held to what every hook is held to: one whole
 * sentence of hers, every number and ordinal in her planned line, no start on "And", no scene with no main clause, no later place in a
 * list, nothing clipped. The first of her plan sentences that passes is the hook; with none, there is no hook.
 */
export function planLineHooks(plan: BeatPlan): string[] {
  for (const b of plan.beats) {
    if (b.role === 'cta' || b.role === 'product') continue
    for (const raw of b.text.split(SENT)) {
      const t = raw.trim()
      if (!hookOk(t) || /\?\s*$/.test(t) || /^and\b/i.test(t) || !spokenClause(t) || sceneOnly(t)) continue
      if ((listOrdinal(t)?.k ?? 1) > 1 || numbersNotInSource(t, [b.text]).length || answerDetail(t, [b.source])) continue
      return [t]
    }
  }
  return []
}
/** A strong hook: her own line with a number, a turn or a feeling in it (not a question built from the request). */
export function hookStrong(h: string): boolean {
  const t = String(h ?? '')
  if (/\?\s*$/.test(t)) return false
  return numbersOf(t).length > 0 || /\d/.test(t) || HOOK_PULL.test(t) || feelingsOf(t).length > 0
}
/** The hook count, and how many are strong. */
export function hookReport(hooks: readonly string[]): { options: number; strong: number; topic_questions: number } {
  return { options: hooks.length, strong: hooks.filter(hookStrong).length, topic_questions: hooks.filter((h) => /\?\s*$/.test(h)).length }
}

/**
 * QE v2 final-path stop body (contract docs/notes/qe-v2-contract.md §4 and §6). Every final-path 409 carries `final_writer: true`.
 * The card stop (3.L) puts each would-be question first in `next_steps` as `{kind: 'question', field, suggestion, quick?, where}`
 * with `retry_asks: true`: `field` is the real `mn:fo:` key, so her answer goes back in `readiness_answers[field]` and saves to
 * creator_knowledge (source 'asked') like any answer, counted in the cap of 3. With no question, the body is the plain stop.
 */
export function finalStopBody(steps: readonly FoNextStep[], o: { thin?: boolean; reason: string; missing?: readonly string[]; retry?: readonly FoQuestion[] }): Record<string, unknown> {
  const body = thinStopBody(steps, o.thin === true)
  const retry = (o.retry ?? []).slice(0, FINAL_MAX_QUESTIONS)
  if (retry.length) {
    const qSteps = retry.map((q) => ({ kind: 'question', field: q.key, suggestion: q.question, ...(q.quick?.length ? { quick: [...q.quick] } : {}), where: { path: '/v2', label: 'Answer and try again' } }))
    body.next_steps = [...qSteps, ...steps]
    body.remedies = [...qSteps.map((x) => `${x.suggestion} (${x.where.label})`), ...(body.remedies as string[])]
  }
  return { ...body, stop_reason: o.reason, ...(o.missing?.length ? { missing: [...o.missing] } : {}), final_writer: true, ...(retry.length ? { retry_asks: true } : {}) }
}

// ── QE v2 SAVING AND LINKING (design sections 8 and 9). Pure rules; the edge does the reads and writes.

/** Fix O1 (design 8.2, both paths): a question is "answered" only when her answer row was saved. A row that failed to save leaves the
 * question "shown" (open), never closed. A skip is "skipped"; an answer the gate turned down is "filler". */
export function askOutcomeAfterSave(s: { answer: string; gated: boolean; row: boolean; saved: boolean }): 'answered' | 'shown' | 'filler' | 'skipped' {
  if (!s.answer) return s.gated ? 'filler' : 'skipped'
  if (!s.row) return 'filler'
  return s.saved ? 'answered' : 'shown'
}

/** The six columns 0299 adds. Every write that carries them retries once without them on 42703 / PGRST204 (before the migration). */
export const QE_LINK_COLUMNS = ['source_kind', 'source_item', 'mode', 'tier', 'question_kind', 'knowledge_id'] as const
export function withoutLinkColumns<T extends Record<string, unknown>>(row: T): Partial<T> {
  const out: Record<string, unknown> = { ...row }
  for (const c of QE_LINK_COLUMNS) delete out[c]
  return out as Partial<T>
}
export const missingColumn = (e: { code?: string } | null | undefined): boolean => !!e && (e.code === '42703' || e.code === 'PGRST204')

/** A short stable hash (FNV-1a, 32 bit, hex). Not for security: it groups rows of one request. */
export function shortHash(t: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(16).padStart(8, '0')
}

export type QeMode = 'product' | 'reference' | 'idea' | 'suggest'
export interface QeRequestCtx { ownerId: string; mode: QeMode; note: string; productId: string | null; referenceUrl: string | null; angle: string | null }
/** request_key (design 9): a hash of owner, mode, idea text, product id, reference url and angle. */
export function qeRequestKey(c: QeRequestCtx): string {
  return `rq_${shortHash([c.ownerId, c.mode, c.note.trim().toLowerCase(), c.productId ?? '', c.referenceUrl ?? '', (c.angle ?? '').trim().toLowerCase()].join('|'))}`
}

/** The link columns for a question shown on the final path (design 9). source_item is an id or a slug, never her text. */
export function qeQuestionLink(q: { key: string; kind: string }, c: QeRequestCtx, tier: string): Record<string, string | null> {
  const parts = q.key.split(':') // mn:fo:<family>:<item>[:<piece>]
  const family = parts[2] ?? ''
  const item = parts[3] ?? null
  const source_kind = family === 'product' || q.kind === 'product_fact' ? 'product' : 'gap'
  const source_item = family === 'product' ? (c.productId ?? item) : item
  const subject = family === 'piece' || family === 'story' ? (item ?? 'story') : family === 'product' ? (c.productId ?? 'product') : (item ?? family)
  // A QE v2 question (mn:fo:imp:<subject>:<kind>) is linked by its own kind (detail, result, feeling, doubter, why_chose, who_for).
  const kind = family === 'imp' && parts[4] ? parts[4] : q.kind
  return { request_key: qeRequestKey(c), topic_key: `${c.mode}:${kind}:${subject}`.slice(0, 160), source_kind, source_item: source_item ? source_item.slice(0, 120) : null, mode: c.mode, tier, question_kind: kind }
}

/** The durable fire count every final-path generation records (design 9). */
export interface QuestionStep { tier: string | null; asked: number; answered: number; saved: number; skipped: number; failed: number; nag_guard: boolean; objective_asked_here: boolean; links?: Record<string, Record<string, unknown>> }
export function emptyQuestionStep(): QuestionStep { return { tier: null, asked: 0, answered: 0, saved: 0, skipped: 0, failed: 0, nag_guard: false, objective_asked_here: false } }

// ── QE v2 QUESTION STEP (design sections 2, 3, 4, 5 and 7). Pure; the edge passes `qe` into finalGapStep on the final path.

/** The request's mode (design 4). `suggest` is a request with no product, no reference and no idea text of hers. */
export type QeV2Mode = 'product' | 'reference' | 'idea' | 'suggest'
/** At or over this many planned words with a lead story, she has real material: questions only improve it (design 2). */
export const ASK_NEEDS_WORDS = FINAL_ENOUGH_WORDS
/** Under this many planned words and no lead story, the questions block: the script waits for her answers, or her skip (design 2). */
export const PRODUCT_ASK_UNDER = FINAL_MIN_WORDS
/** The kinds an improving question can ask, rotated so the same kind is never asked twice in a row (design 2). */
export const QE_KINDS = ['detail', 'result', 'feeling', 'doubter', 'why_chose', 'who_for'] as const
export type QeKind = typeof QE_KINDS[number]
/** The slots each mode may ask about, in the order it asks them (design 4). The first is the mode's core slot. */
export const QE_MODE_KINDS: Record<QeV2Mode, readonly QeKind[]> = {
  product: ['detail', 'result', 'who_for', 'why_chose', 'doubter', 'feeling'],
  reference: ['detail', 'doubter', 'result', 'feeling'],
  idea: ['detail', 'result', 'feeling', 'doubter', 'who_for'],
  suggest: ['detail', 'result', 'feeling', 'who_for'],
}
/** A slot counts as said when her own words already hold it (design 1: never ask what is in `have`). */
const SLOT_SAID: Record<QeKind, RegExp> = {
  detail: /\b(?:first|then|after that|next|step|every (?:morning|day|week)|i (?:use|used|wear|wore|put|mix|mixed|start|started) )/i,
  result: /\b(?:\d+\s*(?:%|percent|days?|weeks?|months?|hours?|minutes?|orders?|sales?|people|clients?|customers?|pounds?|kg|times?)|result|changed|went from|since then|now i|saved|sold out|doubled|grew)\b/i,
  feeling: /\b(?:felt|feel(?:ing)?|loved?|hated?|scared|nervous|proud|relieved|embarrass\w*|frustrat\w*|excited|happy|cried)\b/i,
  doubter: /\b(?:doubt\w*|skeptic\w*|sceptic\w*|worried|hesitat\w*|didn'?t believe|thought it (?:would|wouldn'?t)|people (?:say|think|ask)|myth|wrong about)\b/i,
  why_chose: /\b(?:because|chose|picked|switched|the reason|that'?s why|why i)\b/i,
  who_for: /\b(?:for (?:anyone|people|those|someone|busy|new|beginners|parents|mums?|moms?|you if)|if you(?:'re| are)|made for|perfect for)\b/i,
}
export interface RequestPictureInput {
  note: string
  product?: { id: string; name: string } | null
  referenceUrl?: string | null
  /** The angle she picked (kind + gist), or a gist alone. */
  angle?: { kind?: string | null; gist?: string | null } | string | null
  /** Her lead story for this request (finalGapStep's selection), if any. */
  lead?: { id: string; text: string } | null
  /** Her own lines for this request: her items, stories and saved answers (never outside text). */
  herTexts?: readonly string[]
  /** Outside items (niche notes, trends, community): reduced to theme words only (design 1). */
  outside?: ReadonlyArray<{ id: string; kind: string; text: string }>
  /** Community themes are used only when QE_COMMUNITY is on (off for real creators). */
  community?: boolean
}
export interface OutsidePrompt { kind: string; themeWords: string[]; id: string }
export interface RequestPicture { mode: QeV2Mode; angle: { kind: string; gist: string }; subject: string; lead: { id: string; text: string } | null; have: QeKind[]; missing: QeKind[]; outsidePrompts: OutsidePrompt[] }

const COMMUNITY_KINDS = /^(?:reddit|niche_reddit|community|audience_pain|comment)/
/** Scrubs a community or niche item down to theme words: no handles, subreddits, links, numbers, quotes or names (design 7). */
export function themeWordsOf(text: string): string[] {
  const t = String(text ?? '').replace(/["“”][^"“”]*["“”]/g, ' ').replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, ' ').replace(/(?:^|\s)(?:u\/|r\/|@)\S+/gi, ' ').replace(/\d+/g, ' ')
  const words = t.split(/[^A-Za-z']+/).filter((w) => w.length > 3 && w === w.toLowerCase())
  return [...new Set(topicWords(words.join(' ')))].slice(0, 6)
}
/**
 * ONE PICTURE OF THE REQUEST (design 5): the mode, the angle, the lead story, what her own words already hold and what is
 * missing. The gap step, the outside picker and the writer all read the angle from here, so they cannot disagree.
 */
export function requestPicture(i: RequestPictureInput): RequestPicture {
  const note = String(i.note ?? '').replace(/\s+/g, ' ').trim()
  const mode: QeV2Mode = i.product ? 'product' : i.referenceUrl ? 'reference' : note ? 'idea' : 'suggest'
  const a = typeof i.angle === 'string' ? { kind: '', gist: i.angle } : { kind: String(i.angle?.kind ?? ''), gist: String(i.angle?.gist ?? '') }
  const angle = { kind: a.kind.replace(/_/g, ' ').trim(), gist: a.gist.replace(/\s+/g, ' ').trim() }
  const subject = mode === 'product' ? i.product!.name : note ? quote(note.replace(/\?+$/, '')) : i.lead ? `"${storyAnchor(i.lead.text)}…"` : 'this video'
  const herWords = [note, i.lead?.text ?? '', ...(i.herTexts ?? [])].join('\n')
  const kinds = QE_MODE_KINDS[mode]
  // A detail is held when the lead story is told at length (her own steps, scene and order), or her words already give steps.
  const has = (k: QeKind) => k === 'detail' ? wordCount(i.lead?.text ?? '') >= 45 || SLOT_SAID.detail.test(herWords) : SLOT_SAID[k].test(herWords)
  const have = kinds.filter(has)
  const missing = kinds.filter((k) => !have.includes(k))
  const outsidePrompts = (i.outside ?? []).filter((o) => i.community || !COMMUNITY_KINDS.test(o.kind)).map((o) => ({ kind: o.kind, id: o.id, themeWords: themeWordsOf(o.text) })).filter((o) => o.themeWords.length)
  return { mode, angle, subject, lead: i.lead ?? null, have, missing, outsidePrompts }
}
const wordCount = (t: string) => String(t ?? '').split(/\s+/).filter(Boolean).length
/** The angle words every reader uses (design 5, bugs B1 and B3): the angle kind and gist, the request's topic and the lead story's topic. */
export function angleWords(p: RequestPicture, note = ''): string[] {
  return [...new Set([...p.angle.kind.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2), ...topicWords(p.angle.gist), ...topicWords(note), ...topicWords(p.lead ? storyAnchor(p.lead.text) : '')])].slice(0, 12)
}
/** The tier (design 2): blocking only with no lead story and under PRODUCT_ASK_UNDER planned words; otherwise improving. */
export function questionTier(s: { lead: boolean; planWords: number }): 'improving' | 'blocking' {
  return !s.lead && s.planWords < PRODUCT_ASK_UNDER ? 'blocking' : 'improving'
}
/** The kind of the last QE v2 question she was asked (newest first), or null (design 2: never the same kind twice in a row). */
export function lastKindAsked(history: ReadonlyArray<{ slot_id?: unknown; created_at?: unknown }>): QeKind | null {
  const rows = [...history].filter((r) => /^mn:fo:imp:/.test(String(r.slot_id ?? ''))).sort((x, y) => String(y.created_at ?? '').localeCompare(String(x.created_at ?? '')))
  const k = String(rows[0]?.slot_id ?? '').split(':')[4]
  return (QE_KINDS as readonly string[]).includes(k ?? '') ? k as QeKind : null
}
/** At least four wordings per kind, per mode (design 7). {S} is her product, story or idea subject: every question names it. */
const QE_TEMPLATES: Record<QeV2Mode, Record<QeKind, readonly string[]>> = (() => {
  const base: Record<QeKind, readonly string[]> = {
    detail: ['For {S}: walk Twin through what you actually did, step by step, the way you would show a friend.', 'For {S}: what is one small detail of how you did it that only you would know?', 'For {S}: is there one time you did it that stands out? If so, where were you and what did you do first?', 'For {S}: what did you do differently from how most people do it?'],
    result: ['For {S}: what changed afterwards? One thing you could point to.', 'For {S}: how did it turn out, in plain words? A number if you have one.', 'For {S}: what was different a week later?', 'For {S}: what is the one result you would want a viewer to know about?'],
    feeling: ['For {S}: is there a moment with it you still remember the feeling of? If so, what was it like?', 'For {S}: how do you feel about it now, honestly, in one line?', 'For {S}: was there a point you nearly gave up on it? If so, what was it like?', 'For {S}: did anything about it surprise you? If so, what?'],
    doubter: ['For {S}: what would you say to someone who thinks it won\'t work for them?', 'For {S}: did you doubt it at first? If so, what changed your mind?', 'For {S}: what do people usually get wrong about it?', 'For {S}: is there a question people ask you about it? If so, what is your answer?'],
    why_chose: ['For {S}: why this, and not the usual way?', 'For {S}: what made you decide to try it in the first place?', 'For {S}: what were you doing before, and why did you change?', 'For {S}: what was the reason that tipped it for you?'],
    who_for: ['For {S}: who is this really for? Describe them in one line.', 'For {S}: who would you tell about it first, and why them?', 'For {S}: who should skip it?', 'For {S}: what kind of person gets the most out of it?'],
  }
  const product: Record<QeKind, readonly string[]> = {
    ...base,
    detail: ['How do you actually use {S}? Walk Twin through it, step by step.', 'What is one small thing you do with {S} that most people don\'t?', 'When did you last use {S}, and what did you do with it?', 'Show Twin your routine with {S}: what comes first, what comes after?'],
    why_chose: ['Why did you choose {S}, and not something else?', 'What made you start using {S}?', 'What were you using before {S}, and why did you switch?', 'What was the reason {S} won you over?'],
    who_for: ['Who is {S} really for? Describe them in one line.', 'Who would you hand {S} to first, and why?', 'Who should not buy {S}?', 'What kind of person gets the most out of {S}?'],
  }
  const reference: Record<QeKind, readonly string[]> = {
    ...base,
    detail: ['For {S}: what is your own version of this? What would you do differently?', 'For {S}: how have you done this yourself, step by step?', 'For {S}: what part of this have you actually tried, and how?', 'For {S}: if you made this video your way, what would be in it?'],
    doubter: ['For {S}: where do you disagree with the original?', 'For {S}: what is your own view on it, in one or two lines?', 'For {S}: what does the original get wrong, or leave out?', 'For {S}: would you tell someone to do it this way? Why or why not?'],
  }
  return { product, reference, idea: base, suggest: base }
})()
/** Picks a wording by a stable hash, never one of the last 10 she saw (design 7). */
export function qeWording(mode: QeV2Mode, kind: QeKind, subject: string, seed: string, seen: readonly string[] = []): string {
  const all = QE_TEMPLATES[mode][kind].map((t) => t.replace('{S}', subject))
  const recent = new Set(seen.slice(-10).map((s) => s.trim()))
  const pool = all.filter((t) => !recent.has(t))
  const from = pool.length ? pool : all
  return from[parseInt(shortHash(`${seed}|${kind}`), 16) % from.length]!
}
/** A QE v2 question for one kind: its key carries the subject and the kind, so its link and its closing are per subject. */
export function qeQuestion(p: RequestPicture, kind: QeKind, seen: readonly string[] = []): FoQuestion {
  const item = foSlug(p.mode === 'product' ? p.subject : p.lead?.id ?? p.subject) || 'request'
  const key = `mn:fo:imp:${item}:${kind}`
  // TIED TO HER MATERIAL (owner, 10 Dec): with a lead story, the question names her story, never only the request's words.
  const subject = p.mode !== 'product' && p.lead ? `your story "${storyAnchor(p.lead.text)}…"` : p.subject
  return { key, kind: kind === 'result' ? 'number' : kind === 'detail' || kind === 'feeling' ? 'story' : 'opinion', question: qeWording(p.mode, kind, subject, key, seen) }
}
/**
 * The improving questions (design 2): 1 when only 1 or 2 slots are missing, otherwise 2. Never 3, never a closed or asked key,
 * never the kind she was asked last, never two of one kind.
 */
export function improvingQuestions(p: RequestPicture, s: { asked: ReadonlySet<string>; lastKind?: QeKind | null; seen?: readonly string[] }): FoQuestion[] {
  // Owner, 10 Dec: a question is built from her own material. With no story of hers leading and no product, nothing to tie it to: none.
  if (!p.lead && p.mode !== 'product') return []
  const n = p.missing.length <= 2 ? 1 : 2
  const out: FoQuestion[] = []
  for (const k of p.missing) {
    if (out.length >= n) break
    if (k === s.lastKind) continue
    const q = qeQuestion(p, k, [...(s.seen ?? []), ...out.map((x) => x.question)])
    if (!s.asked.has(q.key)) out.push(q)
  }
  return out
}
/**
 * THE NAG GUARD (design 2): she skipped the improving questions on each of her last two final-path requests, and has answered
 * nothing since, so this request asks no improving question. It never holds back a blocking question.
 * Rows are question_asks with the 0299 columns; before the migration, `steps` are her last generations' blueprint.question_step.
 */
export function nagGuard(rows: ReadonlyArray<{ request_key?: unknown; tier?: unknown; outcome?: unknown; created_at?: unknown }>, steps: ReadonlyArray<{ tier?: unknown; asked?: unknown; answered?: unknown } | null | undefined> = []): boolean {
  const tiered = rows.filter((r) => r.request_key && r.tier)
  if (tiered.length) {
    const byReq = new Map<string, Array<typeof tiered[number]>>()
    for (const r of [...tiered].sort((x, y) => String(y.created_at ?? '').localeCompare(String(x.created_at ?? '')))) {
      const k = String(r.request_key); if (!byReq.has(k)) byReq.set(k, []); byReq.get(k)!.push(r)
    }
    const last2 = [...byReq.values()].slice(0, 2)
    if (last2.length < 2) return false
    return last2.every((rs) => rs.some((r) => r.tier === 'improving') && !rs.some((r) => r.outcome === 'answered'))
  }
  const last2 = steps.filter((x): x is NonNullable<typeof x> => !!x && x.tier != null).slice(0, 2)
  return last2.length === 2 && last2.every((x) => x.tier === 'improving' && Number(x.asked ?? 0) > 0 && Number(x.answered ?? 0) === 0)
}
/** QE v2 input to finalGapStep (final path only). Absent, the step is exactly today's. */
export interface QeStepInput {
  /** The request as the edge knows it; the step adds the lead story and her own lines, and returns the picture. */
  request: Omit<RequestPictureInput, 'lead' | 'herTexts'>
  /** The objective card was on screen, or its answer came with this request (design 3): the step never asks. */
  objectiveAskedHere: boolean
  /** The nag guard holds: no improving question this request. */
  nag: boolean
  /** Wordings she saw lately (newest last), so a template is not repeated. */
  seen?: readonly string[]
}

// ── QUALITY FIXES (owner, 8 Dec: the blind score of 37 live scripts) ───────
// Final path only: every function below is read by the final writer alone.

/** Spoken words per second of the requested length: the lower band of a script (60 s ≈ 120 words). */
export const FINAL_WORDS_PER_SECOND = 2
/** 1. LENGTH FLOOR: the lower band of the requested length (sprint 30 s → 60, standard 60 s → 120, deep 90 s → 180 words). */
export function finalFloorWords(targetSeconds: unknown, software = false): number {
  const sec = Number(targetSeconds)
  const profileSec = !Number.isFinite(sec) || sec <= 0 ? 60 : sec <= (software ? 35 : 40) ? 30 : sec >= 75 ? 90 : 60
  return profileSec * FINAL_WORDS_PER_SECOND
}
/** 2. STORY ROTATION: how many of her last scripts a lead story rests for. */
export const FINAL_LEAD_REST = 3
/** The stories that led her last `FINAL_LEAD_REST` scripts (newest first). */
export function recentLeadIds(leadsNewestFirst: readonly unknown[], n = FINAL_LEAD_REST): Set<string> {
  return new Set(leadsNewestFirst.slice(0, n).map((x) => (typeof x === 'string' ? x : '')).filter(Boolean))
}
/** 2. NO TWO SCRIPTS WORD FOR WORD: at least this share of the script's spoken sentences were said in her recent scripts. */
export const FINAL_REPEAT_SHARE = 0.6
export function scriptRepeatsRecent(beats: ReadonlyArray<{ line?: unknown; section?: unknown }>, recentLines: readonly string[]): boolean {
  if (!recentLines.length) return false
  const said = recentSaid(recentLines)
  const sents = beats.filter((b) => String(b.section ?? '') !== 'CTA').flatMap((b) => (typeof b.line === 'string' ? b.line.split(SENT).map((x) => x.trim()).filter((x) => wc(x) >= 3) : []))
  if (!sents.length) return false
  return sents.filter((s) => said(s)).length / sents.length >= FINAL_REPEAT_SHARE
}
export type FinalAskReason = 'thin' | 'request_unanswered' | 'under_floor' | 'lead_reused' | 'repeat'
/**
 * THE AFTER-CHECK DECISION (final path). A script that does not answer the request, is under the length floor, leads on a
 * story one of her last 3 scripts led on, or says what her recent scripts said is not delivered while this request may
 * still ask: one question instead. When asking is no longer allowed, it is delivered with its note (never a dead end).
 */
export function finalAfterCheckAsk(s: { words: number; thin: boolean; offRequest: boolean; floor: number; mayAsk: boolean; leadReused?: boolean; repeats?: boolean }): FinalAskReason | null {
  if (!s.mayAsk) return null
  if (s.offRequest) return 'request_unanswered'
  if (s.thin) return 'thin'
  if (s.words < s.floor) return 'under_floor'
  if (s.leadReused) return 'lead_reused'
  if (s.repeats) return 'repeat'
  return null
}
/**
 * T41 (owner): AFTER A SKIP (or once asking is used up) a script that repeats one of her last 3 scripts, or does not answer the
 * request, is never delivered. The build stops and says plainly what is missing. Null: deliver as before.
 */
export type FinalNoAskStop = { reason: 'repeat_after_skip' | 'request_unanswered_after_skip'; missing: string }
export function finalNoAskStop(s: { mayAsk: boolean; offRequest: boolean; repeats: boolean; words: number }, note: unknown): FinalNoAskStop | null {
  if (s.mayAsk || s.words === 0) return null
  const req = String(note ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  if (s.offRequest) return { reason: 'request_unanswered_after_skip', missing: req ? `Your request "${req}" is not answered by anything you have told Twin yet, so there is no honest script for it. Add the answer in your own words and try again.` : 'Nothing you have told Twin answers this request yet, so there is no honest script for it. Add the answer in your own words and try again.' }
  if (s.repeats) return { reason: 'repeat_after_skip', missing: 'Everything of yours that fits this request was already said in one of your last 3 scripts. Add a new story or fact for it and try again.' }
  return null
}
/**
 * The one question for that decision. The request's own question first (the yarn she chose, microwave yes or no), then
 * a QE v2 question for the request's picture, then more of her story. Never a key she was already asked; null when all were.
 */
export function finalAfterCheckQuestion(reason: FinalAskReason, req: FoRequest, lead: { id: string; text: string } | null, ctx: { askedKeys?: readonly string[]; picture?: RequestPicture | null; items?: readonly WriterItem[]; productNames?: readonly string[]; seen?: readonly string[] } = {}): FoQuestion | null {
  const asked = new Set(ctx.askedKeys ?? [])
  const out: Array<FoQuestion | null> = []
  const p = ctx.picture ?? null
  const qe = (kinds: readonly QeKind[]) => { if (p) for (const k of kinds) out.push(qeQuestion(p, k, ctx.seen ?? [])) }
  if (reason === 'request_unanswered') {
    const need = requestNeed(String(req.note ?? ''), ctx.items ?? [], ctx.productNames ?? []) ?? (classifyRequest(req.note) !== 'topic' ? { kind: classifyRequest(req.note) as RequestNeed['kind'], what: 'it' } : null)
    if (need) { out.push(requestNeedQuestion(req, need)); out.push(requestReask(req, need)) }
    out.push(requestAnswerQuestion(req))
    qe(p ? [QE_MODE_KINDS[p.mode][0]!] : [])
  } else if (reason === 'lead_reused' || reason === 'repeat') {
    out.push(firstStoryQuestion(req))
    if (req.product) out.push(productMomentQuestion(req))
    qe(p ? p.missing : [])
  } else {
    out.push(finalThinQuestion(req, lead, { askedKeys: [...asked] }))
    qe(p ? p.missing : [])
  }
  return out.find((q): q is FoQuestion => !!q && !asked.has(q.key) && !GENERIC_QUESTION.test(q.question)) ?? null
}
/** 4. NEVER A SPOKEN URL: a link said as "link in bio" (the only words added, and only where her line had a link). */
const URL_RE = /\s*(?:\b(?:at|on|via|here|from)\s*:?\s*)?(?:\bhttps?:\/\/\S+|\bwww\.\S+|\b[a-z0-9-]+\.(?:com|co|shop|store|net|org|io|uk|au)(?:\/\S*)?)/gi
export function spokenLink(line: string): string {
  const t = String(line ?? '')
  if (!URL_RE.test(t)) return t
  URL_RE.lastIndex = 0
  const rest = t.replace(URL_RE, '').replace(/\s*[.!:,;-]+\s*$/, '').replace(/\s{2,}/g, ' ').trim()
  return rest ? `${rest}, link in bio.` : 'Link in bio.'
}
/**
 * Her call to action said as a sentence, with her words only: "Tide Mug, next batch drops in the shop, link in bio" → "The next batch
 * drops in the shop, and Tide Mug is at the link in my bio."; "FlowDesk free 14-day trial, link in bio" → "FlowDesk's free 14-day
 * trial is at the link in my bio.". A part with no verb ("50 ml jar") is left to her product lines. Anything else is said as on file.
 */
export function spokenCta(line: string, productName: string | null = null): string {
  const t = String(line ?? '').trim().replace(/[.!\s]+$/, '')
  const m = /^(.+?),?\s*(?:the\s+)?link (?:is\s+)?in (?:my\s+)?bio$/i.exec(t)
  if (!m) return String(line ?? '').trim()
  const segs = m[1]!.split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean)
  if (!segs.length || segs.some((x) => /[?:;]/.test(x))) return String(line ?? '').trim()
  const first = segs[0]!
  const name = productName && first.toLowerCase().startsWith(productName.toLowerCase()) ? first.slice(0, productName.length) : first
  const more = first.slice(name.length).trim()
  if (more && /\b(?:is|are|was|has|have|gets?|drops?|ships?)\b/i.test(more)) return String(line ?? '').trim()
  const subject = more ? `${name}'s ${more}` : name
  const said = segs.slice(1).filter((x) => /\b(?:drops?|ships?|opens?|launch(?:es)?|restocks?|is|are|comes?|returns?|starts?|ends?)\b/i.test(x))
    .map((x) => (/^(?:next|new|last|first)\b/i.test(x) ? `the ${x}` : x))
  const tail = `${subject} is at the link in my bio.`
  if (!said.length) return tail
  const lead = said.join(', and ')
  return `${lead.charAt(0).toUpperCase()}${lead.slice(1)}, and ${tail}`
}
/** At most this many spoken product lines close a script with a story of hers. */
export const FINAL_PRODUCT_LINES = 2
/** Owner, 10 Dec: a stand-alone spoken beat under this many words is a fragment (a list item, a product or offer line aside). */
export const FINAL_MIN_LINE_WORDS = 6
/** Owner, 10 Dec: her general facts in one script, at most (the budget is a ceiling, never a target). */
export const FINAL_MAX_FACTS = 2
/** A script built only from the product's facts (no story of hers): at most this many of them. */
export const FINAL_PRODUCT_ONLY_LINES = 4
/** 5. A TIME SAID ON ITS OWN ("The spring after we launched.", "Last winter."): a detail of the story, never its own line. */
const TIME_NP = /^(?:(?:the|that|this|last|next|one|early|late|in|on)\s+)?(?:(?:same|following|first|very|whole|next|early|late)\s+)?(?:spring|summer|autumn|fall|winter|year|month|week|day|morning|evening|night|afternoon|weekend|christmas|season|launch|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|\d{4})s?(?:\s+(?:after|before|when|of|that)\b[^,;!?]*)?[.!]?$/i
export function timeFragment(sentence: string): boolean {
  const t = String(sentence ?? '').trim()
  return wc(t) <= 8 && TIME_NP.test(t)
}
/** Joins a time fragment to its story sentence ("…, the spring after we launched."). Null when it would be too long or says it already. */
export function joinFragment(host: string, fragment: string): string | null {
  const h = String(host ?? '').trim()
  const what = String(fragment ?? '').trim().replace(/[.!]+$/, '')
  if (!h || !what || /\?$/.test(h) || wc(h) + wc(what) > 36 || h.toLowerCase().includes(what.toLowerCase())) return null
  return `${h.replace(/[.!]+$/, '')}, ${what.charAt(0).toLowerCase()}${what.slice(1)}.`
}
/** 6. FAILURE BEFORE FIX: a line that tells what went wrong, and one that tells what fixed it. */
const FAILURE = /\b(?:broke|broken|failed|fail|lost|mistake|problem|stuck|wrong|couldn'?t|didn'?t work|went wrong|messed|chaos|nobody knew|missed|cracked|forgot)\b/i
const FIX = /\b(?:fixed|solved|so (?:i|we)|started|switched|wrote|now (?:i|we)|halved|worked|finally|since then|the fix|changed)\b/i
export const failureLine = (t: string) => FAILURE.test(t) && !FIX.test(t)
export const fixLine = (t: string) => FIX.test(t) && !FAILURE.test(t)
/** 7. THE REQUESTED FORMAT (C14): from the request, else the reference's own read. */
export type FinalFormat = 'mistakes' | 'wish_knew' | 'confession'
const FORMAT_RE: Array<[FinalFormat, RegExp]> = [
  ['wish_knew', /\b(?:wish i(?:'d)? (?:had )?known|wish i knew|things i wish|before you start|i learned the hard way|what i'?d tell my younger)\b/i],
  ['confession', /\b(?:confession|confess|admit|never told|honest truth|embarrass\w*)\b/i],
  ['mistakes', /\b(?:mistakes?|errors?|don'?t make|what not to|things i got wrong|avoid)\b/i],
]
export function requestFormat(note: unknown, referenceText: unknown = ''): FinalFormat | null {
  for (const src of [String(note ?? ''), String(referenceText ?? '')]) for (const [f, re] of FORMAT_RE) if (re.test(src)) return f
  return null
}
const FORMAT_LINE: Record<FinalFormat, RegExp> = {
  mistakes: /\b(?:mistake|wrong|didn'?t|forgot|should have|shouldn'?t|lost|broke|never again|instead)\b/i,
  wish_knew: /\b(?:wish|learned|learnt|should have|turns out|now i know|nobody told|i didn'?t know|i knew)\b/i,
  confession: /\b(?:admit|honest|never told|truth|embarrass\w*|confess|secret|i was wrong|i thought)\b/i,
}
/** A line of hers that carries the format's own beat (a mistake, a lesson, an admission). */
export function formatLine(text: unknown, f: FinalFormat | null | undefined): boolean { return !!f && FORMAT_LINE[f].test(String(text ?? '')) }
/** 8. HOOK TYPES: what a hook does for the viewer. Every hook option is one of her own lines; the types are only how they are spread. */
export type HookType = 'outcome' | 'contrast' | 'curiosity'
const OUTCOME = /\d|\b(?:halved|doubled|tripled|saved|sold|grew|made|lost|won|finally|now (?:i|we)|went from|changed|result)\b/i
const CONTRAST = /\b(?:but|instead|used to|not|never|before|after|vs|versus|wrong|until|only|the opposite|rather than)\b/i
export function hookType(h: string): HookType {
  const t = String(h ?? '')
  if (OUTCOME.test(t)) return 'outcome'
  if (CONTRAST.test(t)) return 'contrast'
  return 'curiosity'
}

// ── OWNER, 8 DEC (revisions to the quality fixes): reference before plan, fill before asking, check the plan ─────
/** The reference read the plan follows: its beats, the promise its hook makes, its format, and whether it is a list. */
export interface PlanReference { format: FinalFormat | null; shape: 'list' | 'story' | null; count: number | null; hookPromise: string | null; beats: string[] }
const REF_NUM: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
const REF_LIST = /\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+(?:\w+\s+)?(?:things|mistakes|ways|reasons|tips|steps|signs|rules|lessons|myths|errors)\b|\b(?:mistakes|tips|lessons|things i wish)\b[^.]*\blist\b|\blist(?:icle)?\b|\bcountdown\b|\btop \d+\b/i
const REF_COUNT = /\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+(?:\w+\s+)?(?:things|mistakes|ways|reasons|tips|steps|signs|rules|lessons|myths|errors)\b/i
const REF_ITEM = /^\s*(?:#?\d{1,2}[.):]|(?:mistake|tip|lesson|reason|step|sign|rule|number)\s*(?:#?\d{1,2}|one|two|three|four|five)\b|(?:first|second|third|fourth|fifth|next|last|final)(?:ly)?\b)/i
/**
 * THE REFERENCE READ, LOADED BEFORE THE PLAN. `structure` is the reference's analysed structure (transcripts.structure:
 * format_label, beats, and a hook promise when the read carries one). Nothing here is a claim about her: only the shape
 * of the video she is adapting. Null fields when the read does not say.
 */
export function referenceReadForPlan(structure: unknown, note: unknown = ''): PlanReference | null {
  const st = structure && typeof structure === 'object' && !Array.isArray(structure) ? structure as Record<string, unknown> : null
  const label = typeof st?.format_label === 'string' ? st.format_label.trim() : ''
  const beats = Array.isArray(st?.beats) ? (st!.beats as unknown[]).map((b) => (b && typeof b === 'object' ? String((b as { beat?: unknown }).beat ?? '') : typeof b === 'string' ? b : '').trim()).filter(Boolean) : []
  const mech = st?.mechanism && typeof st.mechanism === 'object' ? st.mechanism as Record<string, unknown> : null
  const promise0 = [st?.hook_promise, mech?.hook_promise, st?.hook].find((x) => typeof x === 'string' && x.trim()) as string | undefined
  const hookPromise = promise0?.trim() || beats[0] || null
  const noteS = String(note ?? '')
  if (!st && !noteS.trim()) return null
  const text = [label, ...beats].join('. ')
  const format = requestFormat(noteS, text)
  const m = REF_LIST.exec(`${label} ${noteS} ${promise0 ?? ''}`)
  const enumCount = mech?.enumeration && typeof mech.enumeration === 'object' ? Number((mech.enumeration as { count?: unknown }).count) : NaN
  const cm = REF_COUNT.exec(`${label} ${promise0 ?? ''} ${noteS}`)
  const count = Number.isInteger(enumCount) && enumCount >= 2 ? enumCount : cm?.[1] ? (REF_NUM[cm[1].toLowerCase()] ?? (Number(cm[1]) || null)) : null
  const itemBeats = beats.filter((b) => REF_ITEM.test(b)).length
  const list = !!m || itemBeats >= 2 || count != null
  return { format, shape: list ? 'list' : beats.length ? 'story' : null, count, hookPromise, beats }
}

/**
 * FILL BEFORE ASKING (owner, 8 Dec). A plan under the length floor first takes more of her OWN lines that fit the
 * request: other stories, her answers, product facts, her views. Ranked by fit to the request; never a line one of her
 * last 3 scripts said, never a story that led one of them, never another product's line. Nothing is written by a model.
 */
export function fillPlan(plan: BeatPlan, items: readonly WriterItem[], o: { note: string; floor: number; usedLately?: readonly string[]; leads3?: ReadonlySet<string>; products?: ReadonlyArray<{ id: string; name: string }>; format?: FinalFormat | null }): { plan: BeatPlan; added: number } {
  if (plan.words >= o.floor || !plan.beats.some((b) => b.role !== 'cta')) return { plan, added: 0 }
  const prods = o.products ?? []
  const names = prods.map((p) => p.name)
  const target = plan.product ?? null
  const allowedIds = allowedProducts(target, o.note, prods)
  const inPlan = new Set(plan.beats.map((b) => b.source))
  const said = recentSaid(o.usedLately ?? [])
  const planSents = plan.beats.flatMap((b) => b.text.split(SENT))
  const thisRequest = foSlug(o.note)
  const productLines = plan.beats.filter((b) => b.role === 'product').length
  const story = (it: WriterItem) => it.origin === 'her_story'
  const pool = items.filter((it) => {
    if ((it.layer !== 'fact' && !it.opinion) || it.profile || it.id === 'note' || !it.text.trim() || inPlan.has(it.id) || metaInstruction(it.text)) return false
    if (it.origin === 'offer' || it.origin === 'urgency') return false
    if (it.origin === 'product_fact') return !!target && it.productId === target && productLines < FINAL_PRODUCT_LINES
    if (!['her_story', 'her_fact', 'her_answer'].includes(String(it.origin)) && !it.opinion) return false
    // An answer to another story's question, or to another request's own question, belongs there.
    if (/(?:^|:)mn:fo:piece:/.test(it.id)) return false
    const rq = /(?:^|:)mn:fo:request:([^:]+)/.exec(it.id)
    if (rq && rq[1] !== thisRequest) return false
    if (rq && !answerFitsRequest(o.note, it.text, names)) return false
    if (!productAllowed(it, allowedIds, prods)) return false
    if (o.leads3?.has(it.id) || said(it.text)) return false
    if (planSents.some((s) => nearDuplicate(s, it.text)) || (story(it) && plan.beats.some((b) => (b.role === 'lead' || b.role === 'support') && overlap(it.text, b.text) >= 0.6))) return false
    return fitsTopic(it.text, o.note, names) || formatLine(it.text, o.format) || (!!target && (it.productId === target || namedProducts(it.text, prods).includes(target)))
  })
  const fit = (it: WriterItem) => overlap(it.text, o.note) + (formatLine(it.text, o.format) ? 1 : 0) + (it.origin === 'product_fact' ? -0.5 : 0)
  const ranked = [...pool].sort((a, b) => fit(b) - fit(a) || a.id.localeCompare(b.id))
  const beats = plan.beats.map((b) => ({ ...b }))
  let words = plan.words
  let added = 0
  let pl = productLines
  const prodName = prods.find((p) => p.id === target)?.name ?? ''
  for (const it of ranked) {
    if (words >= o.floor) break
    const isProd = it.origin === 'product_fact'
    if (isProd && pl >= FINAL_PRODUCT_LINES) continue
    const t0 = (isProd ? sayableProductFact(it.text, prodName, it.field) : cleanHerText(it.text)).trim()
    const text = /[.!?]$/.test(t0) || !t0 ? t0 : `${t0}.`
    if (!text.trim() || words + wc(text) > Math.max(plan.budget.max, o.floor + 20)) continue
    const beat: PlanBeat = { n: 0, role: isProd ? 'product' : story(it) ? 'support' : it.opinion ? 'opinion' : 'fact', source: it.id, ref: it.ref, origin: String(it.origin ?? ''), text, story: story(it) ? it.id : null, must: false, filled: true }
    // Her point goes before the product block; a product fact joins the product block; the call to action stays last.
    const at = isProd ? beats.findIndex((b) => b.role === 'cta') : beats.findIndex((b) => b.role === 'product' || b.role === 'cta')
    beats.splice(at < 0 ? beats.length : at, 0, beat)
    words += wc(text); added++; if (isProd) pl++
  }
  if (!added) return { plan, added: 0 }
  beats.forEach((b, k) => { b.n = k + 1 })
  return { plan: { ...plan, beats, words }, added }
}

// ── THE TWO FREE STEPS BEFORE WRITING (owner, 10 Dec: questions → directions → write) ─────────────────────────────────────
/**
 * The step a final-path request asks for. `questions`: QE v2's questions (or none), nothing written, nothing spent.
 * `directions`: three direction cards from her answers and facts, nothing written, nothing spent. A request that carries
 * an angle (her pick, or "let Twin pick") always writes; a request with no `flow_step` is the old single request.
 */
export type FlowStepName = 'questions' | 'directions'
export function flowStepOf(body: { flow_step?: unknown; angle?: unknown }): FlowStepName | null {
  const a = body.angle
  const hasAngle = !!a && (typeof a === 'object' ? !!String((a as { kind?: unknown }).kind ?? '').trim() || !!String((a as { gist?: unknown }).gist ?? '').trim() : !!String(a).trim())
  if (hasAngle) return null
  return body.flow_step === 'questions' || body.flow_step === 'directions' ? body.flow_step : null
}
export type DirectionKind = 'feeling_story' | 'contrarian_claim' | 'result_first' | 'problem_question'
export interface DirectionCard { kind: DirectionKind; label: string; gist: string; /** The line the script would open on: her own words. */ opening: string | null; /** Her items this direction would use. */ uses: Array<{ id: string; text: string }>; /** What is still missing for it, in plain words (empty: ready). */ needs: string[] }
// B3 (clash map): ANGLE_KINDS is the single source of the direction card labels.
const DIRECTION_LABEL: Record<DirectionKind, string> = { feeling_story: ANGLE_KINDS.feeling_story.short, contrarian_claim: ANGLE_KINDS.contrarian_claim.short, result_first: ANGLE_KINDS.result_first.short, problem_question: ANGLE_KINDS.problem_question.short }
const firstSentenceOf = (t: string) => (String(t ?? '').replace(/\s+/g, ' ').trim().split(SENT)[0] ?? '').trim()
// Slice 11 Dec: a stance, not a story that happens to say "never"/"always"; a change, not a bare price.
const STANCE_LINE = /\b(?:i think|i believe|i don'?t think|i'?d rather|most (?:people|beginners|shops|small|of you)|nobody|everyone (?:says|thinks|tells)|the (?:only|real|best|worst|biggest)|(?:is|are) (?:overrated|a myth|wrong)|you don'?t need|stop (?:buying|doing|using)|matters? more|(?:should|shouldn'?t) (?:be|have|use|buy))\b/i
const TOLD_EVENT = /^(?:so |okay so |real talk,? )?(?:after|when|last|on a|one (?:day|time)|i (?:asked|spent|opened|went|was|had|tried|got|made|lost|found))\b/i
const CHANGE_LINE = /\b(?:now|since then|halved|doubled|tripled|sold out|no longer|stopped|went from|came right|cut|saved|grew|dropped|down to|up to|from \S+ (?:to|into)|works?|worked)\b/i
const PRICE_ONLY = /^\s*(?:[$£€]\s?\d[\d.,]*|\d[\d.,]*\s?(?:dollars|usd|pounds|euros))\s+(?:for|per|a|an)\b/i
const cardSentences = (t: string) => String(t ?? '').replace(/\s+/g, ' ').trim().split(SENT).map((x) => x.trim()).filter(Boolean)
/** The sentence of hers this card opens on: the first one that passes the card's test, else her first sentence. */
const openingWhere = (t: string, ok: (s: string) => boolean) => cardSentences(t).find(ok) ?? cardSentences(t)[0] ?? ''
const isStance = (x: string) => STANCE_LINE.test(x) && !TOLD_EVENT.test(x)
const isResult = (x: string) => CHANGE_LINE.test(x) && !PRICE_ONLY.test(x)
/** How/why/what questions get an "answer the question" card too, not only yes-or-no ones (slice 11 Dec). */
export function questionRequest(note: unknown): boolean {
  const n = String(note ?? '').replace(/\s+/g, ' ').trim()
  return yesNoRequest(n) || /^(?:how|why|what|which|when|where|who)\b/i.test(n) || /\?\s*$/.test(n)
}
/**
 * THREE DIRECTION CARDS (owner, 10 Dec), built only from her items: each opens on a line of hers, lists what it uses, and says
 * plainly what is missing. No model call; nothing is spent. A yes-or-no request leads with "answer the question".
 */
export function directionCards(i: { note: string; items: readonly WriterItem[]; lead: { id: string; text: string } | null; productNames?: readonly string[]; missing?: readonly string[]; /** Create v1: every candidate, so the niche playbook can choose the 3. */ all?: boolean }): DirectionCard[] {
  const names = i.productNames ?? []
  const usable = i.items.filter((it) => it.layer === 'fact' && !it.profile && it.id !== 'note' && it.origin !== 'offer' && it.origin !== 'urgency' && !!it.text.trim() && !metaInstruction(it.text))
  const fit = usable.filter((it) => fitsTopic(it.text, i.note, names))
  const pool = fit.length ? [...fit, ...usable.filter((it) => !fit.includes(it))] : usable
  const story = i.lead ? (usable.find((it) => it.id === i.lead!.id) ?? { id: i.lead.id, text: i.lead.text }) : pool.find((it) => it.origin === 'her_story') ?? null
  // A stance of hers: flagged as an opinion and not told as an event, or a stance sentence in a line of hers.
  const opinion = pool.find((it) => it.id !== story?.id && it.origin !== 'product_fact' && cardSentences(it.text).some(isStance))
    ?? pool.find((it) => it.opinion && it.id !== story?.id && !TOLD_EVENT.test(cardSentences(it.text)[0] ?? '')) ?? null
  // A change she saw: never a bare price or product fact.
  const result = pool.find((it) => it.id !== story?.id && it.origin !== 'product_fact' && cardSentences(it.text).some(isResult)) ?? null
  const answer = questionRequest(i.note) ? pool.find((it) => answersYesNo(i.note, it.text, names)) ?? null : null
  const extraNeeds = [...(i.missing ?? [])]
  const card = (kind: DirectionKind, main: { id: string; text: string } | null, need: string, gist: string): DirectionCard => {
    const support = main ? pool.filter((it) => it.id !== main.id && !(kind === 'feeling_story' && it.origin === 'product_fact')).slice(0, 2) : []
    const uses = main ? [main, ...support].map((u) => ({ id: u.id, text: u.text })) : []
    const opening = !main ? null : kind === 'result_first' ? openingWhere(main.text, isResult) : kind === 'contrarian_claim' ? openingWhere(main.text, isStance) : firstSentenceOf(main.text)
    return { kind, label: DIRECTION_LABEL[kind], gist, opening, uses, needs: [...(main ? [] : [need]), ...extraNeeds] }
  }
  const out: DirectionCard[] = []
  if (questionRequest(i.note)) out.push(card('problem_question', answer, 'The answer to this question, in your own words.', 'Answer it plainly, then show why.'))
  out.push(card('feeling_story', story, 'One real moment of yours this is about.', 'Open on what happened to you.'))
  out.push(card('contrarian_claim', opinion, 'Your own view on this, in one sentence.', 'Say what most people get wrong.'))
  out.push(card('result_first', result, 'A result you saw, with a number if you have one.', 'Lead with what changed.'))
  return i.all ? out : out.slice(0, 3)
}

