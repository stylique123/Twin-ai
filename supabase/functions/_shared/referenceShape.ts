// GENERATED FROM packages/shared/src/script/referenceShape.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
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
 * A/B 11 Dec (16 reference fixtures, gemini-2.5-flash N=1 stand-in): filtering her off-topic lines out of the plan (3.6 vs
 * 6.1) and telling the writer to copy the reference's moves and rhythm (5.0 vs 6.1) both made scripts shorter and scored
 * lower, so neither ships. What ships: when the word match finds no lead story, the topic after the format words picks
 * one (#51 "process reveal… mugs" and #52 "hot take… AI summaries" went from no script to 9 and 9).
 */
import type { StorySelection } from './finalWriter.ts'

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
