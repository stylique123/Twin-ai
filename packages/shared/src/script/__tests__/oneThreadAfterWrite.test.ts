// ONE THREAD, CHECKED ON THE WRITTEN SCRIPT (finish plan 19 Dec, lane D).
// One flash-lite call names lines that drift off the request; code cuts them under guards.
import { describe, expect, it } from 'vitest'
import { cutOffThread, oneThreadLines, oneThreadUser, parseOneThread, ONE_THREAD_SYSTEM, type BeatPlan } from '../finalWriter'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const plan = {
  beats: [
    { n: 1, role: 'lead', source: 'k1', story: 'k1', text: 'lead', must: true },
    { n: 2, role: 'answer', source: 'a1', story: 'k1', text: 'answer', must: true },
    { n: 3, role: 'fact', source: 'f1', story: null, text: 'fact', must: false },
  ],
  words: 0, budget: { words: 110, min: 60, max: 145 }, lead: 'k1', support: null,
} as unknown as BeatPlan

const script = [
  { section: 'Hook', line: 'My first scarf in bright dyed yarn pilled within a month of wearing it.', source_ids: ['k1'] },
  { section: 'Story', line: 'I had picked the brightest acrylic blend in the shop because it looked cheerful.', source_ids: ['a1'] },
  { section: 'Point', line: 'A first winter scarf wants plain wool, because wool forgives uneven tension.', source_ids: ['f1'] },
  { section: 'Point', line: 'A thicker yarn shows the pattern sooner, so you keep going on the hard evenings.', source_ids: ['f1'] },
  { section: 'Point', line: 'I wash every scarf by hand after it comes off the loom and the weave closes up.', source_ids: ['f2'] },
  { section: 'Story', line: 'Now I only use undyed wool, and none of my scarves has pilled since that winter.', source_ids: ['k1'] },
  { section: 'CTA', line: 'Follow for the next part of the scarf.', source_ids: ['cta'] },
]

describe('one thread after writing', () => {
  it('reads the model reply: in-range line numbers only; unreadable is null (cut nothing)', () => {
    expect(parseOneThread('{"off":[5, 5, 9, 0, "2"]}', 7)).toEqual([2, 5])
    expect(parseOneThread('nope', 7)).toBeNull()
    expect(parseOneThread('{"off":"5"}', 7)).toBeNull()
    expect(parseOneThread('{"off":[]}', 7)).toEqual([])
  })
  it('numbers the spoken lines the way the cut counts them', () => {
    const lines = oneThreadLines([{ line: ' a ' }, { line: '' }, { line: 'b' }])
    expect(lines).toEqual(['a', 'b'])
    expect(oneThreadUser('yarn for a first scarf', 'educate', lines)).toContain('1. a\n2. b')
    expect(ONE_THREAD_SYSTEM).toMatch(/When unsure, leave the line on/)
  })
  it('cuts a named drift line', () => {
    const r = cutOffThread(script, [5], plan)
    expect(r.cut).toBe(1)
    expect(r.beats.map((b) => b.line).join(' ')).not.toContain('wash every scarf')
  })
  it('never cuts the first line, the CTA or her lead story and its answers', () => {
    expect(cutOffThread(script, [1, 2, 6, 7], plan).cut).toBe(0)
  })
  it('cuts nothing when the model names more than a third of the lines', () => {
    expect(cutOffThread(script, [3, 4, 5], plan).cut).toBe(0)
  })
  it('cuts nothing with no answer, or when the cut leaves the script under the bar', () => {
    expect(cutOffThread(script, null, plan).cut).toBe(0)
    const short = [script[0]!, script[4]!, script[5]!]
    expect(cutOffThread(short, [2], plan).cut).toBe(0)
  })
  it('the edge runs it after the last clean-up, before the hooks, fail-open with a time cap', () => {
    const EDGE = readFileSync(resolve(__dirname, '../../../../../supabase/functions/generate-blueprint/index.ts'), 'utf8')
    const at = EDGE.indexOf('const ot = cutOffThread(bpo.script')
    expect(at).toBeGreaterThan(EDGE.indexOf('const rc = finalRepeatCleanup(bpo.script'))
    expect(at).toBeLessThan(EDGE.indexOf('bpo.hook_options = buildHooks(fwPlan'))
    expect(EDGE.slice(at - 1500, at)).toContain('AbortSignal.timeout(6000)')
  })
})
