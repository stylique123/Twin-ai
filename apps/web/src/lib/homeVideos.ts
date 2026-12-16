// Home's video list: the four words the owner wants on every row (16 Dec 2026).
// One fact each, from the generation's own record, the same facts History and
// Result read, so Home can never say a video is Recorded when "Your videos"
// says it is not.
import type { Generation } from './types'
import { generationLifecycle } from './api'
import type { FinishedOutput } from './types'

export type VideoWord = 'Not recorded' | 'Recorded' | 'Edited' | 'Posted'

export function videoWord(g: Generation, finished: Map<string, FinishedOutput>, publishedIds: ReadonlySet<string | null>, finishedComplete: boolean): VideoWord {
  const s = generationLifecycle(g.id, finished, publishedIds, finishedComplete)
  if (s === 'published') return 'Posted'
  if (s === 'ready') return 'Edited'
  return g.take_path || g.edit_path ? 'Recorded' : 'Not recorded'
}

/** The four counts across the top of Home. Filmed counts every video that has a take, edited or posted ones included. */
export function pipelineCounts(words: VideoWord[]) {
  return {
    written: words.length,
    filmed: words.filter((w) => w !== 'Not recorded').length,
    edited: words.filter((w) => w === 'Edited' || w === 'Posted').length,
    posted: words.filter((w) => w === 'Posted').length,
  }
}

/** "Renews 12 Jan" from a subscription period end, or null when there is none or it is past. */
export function renewLabel(periodEnd: string | null | undefined, now = new Date()): string | null {
  if (!periodEnd) return null
  const d = new Date(periodEnd)
  if (Number.isNaN(d.getTime()) || d.getTime() < now.getTime()) return null
  return `Renews ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
}
