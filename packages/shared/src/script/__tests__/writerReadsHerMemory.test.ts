// Second brain (owner 12 Dec, spec/second-brain-plan.md §8): the writer reads her through readHerMemory,
// and her audience's phrases stay in hook and bridge lines, at most MAX_AUDIENCE_PHRASES per script.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { cutGapFillerViolations } from '../finalWriter'
import { MAX_AUDIENCE_PHRASES } from '../herMemory'
const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')

const PHRASE = 'why does my sourdough go flat overnight'
const traced = (beats: number, mine: number[]) => Array.from({ length: beats }, (_, i) => ({ beat: i, sentence: 's', from: mine.includes(i) ? [{}] : [] }))

describe('the writer reads one memory', () => {
  it('the top-40 is ranked by her memory, from a wider read of the same private-safe view', () => {
    expect(EDGE).toContain('const rankedRows = rankByHerMemory(rankedRead.rows, 40)')
    expect(EDGE).toMatch(/from\('creator_knowledge_writable'\)[\s\S]{0,120}\.limit\(300\)\)\n  const rankedRows = rankByHerMemory/)
  })
  it('the old outside blocks are gone from the writer: one audience block, capped', () => {
    for (const gone of ['renderNicheBrainInline(', 'renderTrendsInline(', 'renderMomentsInline(', 'Her audience says (outside research, never her experience)']) expect(EDGE).not.toContain(gone)
    expect(EDGE).toContain('gapPhrases = phrases')
    expect(EDGE).toContain('cutGapFillerViolations(b3.script, traced, gapPhrases)')
  })
})

describe('cutGapFillerViolations on the delivered script', () => {
  it('keeps a phrase in the hook and in a fact-free bridge', () => {
    const beats = [{ line: `Ever asked ${PHRASE}?` }, { line: 'I baked for 10 years.' }, { line: `So here is ${PHRASE} answered.` }]
    const r = cutGapFillerViolations(beats, traced(3, [1]), [PHRASE])
    expect(r.cut).toEqual([])
    expect(r.beats).toHaveLength(3)
  })
  it('cuts the sentence where a phrase sits in her content line, and drops an emptied beat', () => {
    const beats = [{ line: 'I baked for 10 years.' }, { line: `My oven taught me ${PHRASE}.` }, { line: 'Follow for more.' }]
    const r = cutGapFillerViolations(beats, traced(3, [0, 1]), [PHRASE])
    expect(r.cut.map((c) => c.beat)).toEqual([1])
    expect(r.beats.map((b) => b.line)).toEqual(['I baked for 10 years.', 'Follow for more.'])
  })
  it(`never more than ${MAX_AUDIENCE_PHRASES} uses, even in bridges`, () => {
    const beats = [{ line: `${PHRASE}?` }, { line: `Still ${PHRASE}.` }, { line: `Yes, ${PHRASE}.` }]
    const r = cutGapFillerViolations(beats, traced(3, []), [PHRASE])
    expect(r.cut).toHaveLength(3 - MAX_AUDIENCE_PHRASES)
  })
  it('no phrases: nothing changes', () => {
    const beats = [{ line: 'a.' }]
    expect(cutGapFillerViolations(beats, traced(1, []), []).beats).toEqual(beats)
  })
})
