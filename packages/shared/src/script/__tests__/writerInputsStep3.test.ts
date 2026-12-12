// Writer-inputs step 3 (12 Dec): her strongest story passages, and the stories her answers point at.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { storyStrength } from '../finalWriter'
const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')

describe('story passages: the two strongest of her last 12, not the two newest', () => {
  it('the edge reads 12 and keeps the top 2 by storyStrength (ties keep the newer)', () => {
    expect(EDGE).toContain(".order('created_at', { ascending: false }).limit(12)")
    expect(EDGE).toContain('.map((r, k) => ({ r, k, s: storyStrength(r.text).score })).sort((a, b) => b.s - a.s || a.k - b.k).slice(0, 2).map((x) => x.r)')
  })
  it('a story with a feeling, a turn and a result outranks a flat one', () => {
    const strong = storyStrength('I was terrified the night before launch, then we sold out in 2 hours.').score
    const flat = storyStrength('I like coffee. It is nice.').score
    expect(strong).toBeGreaterThan(flat)
  })
})

describe('the story a piece answer belongs to is read', () => {
  it('ids from asked:mn:fo:piece:<id>: refs outside the first reads are read from the writable view (cap 20)', () => {
    expect(EDGE).toContain('/^asked:mn:fo:piece:([0-9a-f-]{36}):/i.exec(')
    expect(EDGE).toContain(".slice(0, 20)\n  if (pieceStoryIds.length) {")
    expect(EDGE).toContain("admin.from('creator_knowledge_writable').select(cols)\n      .eq('owner_id', ownerId).in('id', pieceStoryIds)")
  })
})
