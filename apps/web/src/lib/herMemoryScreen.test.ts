import { describe, it, expect, vi } from 'vitest'
vi.mock('./supabase', () => ({ supabase: {} }))
import { sourceLabel, usedLabel, itemsFor, type MemoryView, type MemoryItem } from './herMemoryScreen'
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
