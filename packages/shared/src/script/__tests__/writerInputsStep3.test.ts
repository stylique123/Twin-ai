// Writer-inputs step 3 (12 Dec): her strongest story passages, and the stories her answers point at.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { storyStrength } from '../finalWriter'
const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')

describe('story passages: picked by her memory (one story picker), not the two newest', () => {
  it('the edge reads 60 and keeps the 2 best passages readHerMemory ranks next to her stored stories', () => {
    expect(EDGE).toContain(".order('created_at', { ascending: false }).limit(60)")
    expect(EDGE).toContain("pickStories(mem, mem.stories.length).filter((st) => st.origin === 'passage').slice(0, 2)")
    expect(EDGE).not.toContain('storyStrength(r.text)')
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
