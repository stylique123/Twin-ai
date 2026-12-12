// Second brain (owner 12 Dec, spec/second-brain-plan.md §8): the writer reads her through readHerMemory,
// and her audience's phrases stay in hook and bridge lines, at most MAX_AUDIENCE_PHRASES per script.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { audienceWordsFrom, MAX_AUDIENCE_PHRASES, type BeatPlan } from '../finalWriter'
import { cutGapFillerViolations } from '../herMemory'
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
    expect(EDGE).toContain("gapPhrases = (fwPlan.audience ?? []).filter((t) => outsideTexts.has(t.toLowerCase()))")
    // Her own track record stays; niche notes (and their embedding call) and the notes ledger are gone.
    expect(EDGE).toContain('brainBlock = renderTrackRecordInline(scrubPrivate(record))')
    for (const gone of ["rpc('brain_brief_scoped'", "from('brain_note_uses')", 'audiencePhrasesFrom(']) expect(EDGE).not.toContain(gone)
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

describe('one audience selector: audienceWordsFrom keeps her audience line + at most MAX_AUDIENCE_PHRASES outside phrases', () => {
  const it0 = (text: string, origin = 'audience') => ({ ref: 'B', id: text, origin, text, layer: 'background' }) as never
  const plan = { beats: [{ text: 'mugs that crack in the dishwasher', optional: false }], words: 0, budget: { words: 0, min: 0, max: 0 }, lead: null, support: null } as unknown as BeatPlan
  it('caps outside phrases, drops first person and long ones', () => {
    const out = audienceWordsFrom([
      it0('Her audience: people who buy handmade mugs', 'background'),
      it0('Why do handmade mugs crack in the dishwasher'), it0('Do mugs crack in the dishwasher at all'), it0('My mug cracked in the dishwasher'),
      it0('Mugs crack in dishwashers and in microwaves and in sinks and in cupboards and everywhere else really'), it0('Is a dishwasher safe for mugs'),
    ], plan, 'dishwasher mugs')
    expect(out[0]).toBe('people who buy handmade mugs')
    expect(out.length).toBe(1 + MAX_AUDIENCE_PHRASES)
    expect(out.some((t) => /^My /.test(t))).toBe(false)
  })
})
