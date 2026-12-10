// THE QUESTIONS ASKED AFTER THE SCAN, BUILT FROM WHAT THE SCAN FOUND.
//
// ⚠️ OWNER REPORT (2026-12): the questions after the scan were generic. They
// were the same three intents for everyone (`OPENING_THREE`), worded from a
// fixed per-niche table. Nothing in them came from her own posts, so a creator
// who had just watched Twin read her account was asked "what is something you
// learned the expensive way?" as if it had read nothing.
//
// ⚖️ NOW EACH QUESTION NAMES ONE CONCRETE THING FROM HER OWN MATERIAL — a
// product in her library, a topic she posted about, a position she stated on
// camera — and asks for the story behind it: the moment, the result, the number.
//
// ⚠️ NOTHING HERE MAY INVENT A FACT. A question is a fixed template plus her own
// text, copied (trimmed of surrounding space and a trailing full stop, never
// reworded, never cut mid-sentence). A row whose text is too long to quote whole
// is skipped, not shortened: a cut quote can say the opposite of what she said.
//
// ⚖️ EXACTLY ONE FALLBACK. When the scan found nothing usable (a new account, a
// scan whose rows have not landed, everything already answered), the caller's
// niche-worded bank is returned unchanged and `basis` says so.
import type { CreatorQuestion } from './creatorQuestions'
import { CREATOR_QUESTIONS, OPENING_THREE } from './creatorQuestions'
import { anchorAllToSubNiche, creatorQuestionsFor, openingQuestionsFor, type SellsKind } from './nicheQuestions'

/** One `creator_knowledge` row as the scan wrote it (source transcript or caption). */
export interface ScanKnowledgeRow {
  id: string
  kind: string
  text: string
  basis?: string | null
  source?: string | null
  /** One sentence of her own speech behind the row, when the extractor kept it. */
  evidence?: string | null
  topic_key?: string | null
  /** Private matter is never quoted back, even to her, in a question. */
  sensitive?: boolean | null
  /** She switched this fact off; it is not hers to be asked about. */
  creator_excluded_at?: string | null
}

export interface ScanProduct {
  id: string
  name: string
}

export interface ScanQuestionInput {
  rows: readonly ScanKnowledgeRow[]
  products?: readonly ScanProduct[]
  profile?: { niche?: string | null; sub_niche?: string | null; offer?: string | null } | null
  /** Question ids already answered or skipped (`loadQuestionsPut`). */
  alreadyPut?: readonly string[]
  /** `topic_key`s of her existing answers ('asked' rows). */
  answeredTopics?: readonly string[]
  /** The one fallback: the niche-worded bank (`bankQuestionsFor`). */
  fallback: readonly CreatorQuestion[]
}

export type ScanQuestionBasis = 'scan' | 'niche_bank'

export interface ScanQuestionPlan {
  basis: ScanQuestionBasis
  questions: readonly CreatorQuestion[]
}

/** The question id for an item of her material. Stable, so "already asked" holds. */
export const scanQuestionId = (kind: 'product' | 'topic' | 'opinion', id: string): string => `scan:${kind}:${id}`

const MAX = 3
const NAME_MAX = 60
const TOPIC_MAX = 60
const TOPIC_WORDS = 8
const QUOTE_MAX = 140

const clean = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim()
/** Only a trailing full stop is dropped (the quote is followed by our own
 *  punctuation). Nothing else about her text changes. */
const unstop = (s: string): string => s.replace(/\.+$/, '').trim()
const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const usable = (r: ScanKnowledgeRow): boolean =>
  !!r && typeof r.id === 'string' && r.id !== ''
  && r.sensitive !== true && !r.creator_excluded_at
  // ⚠️ AN INFERRED ROW IS NEVER PUT IN HER MOUTH, and "you posted about X" is.
  && (r.basis === 'stated' || r.basis === 'demonstrated')
  && (r.source === 'transcript' || r.source === 'caption')

