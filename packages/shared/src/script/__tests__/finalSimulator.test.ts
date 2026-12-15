// THE OFFLINE PLAN SIMULATOR (owner, 4 Dec, Phase 3). No model call: every
// request of every fixture set goes through the same shared functions the edge
// calls (gap step → plan → check → finish → refill → hooks), with the creator's
// fictional answers standing in for what she would type.
//
// Sets:
//   rich         fern-table, ledger-lane (about 34 rows each, the production median)
//   thin         salt-oak, tempo-tutor (under 10 rows, one story each)
//   no material  quiet-loom (no story on file)
//   panel        the 93 requests of fictional-panel.json, as they are
//
// These must be 0: leak, wrong product, link first, added colon, fragment or
// broken join, broken hook, repeated fact, topic swap, claim with no source,
// silent stop, a line cut after the plan. And: the right question for each
// gap, no known fact asked again, never a dead end.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { quietLoomWithoutStories } from './panelNoStory'
import { simRequest, newState, defectsOf, askedKnown, skipAnswerer, type SimCreator, type SimRequest, type SimResult } from './finalSim'
import { checkAgainstPlan, finishScript, buildHooks, classifyRequest, FINAL_MAX_QUESTIONS, GENERIC_QUESTION, brokenSentence, sceneOnly, answerSentence } from '../finalWriter'
import { world } from './finalQuality.test'

