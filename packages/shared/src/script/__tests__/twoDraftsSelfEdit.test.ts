import { describe, it, expect } from 'vitest'
import { blindOrder, pickPrompt, readPick, pickDraft, eligibleDrafts } from '../twoDrafts.js'
import { readEdit, guardEdit, unchanged, recheckHeld } from '../selfEdit.js'

describe('two drafts, keep the better one', () => {
  it('shuffles the shown order by seed and reads the pick back to the real draft', () => {
    const o = blindOrder(2, 'run-1')
    expect([...o].sort()).toEqual([0, 1])
    expect(readPick('{"best":"A"}', o)).toBe(o[0])
    expect(readPick({ best: 'Script B' }, o)).toBe(o[1])
    expect(readPick('{"best":"draft 2"}', o)).toBeNull()
  })
  it('never shows which draft is first', () => {
    const p = pickPrompt([{ lines: ['one'] }, { lines: ['two'] }], [1, 0], { goal: 'sell' })
    expect(p.indexOf('SCRIPT A:\n1. two')).toBeGreaterThan(-1)
    expect(p).not.toMatch(/draft (one|1)/i)
  })
  it('a draft that failed its checks never wins; a judge failure keeps draft one', async () => {
    expect(eligibleDrafts([{ lines: ['a b c'], ok: false }, { lines: ['a b c'] }])).toEqual([1])
    const one = await pickDraft([{ lines: ['x y'], ok: false }, { lines: ['x y z'] }], async () => { throw new Error('no call') }, { seed: 's' })
    expect(one).toEqual({ picked: 1, judged: false, reason: 'only_one_ok' })
    const fail = await pickDraft([{ lines: ['x y'] }, { lines: ['x y z'] }], async () => { throw new Error('down') }, { seed: 's' })
    expect(fail).toEqual({ picked: 0, judged: false, reason: 'judge_failed' })
    const ok = await pickDraft([{ lines: ['x y'] }, { lines: ['x y z'] }], async () => '{"best":"B"}', { seed: 's' })
    expect(ok.judged).toBe(true)
    expect(ok.picked).toBe(blindOrder(2, 's')[1])
  })
})

const beats = [
  { section: 'Hook', line: 'For a whole year I tested every new version on my own arm for three days.', source_ids: ['s1'] },
  { section: 'Story', line: 'Each new version went on my inner arm for three days, with a paper chart.', source_ids: ['s1'] },
  { section: 'Story', line: 'It is the first moisturizer that has not made my cheeks sting.', source_ids: ['s2'] },
  { section: 'CTA', line: 'Calm Cream is at the link in my bio.', source_ids: ['cta'] },
]
describe('one self-edit pass, no new facts', () => {
  it('reads the writer shape and the asked shape alike', () => {
    expect(readEdit('{"lines":[{"text":"a","from":[1]}]}')).toEqual([{ text: 'a', from: [1] }])
    expect(readEdit({ script: [{ line: 'a', source_ids: [2] }] })).toEqual([{ text: 'a', from: [2] }])
    expect(readEdit('nope')).toBeNull()
  })
  it('accepts a tighter hook built only from words already in the script', () => {
    const v = guardEdit(beats, [
      { text: 'Three days on my own arm, for every new version, for a whole year.', from: [1] },
      { text: 'Each new version went on my inner arm for three days, with a paper chart.', from: [2] },
      { text: 'It is the first moisturizer that has not made my cheeks sting.', from: [3] },
      { text: 'Calm Cream is at the link in my bio.', from: [4] },
    ], { minKeep: 0.9 })
    expect(v.ok).toBe(true)
    if (v.ok) expect(v.beats[0]!.source_ids).toEqual(['s1'])
  })
  it('refuses a new word, a new number, a lost negation, a moved ending, a big cut', () => {
    const keep = beats.slice(1).map((b, i) => ({ text: String(b.line), from: [i + 2] }))
    expect(guardEdit(beats, [{ text: 'For a whole year I tested every new version on my own arm for three days, and dermatologists loved it.', from: [1] }, ...keep]).ok).toBe(false)
    expect(guardEdit(beats, [{ text: 'For a whole year I tested every new version on my own arm for four days.', from: [1] }, ...keep]).ok).toBe(false)
    const neg = guardEdit(beats, [beats[0], beats[1], { text: 'It is the first moisturizer that has made my cheeks sting.', from: [3] }, beats[3]].map((b: any, i) => b.text ? b : { text: String(b.line), from: [i + 1] }))
    expect(neg.ok).toBe(false)
    expect(guardEdit(beats, [{ text: 'Calm Cream is at the link in my bio.', from: [4] }, ...beats.slice(0, 3).map((b, i) => ({ text: String(b.line), from: [i + 1] }))]).ok).toBe(false)
    const big = guardEdit(beats, [{ text: String(beats[0]!.line), from: [1] }, { text: String(beats[3]!.line), from: [4] }])
    expect(big.ok).toBe(false)
  })
  it('knows an unchanged edit and a re-check that changed the edit', () => {
    expect(unchanged(beats, beats.map((b, i) => ({ text: String(b.line), from: [i + 1] })))).toBe(true)
    expect(recheckHeld(['A b.', 'C d.'], ['a b', 'c d'])).toBe(true)
    expect(recheckHeld(['A b.', 'C d.'], ['a b'])).toBe(false)
  })
})
