// WHICH CANDIDATE THE DEEP READ TAKES NEXT, GIVEN WHICH GOALS ARE STILL SHORT.
//
// A playbook needs MIN_PLAYBOOK_VIDEOS (10) done reads of one goal. On prod
// (13 Dec) the done reads were educate 90, authority 13, leads 11, entertain
// 10, personal_brand 7, followers 6, conversations 4, sell 3: the top talking
// heads mostly teach, so reading in rank order would take weeks to reach 10
// sell videos. This only REORDERS the candidates the database already ranked
// (it never widens the pool, never labels a video, never skips one for good):
// a title cue says which goal a video is probably built for, and a goal that
// is still short moves its probable videos to the front. The goal that ends up
// in the row is still the model's own read of the video, never this guess.

import { MIN_PLAYBOOK_VIDEOS } from './deepReadParse.js'

export const NEEDED_GOALS = ['sell', 'leads', 'conversations', 'personal_brand', 'educate'] as const
export type NeededGoal = (typeof NEEDED_GOALS)[number]

const CUES: ReadonlyArray<{ goal: NeededGoal; test: RegExp }> = [
  { goal: 'sell', test: /\b(buy|shop|sale|discount|price[sd]?|\$\d+|order now|new drop|restock|launch(ed|ing)?|my (product|course|offer))\b/i },
  { goal: 'leads', test: /\b(dm me|comment\b|link in (my )?bio|free (guide|pdf|template|checklist|training)|sign up|waitlist|book a call|download)\b/i },
  { goal: 'conversations', test: /\b(debate|unpopular opinion|hot take|do you agree|am i wrong|thoughts\?|agree or disagree|controversial)\b/i },
  { goal: 'personal_brand', test: /\b(my story|storytime|how i (went|got|started|built|quit)|i quit|my journey|why i|i was|behind the scenes)\b/i },
]

/** The goal a title most likely belongs to, or null (no cue). A guess for ORDER only. */
export function goalHint(title: string | null | undefined): NeededGoal | null {
  const t = String(title ?? '')
  return CUES.find((c) => c.test.test(t))?.goal ?? null
}

/** Short goals first: how many more done reads each goal still needs (0 once it has enough). */
export function shortfall(doneByGoal: Readonly<Record<string, number>>): Record<NeededGoal, number> {
  const out = {} as Record<NeededGoal, number>
  for (const g of NEEDED_GOALS) out[g] = Math.max(0, MIN_PLAYBOOK_VIDEOS - (doneByGoal[g] ?? 0))
  return out
}

/** Take `limit` candidates: those whose hinted goal is still short come first
 *  (biggest shortfall first), then the rest, each group in the database's rank
 *  order. Pure: same input, same output. */
export function pickByNeed<T extends { title: string | null }>(cands: readonly T[], doneByGoal: Readonly<Record<string, number>>, limit: number): T[] {
  const need = shortfall(doneByGoal)
  const scored = cands.map((c, i) => {
    const g = goalHint(c.title)
    return { c, i, score: g ? need[g] : 0 }
  })
  scored.sort((a, b) => b.score - a.score || a.i - b.i)
  return scored.slice(0, Math.max(0, limit)).map((s) => s.c)
}
