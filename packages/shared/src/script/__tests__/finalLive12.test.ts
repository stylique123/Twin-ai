// THE FIXES FROM THE 12 LIVE SCRIPTS (owner, 4 Dec). One test per defect the
// 12 showed, each on the shared functions the edge runs:
//   1. an answer never opens the script or comes before the story it is about;
//   2. no line starts with "And …" with no subject;
//   3. two questions that ask for the same thing are one;
//   4. every number and ordinal in a script is in its source line;
//   5. a creator with no material is asked up to 3 questions before a short script;
//   6. a how-to line does not enter a comparison;
//   7. a creator with one story does not open two scripts on the same line.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { simRequest, newState, skipAnswerer, type SimCreator, type SimRequest, type SimResult } from './finalSim'
import { finishScript, askOf, howToLine, numbersNotInSource, classifyRequest, saysBeat, FINAL_MAX_QUESTIONS, type BeatPlan, type PlanBeat } from '../finalWriter'
import { polishFactsOnly } from '../factsOnly'

type Fx = { creators: SimCreator[]; requests: SimRequest[]; sets?: Record<string, string[]> }
const load = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../scripts/ops/fixtures/${name}`, import.meta.url), 'utf8')) as Fx
const PANEL = load('fictional-panel.json')
const SETS = load('final-writer-sets.json')
const ALL: Fx = { creators: [...PANEL.creators, ...SETS.creators], requests: [...PANEL.requests, ...SETS.requests] }
const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const WORKER = readFileSync(new URL('../../../../../worker/src/jobs/inventionRecheck.ts', import.meta.url), 'utf8')
const HARNESS = readFileSync(new URL('../../../../../scripts/ops/panelRun.mjs', import.meta.url), 'utf8')
const SENT = /(?<=[.!?])\s+/
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
const AND_NO_SUBJECT = /^and\b,?\s+(?!(?:then\s+|so\s+|now\s+)?(?:i|we|you|she|he|they|it|this|that|these|those|there|my|our|your|her|his|their|the|a|an|every|each|some|most|one|no|nobody|everyone|nothing)\b)/i

interface Run { n: number; c: SimCreator; r: SimRequest; res: SimResult }
/** Every request of every fixture creator, each creator keeping her own history. */
function runAll(o: { skip?: boolean } = {}): Run[] {
  const out: Run[] = []
  const states = new Map<string, ReturnType<typeof newState>>()
  ALL.requests.forEach((r, i) => {
    const c = ALL.creators.find((x) => x.key === r.creator)
    if (!c) return
    if (!states.has(c.key)) states.set(c.key, newState())
    out.push({ n: i + 1, c, r, res: simRequest(c, r, states.get(c.key)!, o.skip ? { answer: skipAnswerer } : {}) })
  })
  return out
}
const RUNS = runAll()
const SKIPPED = runAll({ skip: true })
const byN = (n: number) => RUNS.find((x) => x.n === n)!
const beat = (n: number, role: PlanBeat['role'], source: string, text: string, story: string | null = null): PlanBeat => ({ n, role, source, ref: source, origin: role === 'opinion' ? 'her_opinion' : role === 'answer' ? 'her_answer' : 'her_story', text, story, must: role === 'lead' || role === 'answer' })
const planOf = (beats: PlanBeat[]): BeatPlan => ({ beats, words: beats.reduce((n, b) => n + b.text.split(/\s+/).length, 0), budget: { words: 140, min: 119, max: 154 }, lead: beats.find((b) => b.role === 'lead')?.source ?? null, support: null, product: null, unanswered: null } as BeatPlan)
const line = (text: string, source: string) => ({ section: 'Story', line: text, source_ids: [source], layer_tag: 'fact' })

describe('1. an answer never opens the script or comes before its story', () => {
  const STORY = 'I taught my first adult student at fifty-two, and she played a full song at her daughter\'s wedding eight months later.'
  const MORE = 'She had wanted to play since she was a child, she practised ten minutes every night, and the whole room stood up at the wedding.'
  const tutor: SimCreator = { key: 'one-story', stories: [{ kind: 'experience', text: STORY }, { kind: 'opinion', text: 'I think the best first piano is a second-hand keyboard with weighted keys.' }], products: [] }
  it('her answer to "tell more" is never picked as the story that leads, in this request or a later one', () => {
    const state = newState()
    const answer = (q: { key: string }) => (/:more$/.test(q.key) ? MORE : /:when$/.test(q.key) ? 'That was my first year teaching adults.' : null)
    const a = simRequest(tutor, { creator: tutor.key, note: 'my first adult student' }, state, { answer })
    const b = simRequest(tutor, { creator: tutor.key, note: 'teaching my first adult student' }, state, { answer })
    for (const res of [a, b]) {
      expect(res.result).toBe('script')
      const story = res.lines.findIndex((l) => l.includes('I taught my first adult student'))
      const more = res.lines.findIndex((l) => l.includes('She had wanted to play'))
      expect(story).toBeGreaterThanOrEqual(0)
      if (more >= 0) expect(more).toBeGreaterThan(story)
      expect(res.lines[0]).not.toContain('She had wanted to play')
      expect(res.plan!.lead).not.toMatch(/^saved|asked/)
    }
    expect(state.saved.some((s) => s.text === MORE)).toBe(true)
  })
  it('across every fixture request: a planned answer beat sits after the first line of the story it belongs to', () => {
    for (const { n, res } of [...RUNS, ...SKIPPED]) {
      for (const b of res.plan?.beats ?? []) {
        if (b.role !== 'answer' || !b.story) continue
        const first = res.plan!.beats.find((x) => x.story === b.story && (x.role === 'lead' || x.role === 'support'))
        if (!first) continue
        const at = res.lines.findIndex((l) => norm(l).includes(norm(b.text)))
        const storyAt = res.lines.findIndex((l) => norm(l).includes(norm(first.text)))
        if (at >= 0 && storyAt >= 0) expect(at, `request ${n}: ${b.text}`).toBeGreaterThanOrEqual(storyAt)
      }
    }
  })
  it('the sentences of one answer keep her own order, whatever order the writing call gave them (request 63)', () => {
    const text = 'The first scarf took a whole winter. I unpicked it twice. Slowly, it came right.'
    const plan = planOf([beat(1, 'answer', 'a1', text)])
    const out = finishScript([line('Slowly, it came right.', 'a1'), line('The first scarf took a whole winter.', 'a1'), line('I unpicked it twice.', 'a1')], plan).beats.map((b) => b.line)
    expect(out.join(' ')).toBe(text)
  })
})

describe('2. no line starts with "And …" with no subject', () => {
  const HER = 'I mixed the first batch of Root Mix in a wheelbarrow on my balcony and tested it on twelve of my own plants for a whole summer.'
  it('her sentence cut in two is said as she said it (request 96)', () => {
    const plan = planOf([beat(1, 'lead', 's1', HER, 's1')])
    const out = finishScript([line('I mixed the first batch of Root Mix in a wheelbarrow on my balcony. And tested it on twelve of my own plants for a whole summer.', 's1')], plan)
    expect(out.beats.map((b) => b.line)).toEqual([HER])
    expect(out.record.and_joined).toBe(1)
  })
  it('the same cut across two lines is joined too, and a line with a subject of its own is rejoined when it is her sentence', () => {
    const her2 = 'A neighbor gave me a dying snake plant in a coffee tin, and it grew four new leaves after I did nothing but stop watering it.'
    const plan = planOf([beat(1, 'lead', 's1', her2, 's1')])
    const out = finishScript([line('A neighbor gave me a dying snake plant in a coffee tin.', 's1'), line('And it grew four new leaves after I did nothing but stop watering it.', 's1')], plan).beats.map((b) => b.line)
    expect(out).toEqual([her2])
  })
  it('across every fixture request, no spoken sentence starts with "And" and no subject', () => {
    for (const { n, res } of [...RUNS, ...SKIPPED]) for (const l of res.lines) for (const s of l.split(SENT)) expect(AND_NO_SUBJECT.test(s), `request ${n}: ${s}`).toBe(false)
  })
})

describe('3. two questions that ask for the same thing are one', () => {
  it('the request\'s own how-to question and the steps question ask for the same thing', () => {
    const note = 'how to choose yarn for a first winter scarf'
    expect(askOf({ key: 'mn:fo:request:x', kind: 'steps' }, note)).toBe('steps')
    expect(askOf({ key: 'mn:fo:steps:x', kind: 'steps' }, note)).toBe('steps')
    expect(askOf({ key: 'mn:fo:request:x', kind: 'opinion' }, 'the belief that plants need daily water')).toBe('opinion')
    expect(askOf({ key: 'mn:fo:piece:s1:when', kind: 'story' }, note)).toBe('')
  })
  it('request 63 (no material, a how-to): three questions, each asking for a different thing', () => {
    const res = byN(63).res
    expect(res.asked).toHaveLength(3)
    expect(res.asked.filter((q) => askOf(q, byN(63).r.note) === 'steps')).toHaveLength(1)
  })
  it('across every fixture request, no request asks twice for the same thing', () => {
    for (const { n, r, res } of RUNS) {
      const asks = res.asked.map((q) => askOf(q, r.note)).filter(Boolean)
      expect(new Set(asks).size, `request ${n}: ${res.asked.map((q) => q.key).join(', ')}`).toBe(asks.length)
      expect(new Set(res.asked.map((q) => q.key)).size).toBe(res.asked.length)
    }
  })
})

describe('4. every number and ordinal in a script is in its source line', () => {
  it('her "second mistake" stays "second" when it is the only mistake said (request 112)', () => {
    const her = 'The second mistake is sending invoices with no due date.'
    expect(polishFactsOnly([{ line: her }], { keepOrdinals: true }).beats[0]!.line).toBe(her)
    // The old writer's renumbering is unchanged.
    expect(polishFactsOnly([{ line: her }]).beats[0]!.line).toBe('The first mistake is sending invoices with no due date.')
    expect(numbersNotInSource('The first mistake is sending invoices with no due date.', [her])).toEqual(['first'])
    expect(numbersNotInSource(her, [her])).toEqual([])
    expect(numbersNotInSource('It took me ten evenings.', ['It took me nine evenings.'])).toHaveLength(1)
  })
  it('the final path never renumbers: edge and worker pass keepOrdinals', () => {
    expect(EDGE.match(/polishFactsOnly\(ck2?\.beats as Array<Record<string, unknown> & \{ line\?: unknown \}>, \{ keepOrdinals: true \}\)/g)).toHaveLength(2)
    expect(EDGE).toContain('polishFactsOnly(fc.beats as Array<Record<string, unknown> & { line?: unknown }>, { keepOrdinals: finalNow() })')
    expect(WORKER.match(/, \{ keepOrdinals: true \}\)\.beats, plan, finOpts\)/g)).toHaveLength(2)
  })
  it('across every fixture request: every number and ordinal of every spoken sentence is in the planned line it says', () => {
    let checked = 0
    for (const { n, res } of [...RUNS, ...SKIPPED]) {
      if (res.result !== 'script') continue
      for (const l of res.lines) for (const s of l.split(SENT).map((x) => x.trim()).filter(Boolean)) {
        const src = (res.plan?.beats ?? []).map((b) => ({ b, o: saysBeat(b.text, s) + saysBeat(s, b.text) })).sort((x, y) => y.o - x.o)[0]
        expect(src, `request ${n}: no planned line for "${s}"`).toBeTruthy()
        const item = res.items.find((it) => it.id === src!.b.source)
        expect(numbersNotInSource(s, [src!.b.text, item?.text ?? '']), `request ${n}: "${s}" against "${src!.b.text}"`).toEqual([])
        checked++
      }
    }
    expect(checked).toBeGreaterThan(500)
  })
})

describe('5. a creator with no material is asked before a short script', () => {
  it('request 30 (Quiet Loom, how a scarf gets made): 3 questions, then a script with a note', () => {
    const { res } = byN(30)
    expect(res.asked).toHaveLength(FINAL_MAX_QUESTIONS)
    expect(res.result).toBe('script')
  })
  it('only the skip path asks nothing, and the harness can keep a request off it', () => {
    expect(SKIPPED.find((x) => x.n === 30)!.res.asked.every((q) => !q.answered)).toBe(true)
    expect(HARNESS).toContain("export const panelSkipPath = (n, filter = {}) => n % 5 === 4 && filter.noSkip !== 'all' && !(Array.isArray(filter.noSkip) && filter.noSkip.includes(n + 1))")
    expect(HARNESS).toContain('const skipPath = panelSkipPath(sc.request_n ?? sc.n, filter)')
  })
})

describe('6. a how-to line does not enter a comparison', () => {
  it('reads her steps for something as a how-to line', () => {
    expect(howToLine('To repot a root-bound plant: first water it the day before, then loosen the roots with your fingers, then set it in a pot one size up, and finally water it once and leave it alone for a week.')).toBe(true)
    expect(howToLine('When a client pays late: send a polite reminder on day one, a firm one on day seven, and add the late fee on day fourteen.')).toBe(true)
    expect(howToLine('The first lesson plan: find middle C, play five notes with one hand, then clap the rhythm before you play it.')).toBe(true)
    expect(howToLine('I think Root Mix drains faster than regular potting soil, and regular soil holds water longer.')).toBe(false)
    expect(howToLine('The second mistake is choosing a pot with no drainage hole.')).toBe(false)
    expect(howToLine('Root Mix is $14 for a 5 litre bag.')).toBe(false)
  })
  it('request 96 (Root Mix or regular potting soil): the repotting steps are not in it, and her comparison is', () => {
    const { res } = byN(96)
    expect(res.lines.some((l) => /To repot a root-bound plant/.test(l))).toBe(false)
    expect(res.lines.some((l) => /Root Mix drains faster than regular potting soil/.test(l))).toBe(true)
  })
  it('across every fixture request: a comparison, a list, a belief or an update carries no how-to line that is not its answer', () => {
    let seen = 0
    for (const { n, r, res } of [...RUNS, ...SKIPPED]) {
      const kind = classifyRequest(r.note)
      if (kind !== 'compare' && kind !== 'list' && kind !== 'belief' && kind !== 'news') continue
      if (res.missing.some((m) => /closest lines/.test(m))) continue
      seen++
      for (const b of res.plan?.beats ?? []) if (b.role === 'fact' && !b.must) expect(howToLine(b.text), `request ${n} (${kind}): ${b.text}`).toBe(false)
    }
    expect(seen).toBeGreaterThan(10)
  })
  it('a how-to request still gets her steps (request 112)', () => {
    expect(byN(112).res.lines.some((l) => /^To send an invoice that gets paid:/.test(l))).toBe(true)
  })
})

describe('7. a creator with one story does not open two scripts the same way', () => {
  const thin = new Set(SETS.sets!.thin!)
  const askedStory = (res: SimResult) => res.asked.some((q) => /^mn:fo:(?:story|product):/.test(q.key))
  it('thin creators: a script opens like the one before it only when she was asked for another story and gave none', () => {
    let pairs = 0, same = 0
    const last = new Map<string, string>()
    for (const { n, c, res } of RUNS) {
      if (!thin.has(c.key) || res.result !== 'script' || !res.lines.length) continue
      const prev = last.get(c.key)
      if (prev) {
        pairs++
        if (prev === res.lines[0]) { same++; expect(askedStory(res), `request ${n} opens like the one before it, and no other story was asked for`).toBe(true); expect(res.asked.filter((q) => /^mn:fo:(?:story|product):/.test(q.key)).every((q) => !q.answered)).toBe(true) }
      }
      last.set(c.key, res.lines[0]!)
    }
    expect(pairs).toBeGreaterThan(10)
    // Counted for the report (9 of 14 before this fix).
    expect(same).toBeLessThanOrEqual(5)
  })
  it('a story she tells when asked leads that script, and can lead a later one (request 132, then 134)', () => {
    const a = byN(132).res
    expect(a.asked.some((q) => /^mn:fo:story:/.test(q.key) && q.answered)).toBe(true)
    expect(a.lines[0]).toMatch(/^A student bought a grand piano/)
    expect(a.lines.some((l) => l.includes('I taught my first adult student'))).toBe(true)
  })
  it('the story is told in its own order when her view opens instead (request 131)', () => {
    const { res } = byN(131)
    const story = res.lines.findIndex((l) => l.includes('I taught my first adult student'))
    expect(story).toBeGreaterThan(0)
    expect(res.lines[0]).toMatch(/^I think/)
  })
})
