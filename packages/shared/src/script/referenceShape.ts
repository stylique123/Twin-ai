/**
 * A REFERENCE VIDEO GIVES THE SCRIPT ITS SHAPE, NEVER ITS CONTENT (Mirror thread, 11 Dec).
 *
 * When a creator pastes a video she liked, the script copies the reference's STRUCTURE (the hook move, the order of its
 * beats, their timing, where the close goes) and fills each move only with HER material that is about THIS video's topic.
 * When nothing of hers fits a move, the move is skipped (a list says fewer items, never "First… Third…"); when nothing of
 * hers fits the topic at all, she is asked one question instead of being given a script built from unrelated items.
 *
 * Live-38 evidence (aud22/aud23, reference slice 5.5): a lead story was picked first and the shape was filled with up to 12
 * optional unrelated items (#49 candle anecdote + setups + a mistakes list; #54 "First… Third…"; #68 labels + patch test +
 * routines). Three of 16 reference requests stopped with an empty plan because the request's FORMAT words ("myth-busting",
 * "process reveal", "hot take") were read as its topic.
 *
 * Nothing here is a claim about her and nothing here carries the reference's words: only its moves ("Hook", "Mistake one",
 * "Turn", "Close") and their timing.
 */
import type { BeatPlan, PlanBeat, PlanReference, StorySelection } from './finalWriter.ts'

/** Words that name a reference's FORMAT, not her topic. */
const FORMAT_WORDS = /\b(?:remix|copy|use|follow|do|stay close to|the|this|that|these|shape|structure|format|pacing|style|template|video|clip|reel|myth-?busting|myth|bust(?:ing)?|hot take|take|process|reveal|before and after|rewrite|escalating|complaint|sketch|kids react|react|compilation|debate|one question|question|quiet|slow|rapid|confession|almost-quit|almost quit|student taught the teacher|things i wish i knew|mistakes? list|mistake then fix|list|do this not that|care routine|routine|of|a|an)\b/gi

/**
 * THE TOPIC OF A REFERENCE REQUEST. "remix this myth-busting format for coffee storage" is about coffee storage: the words
 * before the last "for / about / with / on" name the reference's format, the words after it name her topic. A note with no
 * such tail keeps every word that is not a format word.
 */
export function referenceTopicNote(note: unknown): string {
  const n = String(note ?? '').replace(/\s+/g, ' ').trim()
  if (!n) return ''
  const m = /\b(?:format|structure|video|shape|pacing|sketch|compilation|take|reel|clip|style|template|list|routine)\b.*?\b(?:for|about|with|on)\s+(.+)$/i.exec(n)
  if (m?.[1] && /[a-z]{3,}/i.test(m[1])) return m[1].trim()
  const rest = n.replace(FORMAT_WORDS, ' ').replace(/\s+/g, ' ').trim()
  return rest || n
}