/** A short noun phrase, not a sentence: "wired vs wireless earbuds". */
function topicPhrase(text: string): string | null {
  const t = unstop(clean(text))
  if (t.length < 3 || t.length > TOPIC_MAX) return null
  if (t.split(' ').length > TOPIC_WORDS) return null
  if (/[.!?;:"“”]/.test(t)) return null
  return t
}

function quotable(text: unknown): string | null {
  const t = unstop(clean(text))
  if (t.length < 12 || t.length > QUOTE_MAX) return null
  if (/["“”]/.test(t)) return null
  return t
}

function productName(name: unknown): string | null {
  const t = clean(name)
  if (t.length < 2 || t.length > NAME_MAX) return null
  if (/[.!?;"“”]$/.test(t) || /["“”]/.test(t)) return null
  return t
}

function productQuestion(id: string, name: string): CreatorQuestion {
  return {
    id: scanQuestionId('product', id),
    ask: `What's one real result someone got from ${name}? What changed for them, and how long did it take?`,
    kind: 'experience',
    hint: 'Who it was, what changed, and the number if there is one. "Cut her prep from 3 hours to 40 minutes" beats "great results".',
  }
}

function topicQuestion(id: string, topic: string): CreatorQuestion {
  return {
    id: scanQuestionId('topic', id),
    ask: `You've posted about ${topic}. What happened the first time you tried it yourself, and what changed after?`,
    kind: 'experience',
    hint: 'The moment itself: what you did, what went wrong or right, and what you do differently now.',
  }
}

function opinionQuestion(id: string, quote: string, own: boolean): CreatorQuestion {
  return {
    id: scanQuestionId('opinion', id),
    // ⚖️ "You said" ONLY OVER HER OWN SPOKEN SENTENCE. Over the extractor's
    // distillate the frame says where it came from instead.
    ask: own
      ? `You said "${quote}". What happened that made you believe that?`
      : `From your videos: "${quote}". What happened that made you see it this way?`,
    kind: 'experience',
    hint: 'The moment or the result that convinced you. One real example beats a principle.',
  }
}

/**
 * Up to three specific questions from her scanned material, or the niche bank.
 *
 * Preference: one product, one topic, one opinion; then any slot left is filled
 * from the remaining topics, opinions and products, in that order.
 */
export function scanQuestionsFor(input: ScanQuestionInput): ScanQuestionPlan {
  const put = new Set((input.alreadyPut ?? []).map(String))
  const answeredTopics = new Set((input.answeredTopics ?? []).map(String).filter(Boolean))
  const seenText = new Set<string>()
  const open = (qid: string, topicKey: string, text: string): boolean => {
    if (put.has(qid) || answeredTopics.has(topicKey)) return false
    const n = norm(text)
    if (!n || seenText.has(n)) return false
    return true
  }
  const keyOf = (r: ScanKnowledgeRow, qid: string): string => clean(r.topic_key) || qid

  const products: CreatorQuestion[] = []
  for (const p of input.products ?? []) {
    const name = productName(p?.name)
    if (!name || !p.id) continue
    const q = productQuestion(String(p.id), name)
    if (!open(q.id, q.id, name)) continue
    seenText.add(norm(name))
    products.push({ ...q, topicKey: q.id })
  }
  // Her stated offer stands in for a product only when the library is empty.
  if (products.length === 0) {
    const offer = productName(input.profile?.offer)
    if (offer && offer.split(' ').length <= TOPIC_WORDS) {
      const q = productQuestion('offer', offer)
      if (open(q.id, q.id, offer)) { seenText.add(norm(offer)); products.push({ ...q, topicKey: q.id }) }
    }
  }

  const rows = (input.rows ?? []).filter(usable)

  const topics: CreatorQuestion[] = []
  for (const r of rows) {
    if (r.kind !== 'topic' && r.kind !== 'covered') continue
    const t = topicPhrase(r.text)
    if (!t) continue
    const q = topicQuestion(r.id, t)
    const key = keyOf(r, q.id)
    if (!open(q.id, key, t)) continue
    seenText.add(norm(t))
    topics.push({ ...q, topicKey: key })
  }

  const opinions: CreatorQuestion[] = []
  for (const r of rows) {
    // ⚠️ A STATED POSITION, FROM SPEECH. A caption proves a video was made,
    // never what she concluded in it.
    if (r.kind !== 'opinion' || r.basis !== 'stated' || r.source !== 'transcript') continue
    const own = quotable(r.evidence)
    const quote = own ?? quotable(r.text)
    if (!quote) continue
    const q = opinionQuestion(r.id, quote, own !== null)
    const key = keyOf(r, q.id)
    if (!open(q.id, key, quote)) continue
    seenText.add(norm(quote))
    opinions.push({ ...q, topicKey: key })
  }

  const picked: CreatorQuestion[] = []
  for (const list of [products, topics, opinions]) if (list.length) picked.push(list.shift()!)
  for (const list of [topics, opinions, products]) {
    while (picked.length < MAX && list.length) picked.push(list.shift()!)
  }
  const questions = picked.slice(0, MAX)
  if (questions.length > 0) return { basis: 'scan', questions }
  return { basis: 'niche_bank', questions: input.fallback }
}

/**
 * The opening three from the bank, worded by niche, sells and follower band.
 * The fallback for `scanQuestionsFor`, and what `StoryInterview` asks when it
 * is given no set. Same ids as always, so "already answered" still holds.
 */
export function bankQuestionsFor(opts: {
  niche?: string | null
  subNiche?: string | null
  sells?: SellsKind | 'none' | null
  stageBand?: string | null
  questionIds?: readonly string[]
} = {}): readonly CreatorQuestion[] {
  const sells = opts.sells ?? null
  const subNiche = opts.subNiche ?? null
  const byNiche = creatorQuestionsFor(opts.niche ?? null, CREATOR_QUESTIONS, sells === 'none' ? null : sells, subNiche)
  const worded = openingQuestionsFor(byNiche, sells, opts.stageBand ?? null)
  const set = (opts.questionIds ?? OPENING_THREE)
    .map((id) => worded.find((x) => x.id === id))
    .filter((q): q is CreatorQuestion => !!q)
  return anchorAllToSubNiche(set, subNiche)
}
