// IDEAS FOR HER (owner, 11 Dec 2026: sign-up promises "new video ideas", and the
// worker writes a batch every day into creator_ideas, but no screen read them).
// Create's "My idea" start shows the newest open ones; a tap fills the idea box.
//
// RLS: she reads only her own rows, and may set only used_at / dismissed_at
// (0232). Every call here is best-effort: ideas never block Create.
import { getClient } from '@twinai/shared'
import type { FlowGoal } from './createFlowV1'

export interface CreatorIdea {
  id: string
  title: string
  premise: string
  why: string | null
  goal: string | null
  mode: string | null
  product_id: string | null
}

export const IDEAS_SHOWN = 4

/** Newest open ideas first; within a day, the ones marked ready first. */
export async function loadOpenIdeas(limit = IDEAS_SHOWN): Promise<CreatorIdea[]> {
  try {
    const { data, error } = await getClient()
      .from('creator_ideas')
      .select('id, title, premise, why, goal, mode, product_id')
      .is('used_at', null)
      .is('dismissed_at', null)
      .order('batch_day', { ascending: false })
      .order('ready', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error || !data) return []
    return (data as CreatorIdea[]).filter((i) => (i.title ?? '').trim() !== '')
  } catch {
    return []
  }
}

async function stamp(id: string, col: 'used_at' | 'dismissed_at'): Promise<void> {
  try { await getClient().from('creator_ideas').update({ [col]: new Date().toISOString() }).eq('id', id) } catch { /* best-effort */ }
}
export const markIdeaUsed = (id: string) => stamp(id, 'used_at')
export const dismissIdea = (id: string) => stamp(id, 'dismissed_at')

/** What goes in the idea box: the title, then the premise. */
export function ideaText(i: Pick<CreatorIdea, 'title' | 'premise'>): string {
  const t = i.title.trim().replace(/[.!?]*$/, '')
  const p = (i.premise ?? '').trim()
  return p ? `${t}. ${p}` : t
}

/**
 * The Create goal an idea points at, or null to let her pick. Sell is chosen
 * only when the idea names a product, because Sell needs one.
 */
export function goalForIdea(i: Pick<CreatorIdea, 'goal' | 'mode' | 'product_id'>): FlowGoal | null {
  if (i.goal === 'sales' || i.mode === 'sell') return i.product_id ? 'sell' : null
  if (i.goal === 'leads') return i.product_id ? 'leads' : null
  if (i.goal === 'community') return 'conversation'
  if (i.mode === 'teach' || i.mode === 'educate' || i.goal === 'authority') return 'teach'
  return null
}
