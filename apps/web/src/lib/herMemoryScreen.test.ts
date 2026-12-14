import { describe, it, expect, vi } from 'vitest'
const calls: Array<{ op: string; arg?: unknown; id?: unknown }> = []
vi.mock('./supabase', () => {
  const chain = (op: string, arg?: unknown) => {
    const c: Record<string, unknown> = {}
    c.eq = (_k: string, id: unknown) => { calls.push({ op, arg, id }); return Object.assign(Promise.resolve({ error: null }), c) }
    c.select = () => c
    c.single = async () => op === 'read' ? { data: { owner_id: 'o', voice_id: 'v', kind: 'experience', used_count: 1 }, error: null } : { data: { id: 'new1' }, error: null }
    return c
  }
  return { supabase: { from: () => ({
    select: () => chain('read'),
    insert: (row: unknown) => { calls.push({ op: 'insert', arg: row }); return chain('insert', row) },
    update: (row: unknown) => chain('update', row),
  }) } }
})
import { sourceLabel, usedLabel, itemsFor, saveMemoryText, MEMORY_TEXT_MAX, type MemoryView, type MemoryItem } from './herMemoryScreen'
import { storyLabel } from './creatorIdeas'

const item = (o: Partial<MemoryItem>): MemoryItem => ({ id: 'x', kind: 'experience', text: 't', source: null, sourceUrl: null, createdAt: null, used: 0, hidden: false, confirmed: false, ...o })

describe('what Twin knows: labels', () => {
  it('names where it came from, never inventing a date', () => {
    expect(sourceLabel(item({ source: 'asked', createdAt: '2026-12-09T10:00:00Z' }))).toBe('You told Twin, 9 Dec')
    expect(sourceLabel(item({ source: 'transcript', createdAt: '2026-12-03T10:00:00Z' }))).toBe('From your video, 3 Dec')
    expect(sourceLabel(item({ source: 'caption' }))).toBe('From your posts')
  })
  it('used / not used / hidden', () => {
    expect(usedLabel(item({}))).toBe('Not used yet')
    expect(usedLabel(item({ used: 1 }))).toBe('Used in 1 script')
    expect(usedLabel(item({ used: 3 }))).toBe('Used in 3 scripts')
    expect(usedLabel(item({ used: 3, hidden: true }))).toBe('Not used in scripts')
  })
  it('splits her rows into tabs by kind', () => {
    const v = { items: [item({ id: 'a', kind: 'experience' }), item({ id: 'b', kind: 'opinion' }), item({ id: 'c', kind: 'product' })], memory: {} } as unknown as MemoryView
    expect(itemsFor(v, 'stories').map((i) => i.id)).toEqual(['a'])
    expect(itemsFor(v, 'beliefs').map((i) => i.id)).toEqual(['b'])
    expect(itemsFor(v, 'offers').map((i) => i.id)).toEqual(['c'])
  })
  it('ideas show the first words of her own story', () => {
    expect(storyLabel('The first market day I sold nothing, and then')).toBe('The first market day I sold nothing,…')
    expect(storyLabel('Short one')).toBe('Short one')
  })
})

describe('editing keeps her original words', () => {
  it('adds a new row and supersedes the old one; never overwrites or cuts text', async () => {
    const id = await saveMemoryText('old1', 'My new wording of the story.')
    expect(id).toBe('new1')
    const ins = calls.find((c) => c.op === 'insert')!.arg as Record<string, unknown>
    expect(ins.text).toBe('My new wording of the story.')
    expect(ins.source_ref).toBe('edit:old1')
    expect(ins.used_count).toBe(1)
    const up = calls.find((c) => c.op === 'update')!
    expect(Object.keys(up.arg as object)).toEqual(['superseded_at'])
    expect(up.id).toBe('old1')
    await expect(saveMemoryText('old1', 'x'.repeat(MEMORY_TEXT_MAX + 1))).rejects.toThrow('too_long')
  })
})