type Fx = { creators: SimCreator[]; requests: SimRequest[]; sets?: Record<string, string[]> }
const load = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../scripts/ops/fixtures/${name}`, import.meta.url), 'utf8')) as Fx
const PANEL = quietLoomWithoutStories(load('fictional-panel.json'))
const SETS = load('final-writer-sets.json')
const RICH = SETS.sets!.rich!, THIN = SETS.sets!.thin!
const quiet = PANEL.creators.find((c) => c.key === 'quiet-loom')!

interface Run { c: SimCreator; r: SimRequest; res: SimResult; defects: Record<string, string[]> }
/** Every request of the given creators, in order, each creator keeping her own history (answers saved, scripts remembered). */
function run(fx: Fx, keys: readonly string[] | null, o: { skip?: boolean } = {}): Run[] {
  const out: Run[] = []
  for (const c of fx.creators) {
    if (keys && !keys.includes(c.key)) continue
    const state = newState()
    for (const r of fx.requests.filter((x) => x.creator === c.key)) {
      const res = simRequest(c, r, state, o.skip ? { answer: skipAnswerer } : {})
      out.push({ c, r, res, defects: defectsOf(res, c, r) })
    }
  }
  return out
}
const ZERO = ['leak', 'wrong_product', 'link_first', 'added_colon', 'fragment', 'broken_hook', 'repeated_fact', 'topic_swap', 'no_source', 'silent_stop', 'cut_after_plan', 'over_asked', 'generic_question']
const counts = (runs: readonly Run[]) => {
  const words = runs.filter((x) => x.res.result === 'script').map((x) => x.res.words).sort((a, b) => a - b)
  return {
    requests: runs.length, scripts: runs.filter((x) => x.res.result === 'script').length, no_result: runs.filter((x) => x.res.result === 'none' && !x.res.missing.length).length,
    short_with_note: runs.filter((x) => x.res.short).length, questions: runs.reduce((n, x) => n + x.res.asked.length, 0), answered: runs.reduce((n, x) => n + x.res.asked.filter((a) => a.answered).length, 0),
    median_words: words[Math.floor(words.length / 2)] ?? 0, hooks: runs.reduce((n, x) => n + x.res.hook_report.options, 0), strong_hooks: runs.reduce((n, x) => n + x.res.hook_report.strong, 0),
    defects: Object.fromEntries(ZERO.map((k) => [k, runs.reduce((n, x) => n + (x.defects[k]?.length ?? 0), 0)])),
  }
}
const expectZero = (runs: readonly Run[]) => { for (const x of runs) for (const k of ZERO) expect(x.defects[k] ?? [], `${x.c.key} | ${x.r.note} | ${k}`).toEqual([]) }
// Owner, 9 Dec (rule 3: thin = ask, never write short): a request whose true material stays under the bar after its questions ends
// with a note naming what is missing, not a short script. Its planned lines are what would be said; they are read from the plan.
const text = (x: Run) => (x.res.result === 'script' ? x.res.lines : (x.res.plan?.beats ?? []).map((b) => b.text)).join(' ')
/** A request ends in a script, or (thin) in a note that says what is missing: never a silent stop. */
const ended = (x: Run) => x.res.result === 'script' || (x.res.result === 'none' && x.res.missing.join(' ').length > 20)

describe('the rich set (about 34 rows each)', () => {
  const runs = run(SETS, RICH)
  it('is rich: each creator has 30 to 38 rows on file', () => {
    for (const k of RICH) { const n = SETS.creators.find((c) => c.key === k)!.stories.length; expect(n).toBeGreaterThanOrEqual(30); expect(n).toBeLessThanOrEqual(38) }
  })
  it('every request ends in a script; every defect count is 0', () => {
    expect(runs.length).toBe(28)
    for (const x of runs) expect(ended(x), `${x.c.key} | ${x.r.note}`).toBe(true)
    expect(runs.filter((x) => x.res.result === 'script').length).toBeGreaterThanOrEqual(Math.ceil(runs.length * 0.75))
    expectZero(runs)
  })
  it('true stops are 0 and at most a quarter are short', () => {
    const c = counts(runs)
    expect(c.no_result).toBe(0)
    expect(c.short_with_note).toBeLessThanOrEqual(Math.floor(runs.length * 0.25))
    expect(c.median_words).toBeGreaterThanOrEqual(70)
  })
  it('the request is answered from her material: the list, the comparison, the update, the steps, her view, the answer', () => {
    const of = (note: string) => runs.find((x) => x.r.note === note)!
    expect(text(of('mistakes list for new plant owners'))).toMatch(/first mistake[\s\S]*second mistake[\s\S]*third mistake/)
    expect(text(of('mistakes list for new freelancers'))).toMatch(/first mistake[\s\S]*second mistake[\s\S]*third mistake/)
    expect(text(of('Root Mix or regular potting soil, which one fits your plant'))).toMatch(/drains faster than regular potting soil/)
    expect(text(of('spreadsheet or software, which one for your first year'))).toMatch(/spreadsheet is easier to start with than software/)
    expect(text(of('the latest Drip Stake update'))).toMatch(/This month we changed the Drip Stake tip/)
    expect(text(of('the latest Receipt Hour update'))).toMatch(/Last month we moved Receipt Hour/)
    expect(text(of('how to repot a root-bound plant'))).toMatch(/loosen the roots/)
    expect(text(of('how to send an invoice that gets paid'))).toMatch(/due date at the top/)
    expect(text(of('the belief that plants need watering every day'))).toMatch(/kills more houseplants than neglect/)
    expect(text(of('the belief that freelancers need an accountant from day one'))).toMatch(/a simple sheet is enough/)
    expect(text(of('can Root Mix be used for succulents'))).toMatch(/one extra handful of grit/)
    expect(text(of('does the Tidy Books Course work without accounting software'))).toMatch(/plain spreadsheet/)
  })
  it('a request her material already answers is never asked about (no known fact is asked again)', () => {
    for (const x of runs) {
      expect(askedKnown(x.res, x.res.items, x.r, x.c.products.map((p) => p.name)), `${x.c.key} | ${x.r.note}`).toEqual([])
      if (classifyRequest(x.r.note) !== 'topic') expect(x.res.asked.filter((a) => /^mn:fo:request:/.test(a.key)), x.r.note).toEqual([])
    }
  })
  it('one product per script: a Root Mix script never tells a Drip Stake line, and the reverse', () => {
    for (const x of runs.filter((y) => y.r.product === 'root-mix')) expect(text(x), x.r.note).not.toMatch(/Drip Stake|ceramic tip|calathea/)
    for (const x of runs.filter((y) => y.r.product === 'drip-stake')) expect(text(x), x.r.note).not.toMatch(/Root Mix|wheelbarrow|paper bags/)
    for (const x of runs.filter((y) => y.r.product === 'tidy-books')) expect(text(x), x.r.note).not.toMatch(/Receipt Hour/)
    for (const x of runs.filter((y) => y.r.product === 'receipt-hour')) expect(text(x), x.r.note).not.toMatch(/Tidy Books/)
  })
  it('product facts are one block, last before the call to action; the CTA is the last line', () => {
    for (const x of runs) {
      const roles = (x.res.plan?.beats ?? []).map((b) => b.role)
      const first = roles.indexOf('product')
      if (first >= 0) expect(roles.slice(first).every((r) => r === 'product' || r === 'cta'), `${x.r.note}: ${roles.join(',')}`).toBe(true)
      if (roles.includes('cta')) expect(roles[roles.length - 1]).toBe('cta')
    }
  })
  it('openings rotate: a rich creator never opens two of her last five scripts on the same line', () => {
    for (const x of runs) expect(x.res.opening, `${x.c.key} | ${x.r.note}`).not.toBe('repeat')
  })
  it('hooks: complete lines of her own, at least one per script', () => {
    for (const x of runs.filter((r) => r.res.result === 'script')) { expect(x.res.hooks.length, x.r.note).toBeGreaterThanOrEqual(1); for (const h of x.res.hooks) { expect(h, h).not.toMatch(/\?\s*$/); expect(sceneOnly(h), h).toBe(false); expect(brokenSentence(h), h).toBeNull() } }
  })
  it('every question skipped: a script, or (thin) a note saying what is missing; never a silent stop, never a short script', () => {
    const sk = run(SETS, RICH, { skip: true })
    for (const x of sk) { expect(ended(x), x.r.note).toBe(true); if (x.res.short) expect(x.res.missing.length, x.r.note).toBeGreaterThan(0) }
    expectZero(sk)
  })
  it('counts (the run report)', () => { console.log('SIM rich', JSON.stringify(counts(runs))) })
})

describe('the thin set (under 10 rows, one story)', () => {
  const runs = run(SETS, THIN)
  it('is thin: under 10 rows and exactly one story each', () => {
    for (const k of THIN) { const c = SETS.creators.find((x) => x.key === k)!; expect(c.stories.length).toBeLessThan(10); expect(c.stories.filter((s) => s.kind === 'experience').length).toBe(1) }
  })
  it('questions are asked, at most 3 per request, and every defect count is 0', () => {
    expect(runs.length).toBe(16)
    expect(counts(runs).questions).toBeGreaterThanOrEqual(10)
    for (const x of runs) expect(x.res.asked.length, x.r.note).toBeLessThanOrEqual(FINAL_MAX_QUESTIONS)
    expectZero(runs)
  })
  it('the right question for each gap: a request her material cannot answer is asked about first, in its own words', () => {
    const first = (note: string) => runs.find((x) => x.r.note === note)!.res.asked[0]!
    expect(first('can an Oak Spoon go in the dishwasher')).toMatchObject({ kind: expect.any(String) })
    expect(first('can an Oak Spoon go in the dishwasher').question).toMatch(/dishwasher/i)
    expect(first('mistakes list for new spoon carvers').question).toMatch(/mistakes/i)
    expect(first('oak or cherry, which wood for a first spoon').question).toMatch(/oak[\s\S]*cherry/i)
    expect(first('the latest Oak Spoon update').question).toMatch(/Oak Spoon/)
    expect(first('the belief that wooden spoons are unhygienic').question).toMatch(/wooden spoons are unhygienic/i)
    expect(first('do I need a real piano to start Starter Lessons').question).toMatch(/piano/i)
    expect(first('the latest Starter Lessons update').question).toMatch(/Starter Lessons/)
    for (const n of ['can an Oak Spoon go in the dishwasher', 'mistakes list for new spoon carvers', 'the latest Oak Spoon update', 'do I need a real piano to start Starter Lessons', 'the latest Starter Lessons update']) expect(first(n).key, n).toMatch(/^mn:fo:request:/)
  })
  it('every question is relevant: it names the request, the product, or quotes her own story; none is generic', () => {
    for (const x of runs) for (const q of x.res.asked) {
      const product = x.c.products.find((p) => p.key === x.r.product)?.name
      const named = q.question.includes(x.r.note) || (!!product && q.question.includes(product)) || /^In your story "/.test(q.question)
      expect(named, `${x.r.note}: ${q.question}`).toBe(true)
      expect(GENERIC_QUESTION.test(q.question), q.question).toBe(false)
      expect(q.question, q.question).not.toMatch(/tell (?:me )?a story\b/i)
    }
  })
  it('no question is repeated: one key is asked once in a creator\'s whole run, and a known fact is never asked', () => {
    for (const k of THIN) {
      const keys = runs.filter((x) => x.c.key === k).flatMap((x) => x.res.asked.map((a) => a.key))
      expect(new Set(keys).size, k).toBe(keys.length)
    }
    for (const x of runs) expect(askedKnown(x.res, x.res.items, x.r, x.c.products.map((p) => p.name)), x.r.note).toEqual([])
    // Her material answers these two: they are written, not asked about.
    for (const n of ['keyboard or piano, which one for a beginner', 'the belief that adults are too old to learn piano', 'how to practise piano as a busy adult']) expect(runs.find((x) => x.r.note === n)!.res.asked.filter((a) => /^mn:fo:request:/.test(a.key)), n).toEqual([])
  })
  it('after the answer: it is saved, the plan is rebuilt once, and the answer is in the script', () => {
    const said = (note: string, re: RegExp) => expect(text(runs.find((x) => x.r.note === note)!), note).toMatch(re)
    said('can an Oak Spoon go in the dishwasher', /should never go in the dishwasher/)
    said('mistakes list for new spoon carvers', /first mistake is carving wood that is too dry/)
    said('oak or cherry, which wood for a first spoon', /cherry is softer and easier to carve/)
    said('the latest Oak Spoon update', /burning a small oak leaf into the handle/)
    said('the belief that wooden spoons are unhygienic', /wood dries fast/)
    said('do I need a real piano to start Starter Lessons', /keyboard with weighted keys is enough/)
    said('mistakes list for adult piano beginners', /first mistake is practising for too long/)
    said('the latest Starter Lessons update', /Saturday morning slot/)
    for (const x of runs) expect(ended(x), x.r.note).toBe(true)
  })
  it('skipped or unanswered: written with what is known and nothing generic added; under the bar, the note says what is missing', () => {
    const sk = run(SETS, THIN, { skip: true })
    for (const x of sk) {
      expect(ended(x), x.r.note).toBe(true)
      expect(x.res.asked.length, x.r.note).toBeLessThanOrEqual(FINAL_MAX_QUESTIONS)
      if (x.res.short) expect(x.res.missing.join(' ').length, x.r.note).toBeGreaterThan(20)
    }
    expectZero(sk)
    // A gap left open is named in the note, in the request's own words; nothing is written around it.
    const dish = sk.find((x) => x.r.note === 'can an Oak Spoon go in the dishwasher')!
    expect(dish.res.short || dish.res.result === 'none').toBe(true)
    expect(dish.res.missing.join(' ')).toMatch(/dishwasher/i)
    expect(text(dish)).not.toMatch(/dishwasher/i)
  })
  it('counts (the run report, with the thin-set questions)', () => {
    console.log('SIM thin', JSON.stringify(counts(runs)))
    console.log('SIM thin questions\n' + runs.flatMap((x) => x.res.asked.map((a) => `  [${x.c.key}] ${x.r.note} → ${a.question} (${a.answered ? 'answered' : 'skipped'})`)).join('\n'))
  })
})

describe('the no-material set (Quiet Loom: no story on file)', () => {
  const fx: Fx = { creators: [quiet], requests: PANEL.requests.filter((r) => r.creator === 'quiet-loom') }
  it('asks instead of stopping: up to 3 questions on the request, starting with a story or fact the request needs', () => {
    for (const r of fx.requests) {
      const res = simRequest(quiet, r, newState(), { answer: skipAnswerer })
      expect(res.asked.length, r.note).toBeGreaterThanOrEqual(1)
      expect(res.asked.length, r.note).toBeLessThanOrEqual(FINAL_MAX_QUESTIONS)
      expect(['story', 'product_fact', 'steps', 'opinion', 'proof', 'number', 'answer', 'list', 'news', 'compare', 'belief', 'how_to', 'question'], `${r.note}: ${res.asked[0]!.kind}`).toContain(res.asked[0]!.kind)
      expect(res.asked[0]!.key, r.note).toMatch(/^mn:fo:(?:request|story|product):/)
    }
  })
  it('never a silent stop: with every question skipped and nothing of hers on file, each request ends in a note saying what is missing', () => {
    const runs = run(fx, null, { skip: true })
    for (const x of runs) {
      expect(ended(x), x.r.note).toBe(true)
      if (x.res.result === 'script') expect(x.res.lines.length, x.r.note).toBeGreaterThan(0)
      if (x.res.short) expect(x.res.missing.length, x.r.note).toBeGreaterThan(0)
    }
    expectZero(runs)
    console.log('SIM no-material', JSON.stringify(counts(runs)))
  })
})

describe('the 93 panel requests, as they are', () => {
  const runs = run(PANEL, null)
  it('every defect count is 0 and no request ends with nothing', () => {
    expect(runs.length).toBe(PANEL.requests.length)
    expectZero(runs)
    expect(counts(runs).no_result).toBe(0)
    for (const x of runs) expect(x.res.asked.length, x.r.note).toBeLessThanOrEqual(FINAL_MAX_QUESTIONS)
    console.log('SIM panel', JSON.stringify(counts(runs)))
  })
  it('skip everything: still 0 defects and a script or a clear message for every request', () => {
    const sk = run(PANEL, null, { skip: true })
    expectZero(sk)
    for (const x of sk) if (x.res.result === 'none') expect(x.res.missing.length, x.r.note).toBeGreaterThan(0)
  })
})

// ── FAILING FIRST (owner, 4 Dec). Each of these failed on the code before this change.
describe('invented lines, per script: which line was kept without a source', () => {
  // The lines below SHIPPED in compare-7 final-writer scripts with no fact of hers behind them.
  const SHIPPED: Array<{ n: number; creator: string; product: string | null; note: string; line: string }> = [
    { n: 49, creator: 'flowdesk', product: 'flowdesk', note: 'the kinds of shared inbox setups small teams pick', line: 'Does your team know who is answering each customer email right now?' },
    { n: 5, creator: 'glow-lab', product: 'calm-cream', note: 'Calm Cream launch', line: 'Do you know about the Calm Cream launch?' },
    { n: 5, creator: 'glow-lab', product: 'calm-cream', note: 'Calm Cream launch', line: 'Your skin will feel calmer in a week.' },
    { n: 49, creator: 'flowdesk', product: 'flowdesk', note: 'the kinds of shared inbox setups small teams pick', line: 'Stay with me, this one is short.' },
  ]
  /** Per script: every kept line that traces to no planned beat of hers. */
  const untraced = (creator: string, product: string | null, note: string, extra: string[]) => {
    const w = world(creator, product, note)
    const draft = [...w.plan.beats.slice(0, 1).map((b) => ({ section: 'Hook', line: b.text, source_ids: [b.source] })), ...extra.map((line) => ({ section: 'Body', line })), ...w.plan.beats.slice(1).map((b) => ({ section: 'Body', line: b.text, source_ids: [b.source] }))]
    const ck = checkAgainstPlan(draft, w.plan, w.items, w.ckOpts)
    return ck.record.lines.filter((l) => l.kept && l.plan == null && l.why !== 'required_line' && l.why !== 'cta_on_file').map((l) => l.line)
  }
  it('compare-7 requests 49 and 5: the viewer question, the "Do you know about …?" opener, the benefit claim and the free transition are all dropped', () => {
    for (const s of SHIPPED) expect(untraced(s.creator, s.product, s.note, [s.line]), `request ${s.n}: ${s.line}`).toEqual([])
  })
  it('no script of any fixture request keeps a line without a source, whatever the writing call adds', () => {
    // 'Does this sound familiar to you?' is a fact-free craft line now (quality thread, 10 Dec); every line below carries a claim or speaks as her.
    const ADDED = ['Here is the thing nobody tells you.', 'It changed everything for me.', 'Your mornings will feel lighter.', 'Trust me on this one.']
    for (const r of [...PANEL.requests, ...SETS.requests].slice(0, 137)) {
      const c = [...PANEL.creators, ...SETS.creators].find((x) => x.key === r.creator)!
      const res = simRequest(c, r, newState(), { answer: skipAnswerer, voice: (plan) => [...plan.beats.slice(0, 1).map((b) => ({ section: 'Hook', line: b.text, source_ids: [b.source] })), ...ADDED.map((line) => ({ section: 'Body', line })), ...plan.beats.slice(1).map((b) => ({ section: 'Body', line: b.text, source_ids: [b.source] }))] })
      for (const a of ADDED) expect(res.lines.join(' '), `${r.creator} | ${r.note}`).not.toContain(a)
      expect(defectsOf(res, c, r).no_source, `${r.creator} | ${r.note}`).toEqual([])
    }
  })
})

describe('"a gentle. Short ingredient list": a sentence cut in two never ships', () => {
  // Source: an OLD-writer script (compare-6-a request 40). The final path is held to the same line here so it can never come from it.
  it('the check and the finish step repair or drop the cut line; her whole sentence is what is said', () => {
    const w = world('glow-lab', 'calm-cream', 'Calm Cream')
    const whole = w.items.find((it) => /short ingredient list/i.test(it.text))
    const draft = [...w.plan.beats.map((b) => ({ section: 'Body', line: b.text, source_ids: [b.source] })), { section: 'Body', line: 'Calm Cream is a gentle. Short ingredient list is kinder to sensitive skin.' }, { section: 'Body', line: 'It was my partner.' }]
    const ck = checkAgainstPlan(draft, w.plan, w.items, w.ckOpts)
    const fin = finishScript(ck.beats, w.plan, { productName: w.name, note: 'Calm Cream' })
    const out = fin.beats.map((b) => String(b.line ?? '')).join(' ')
    expect(out).not.toMatch(/\ba gentle\.\s/)
    expect(out).not.toMatch(/It was my partner\.$/)
    for (const s of out.split(/(?<=[.!?])\s+/).filter(Boolean)) expect(brokenSentence(s), s).toBeNull()
    if (whole) expect(brokenSentence(whole.text)).toBeNull()
  })
  it('a hook is never cut inside "my partner and I", and a short full sentence is a sentence', () => {
    const w = world('flowdesk', null, 'the support email that changed how we built FlowDesk')
    for (const h of buildHooks(w.plan, w.items, ['Before we had a shared inbox, my partner.', 'My partner.'], w.ckOpts)) { expect(h, h).not.toMatch(/\bmy partner\.$/i); expect(sceneOnly(h), h).toBe(false) }
    expect(answerSentence('We counted.', 'number')).toBe('We counted.')
    expect(answerSentence('It was my partner and me.', 'who')).toBe('It was my partner and me.')
  })
})

// ── The live function is wired to the same rules (source-pinned, like the lane A tests).
describe('Phase 2 on the edge: plan once, ask up to 3, never a dead end', () => {
  const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
  it('the plan counted at the question step is the plan that is written', () => {
    expect(EDGE).toContain('fwGapPlan = gs.beatPlan')
    expect(EDGE).toContain('fwPlan = fwGapPlanOk ? fwGapPlan : buildBeatPlan(foItems, { format: fwFormat, reference: fwReference, allowRepeats: fwAllowRepeats, anyTopic: fwOffTopic, sel: fwSel,')
    expect(EDGE).toContain("askedHere: fwAskedHere, noOffer: soldOutG || brief.promotes === 'review_only', format: fwFormat, reference: fwReference, floor: fwFloorG, usedLately: fwRecentLines3, leads3: fwLeads3, questionsStep: flowStepOf(body as { flow_step?: unknown; angle?: unknown }) === 'questions', herCta, hasCtas: herCtas.length > 0 })")
  })
  it('a request is asked up to 3 questions over its rounds, and the count travels with the question', () => {
    expect(EDGE).toContain("fwAskedHere = Math.min(9, Math.max(foAnsHere.length, Number((body as { fo_asked?: unknown }).fo_asked) || 0))")
    expect(EDGE).toContain('asked_so_far: fwAskedHere + d.questions.length, max_questions: 3')
    expect(EDGE).not.toContain('finalThinStopAsks')
  })
  it('a script under the bar is never delivered short on the final path (owner, 10 Dec rule 3): it asks, or stops refunded with what is missing', () => {
    expect(EDGE).toContain('if ((thin.thin || (!!fwThinQ)) && (!!fwThinQ || thin.words === 0 || thin.thin)) {')
    expect(EDGE).toContain('bpo.final_note = { short: true, under_bar: thin.thin, missing: fwMissing,')
    expect(EDGE).toContain("event: 'final_short', where: 'after_check'")
  })
  it('checks never leave a script shorter than its plan, and never empty', () => {
    expect(EDGE).toContain('const rf = refillFromPlan(fin.beats as Array<Record<string, unknown>>, fwPlan)')
    expect(EDGE).toContain("fwFallback('empty_after_check'")
    expect(EDGE).toContain("fwFallback('check_failed'")
  })
  it('the writing call is not waited for past 110 s, and a failed or late call is a clear stop (no plan-built script)', () => {
    expect(EDGE).toContain('const FINAL_DELIVER_BY_MS = 110_000')
    expect(EDGE).toContain('raw = await withDeadline(Math.max(1_000, FINAL_DELIVER_BY_MS - (Date.now() - reqStartedAt)), writerCall)')
    expect(EDGE).not.toContain("const fwPlanLines = fwOn && fwPlan ? scriptFromPlan(fwPlan) : null")
    expect(EDGE).toContain("reason: late ? 'time_guard' : 'writer_failed'")
  })
  it('every fallback is logged with its reason and carried on the blueprint', () => {
    expect(EDGE).toContain("console.log(JSON.stringify({ event: 'final_fallback', reason, elapsed_ms: Date.now() - reqStartedAt, ...extra }))")
    expect(EDGE).toContain('fallbacks: fwFallbacks, asked_here: fwAskedHere')
  })
})
