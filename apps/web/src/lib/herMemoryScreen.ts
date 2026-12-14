// What Twin knows (second brain, owner 12 Dec): her own memory, shown and
// editable. Reads creator_knowledge for her voice (her rows only, RLS), and
// uses readHerMemory (#1562) so this screen agrees with the writer on which
// stories are "not used yet" and when she is running low.
import { readHerMemory, type HerMemory, type MemoryKnowledgeRow } from '@twinai/shared'
import { supabase } from './supabase'

export type MemoryTab = 'stories' | 'beliefs' | 'methods' | 'offers'
export const TAB_KINDS: Record<MemoryTab, readonly string[]> = {
  stories: ['experience', 'example'],
  beliefs: ['opinion', 'claim'],
  methods: ['framework'],
  offers: ['product'],
}
export const TAB_LABEL: Record<MemoryTab, string> = { stories: 'Stories', beliefs: 'Beliefs', methods: 'How you do it', offers: 'Offers' }

export interface MemoryItem {
  id: string
  kind: string
  text: string
  source: string | null
  sourceUrl: string | null
  createdAt: string | null
  used: number
  hidden: boolean
  confirmed: boolean
}
export interface MemoryView { items: MemoryItem[]; memory: HerMemory }

type Row = MemoryKnowledgeRow & { source_url?: string | null }

export async function loadMemoryView(voiceId: string): Promise<MemoryView> {
  const { data, error } = await supabase.from('creator_knowledge')
    .select('id, kind, text, source, source_url, confidence, times_seen, used_count, last_used_at, creator_confirmed_at, creator_excluded_at, superseded_at, sensitive, product_entity_id, created_at')
    .eq('voice_id', voiceId).is('superseded_at', null)
    .in('kind', Object.values(TAB_KINDS).flat())
    .limit(800)
  if (error) throw error
  const rows = (data ?? []) as Row[]
  const memory = readHerMemory({ knowledge: rows })
  const rank = new Map(memory.stories.map((s, i) => [s.id, i]))
  const items = rows
    .filter((r) => !r.sensitive && typeof r.text === 'string' && r.text.trim())
    .map((r) => ({
      id: r.id, kind: r.kind, text: r.text.trim(), source: r.source ?? null, sourceUrl: r.source_url ?? null,
      createdAt: r.created_at ?? null, used: r.used_count ?? 0, hidden: !!r.creator_excluded_at, confirmed: !!r.creator_confirmed_at,
    }))
    .sort((a, b) => Number(a.hidden) - Number(b.hidden) || (rank.get(a.id) ?? 9e9) - (rank.get(b.id) ?? 9e9) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  return { items, memory }
}

export function itemsFor(view: MemoryView, tab: MemoryTab): MemoryItem[] {
  return view.items.filter((i) => TAB_KINDS[tab].includes(i.kind))
}

/** "From your video, 3 Dec" / "You told Twin, 9 Dec" / "From your posts". */
export function sourceLabel(i: Pick<MemoryItem, 'source' | 'sourceUrl' | 'createdAt'>): string {
  const d = i.createdAt ? new Date(i.createdAt) : null
  const day = d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''
  const where = i.source === 'asked' || i.source === 'user' ? 'You told Twin'
    : i.source === 'transcript' || i.sourceUrl ? 'From your video'
    : i.source === 'comment' || i.source === 'reply' ? 'From your comments'
    : 'From your posts'
  return day ? `${where}, ${day}` : where
}

export function usedLabel(i: Pick<MemoryItem, 'used' | 'hidden'>): string {
  if (i.hidden) return 'Not used in scripts'
  return i.used > 0 ? `Used in ${i.used} script${i.used === 1 ? '' : 's'}` : 'Not used yet'
}

export const MEMORY_TEXT_MAX = 4000

/** Her own correction. Her original words are KEPT: the edit is a new row in
 *  her words (confirmed by her, source asked, source_ref edit:<old id>), and the
 *  old row is stamped superseded, the same way "This isn't me" retires a row.
 *  Never truncates: text over MEMORY_TEXT_MAX is refused, not cut. Returns the new id. */
export async function saveMemoryText(id: string, text: string): Promise<string> {
  const t = text.trim()
  if (!t) throw new Error('empty')
  if (t.length > MEMORY_TEXT_MAX) throw new Error('too_long')
  const { data: old, error: readErr } = await supabase.from('creator_knowledge')
    .select('owner_id, voice_id, kind, basis, confidence, times_seen, used_count, last_used_at, product_entity_id, topic_key')
    .eq('id', id).single()
  if (readErr || !old) throw readErr ?? new Error('not_found')
  const now = new Date().toISOString()
  const { data: added, error: insErr } = await supabase.from('creator_knowledge').insert({
    ...(old as Record<string, unknown>),
    text: t, source: 'asked', source_ref: `edit:${id}`, creator_confirmed_at: now, last_observed_at: now,
  }).select('id').single()
  if (insErr || !added) throw insErr ?? new Error('not_saved')
  const { error: supErr } = await supabase.from('creator_knowledge').update({ superseded_at: now }).eq('id', id)
  if (supErr) throw supErr
  return (added as { id: string }).id
}

/** "Don't use in scripts" (and back). Same stamp the plan card uses (0253). */
export async function setMemoryHidden(id: string, hidden: boolean): Promise<void> {
  const { error } = await supabase.from('creator_knowledge')
    .update({ creator_excluded_at: hidden ? new Date().toISOString() : null }).eq('id', id)
  if (error) throw error
}

/** "This isn't me": retired for good, never read again (superseded + excluded). */
export async function markNotMe(id: string): Promise<void> {
  const now = new Date().toISOString()
  const { error } = await supabase.from('creator_knowledge')
    .update({ superseded_at: now, creator_excluded_at: now }).eq('id', id)
  if (error) throw error
}

/** A story she types or answers. Same shape as typed material (source asked, stated).
 *  ref: `asked:${sourceRef}` for an answered story question (Ask: the writer reads
 *  `asked:mn:fo:story:` as a story she told), `typed:memory:<time>` for "Add a story". */
export async function addStory(voiceId: string, text: string, ref: string): Promise<void> {
  const t = text.trim()
  if (!t) throw new Error('empty')
  if (t.length > MEMORY_TEXT_MAX) throw new Error('too_long')
  const { data: auth } = await supabase.auth.getUser()
  const ownerId = auth?.user?.id
  if (!ownerId) throw new Error('not_signed_in')
  const { error } = await supabase.from('creator_knowledge').insert({
    owner_id: ownerId, voice_id: voiceId, kind: 'experience', text: t, basis: 'stated', source: 'asked',
    confidence: 0.8, times_seen: 1, source_ref: ref, last_observed_at: new Date().toISOString(),
    creator_confirmed_at: new Date().toISOString(),
  })
  if (error) throw error
}