const tokens = (t: string) => (String(t ?? '').toLowerCase().match(/[a-z][a-z']{1,}/g) ?? []).map((w) => w.replace(/'s$/, '').replace(/'/g, ''))
const STOP = new Set('the and for with about one how day that this what when your you our my her his its are was were was have has had from into out not but just very really then than them they their there here also only more most some any all can will would could should did does how why who'.split(' '))
/** Prefix stem: "summaries", "summarize" and "summarizers" share "summa"+"r"; short words compare whole. */
const pfx = (w: string) => (w.length >= 6 ? w.slice(0, 6) : w.length >= 4 ? w.replace(/(?:es|s)$/, '') : w)
const topicKeys = (t: string) => tokens(t).filter((w) => (w.length >= 3 || w === 'ai') && !STOP.has(w)).map(pfx)

/** How many of the topic's words a line touches (prefix-stemmed, so "summaries" meets "summarize"). */
export function topicHits(text: unknown, topic: unknown): number {
  const want = new Set(topicKeys(String(topic ?? '')))
  if (!want.size) return 0
  const have = new Set(topicKeys(String(text ?? '')))
  let n = 0
  for (const w of want) if (have.has(w) || [...have].some((h) => h.length >= 4 && w.length >= 4 && (h.startsWith(w) || w.startsWith(h)))) n++
  return n
}

/**
 * NO LEAD STORY FROM THE WORD MATCH: in a reference request, the story of hers that touches the most topic words leads
 * (prefix-stemmed). Null when none touches it: then she is asked, never given an unrelated story.
 */
export function referenceLead(sel: StorySelection, rows: ReadonlyArray<{ id: string; text: string }>, topic: string): StorySelection {
  if (sel.lead) return sel
  const best = rows.map((r, i) => ({ r, i, h: topicHits(r.text, topic) })).filter((x) => x.h > 0).sort((a, b) => b.h - a.h || a.i - b.i)[0]
  return best ? { ...sel, lead: best.r.id, others: sel.others.filter((id) => id !== best.r.id) } : sel
}

/** One move of the reference: its name ("Hook", "Mistake one", "Turn") and job, never its content. */
export interface ReferenceMove { move: string; job: string | null; atSec: number | null }

/** The reference's moves, in order: the label before the colon of each analysed beat (the part after it is the reference's own content). */
export function referenceMoves(structure: unknown): ReferenceMove[] {
  const st = structure && typeof structure === 'object' && !Array.isArray(structure) ? structure as Record<string, unknown> : null
  const beats = Array.isArray(st?.beats) ? st!.beats as unknown[] : []
  return beats.map((b) => {
    const o = b && typeof b === 'object' ? b as Record<string, unknown> : { beat: b }
    const raw = String(o.beat ?? '').trim()
    const head = raw.includes(':') ? raw.split(':')[0]!.trim() : raw.split(/\s+/).slice(0, 4).join(' ')
    const at = Number(o.at_sec)
    return { move: head, job: typeof o.goal === 'string' && o.goal.trim() ? o.goal.trim() : null, atSec: Number.isFinite(at) ? at : null }
  }).filter((m) => m.move)
}

const isClose = (m: string) => /^(?:close|cta|button|end|outro|sign-?off)\b/i.test(m)
const isHook = (m: string) => /^hook\b/i.test(m)
/** A move that tells something that happened (her story carries it). */
const STORY_MOVE = /\b(?:setup|low point|turn|moment|result|what (?:it|happened)|the line|change|problem|cause|story|before|after|reveal|reversal|escalation|own habit)\b/i

/**
 * THE PLAN, SHAPED BY THE REFERENCE. Her lines that are not about this video's topic leave the plan (they were the
 * "unrelated items" that filled the shape). A list reference's items of hers are said; her lead story is said only when the
 * reference has a move that tells something that happened. Nothing is added and nothing is reworded.
 */
export function shapePlanToReference(plan: BeatPlan, ref: PlanReference | null, structure: unknown, topic: string): BeatPlan {
  if (!ref || !plan.beats.length) return plan
  const moves = referenceMoves(structure)
  const storyMove = moves.some((m) => !isHook(m.move) && !isClose(m.move) && STORY_MOVE.test(m.move))
  // A list item is one of her points (a fact or a view); a story line marked as an item by its wording is not.
  const isItem = (b: PlanBeat) => !!b.item && (b.role === 'fact' || b.role === 'opinion')
  const listy = plan.shape === 'list' && plan.beats.some(isItem)
  const keep = (b: PlanBeat) => {
    if (b.role === 'cta' || b.role === 'product' || b.role === 'answer') return true
    if (isItem(b)) return true
    if (!b.optional) return listy && (b.role === 'lead' || b.role === 'support') ? storyMove || topicHits(b.text, topic) > 0 : true
    return topicHits(b.text, topic) > 0
  }
  let beats = plan.beats.filter(keep)
  // Her answer about a story that left the plan goes with it (it is a detail of THAT event).
  const stories = new Set(beats.filter((b) => b.role !== 'answer').map((b) => b.story).filter(Boolean))
  beats = beats.filter((b) => b.role !== 'answer' || !b.story || stories.has(b.story))
  // A list says at most as many items as the reference promised; the rest of hers stay out (never renumbered past a gap).
  if (listy && ref.count) { let k = 0; beats = beats.filter((b) => !isItem(b) || ++k <= ref.count!) }
  if (listy) beats = beats.map((b) => (isItem(b) ? { ...b, optional: false, must: true } : b.item ? { ...b, item: undefined, optional: true, must: false } : (b.role === 'lead' || b.role === 'support') && !storyMove ? { ...b, optional: true, must: false } : b))
  if (!beats.some((b) => b.role !== 'cta')) return { ...plan, beats: [] }
  return { ...plan, beats: beats.map((b, i) => ({ ...b, n: i + 1 })), pacing: moves.map((m) => m.move), words: beats.filter((b) => !b.optional).reduce((n, b) => n + b.text.split(/\s+/).filter(Boolean).length, 0) }
}

/**
 * THE REFERENCE'S SHAPE, FOR THE WRITER. Its moves with their timing scaled to her length, where its close sits, and the
 * rule for a move nothing of hers fits. Said after the beat plan; it replaces the plan's own LINE 1 rule.
 */
export function renderReferenceShape(structure: unknown, opts: { topic: string; seconds: number; refSeconds?: number | null; hasCta: boolean }): string {
  const moves = referenceMoves(structure)
  if (!moves.length) return ''
  const last = moves.reduce((m, x) => Math.max(m, x.atSec ?? 0), 0)
  const refLen = Math.max(opts.refSeconds ?? 0, last + 4, 1)
  const scale = opts.seconds / refLen
  const st = structure && typeof structure === 'object' ? structure as Record<string, unknown> : {}
  const pacing = typeof st.pacing === 'string' ? st.pacing : ''
  return [
    `THE REFERENCE'S SHAPE (she chose this video for its shape: copy its moves, their order, their timing and where its close sits; never its words, its subject or its facts). Her topic: "${opts.topic}".`,
    ...moves.map((m, k) => `${k + 1}. ${m.move}${m.job ? ` (job: ${m.job})` : ''}${m.atSec != null ? ` at about ${Math.round(m.atSec * scale)}s` : ''}`),
    ...(pacing ? [`Its pacing: ${pacing}.`] : []),
    'HOW TO FILL IT (this replaces the LINE 1 rule above):',
    `- Line 1 does the reference's hook move with her own material on "${opts.topic}" (her sharpest planned line, or a fact-free craft line naming the viewer's problem in her topic's words). 6 to 14 words.`,
    '- Each middle move is ONE planned beat of hers that does that job and is about her topic, in the reference\'s order. A beat that does not fit any move is left out, even if true. Never two of her stories in one script.',
    '- A middle move that none of her planned beats fits is skipped. A list says only the items she has, numbered without gaps ("First… Second…", never "First… Third…").',
    `- The close sits where the reference's close sits (last)${opts.hasCta ? ', with her planned call to action word for word' : ''}. A craft line may do the close's job (a question back, "save this") with no fact in it.`,
    '- Match the reference\'s rhythm: as many lines as it has moves, each about as long as its share of the time.',
    `- If NONE of her planned beats is about "${opts.topic}", do not write: return {"stop": "<one short question asking her for her own story or point about ${opts.topic}>"}.`,
  ].join('\n')
}
