// The eight final-writer quality fixes (owner, 8 Dec; blind score of 37 live scripts).
// Each fix: the pure rule with concrete inputs, and the edge wiring (final path only).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  finalAfterCheckAsk, finalAfterCheckQuestion, finalFloorWords, recentLeadIds, scriptRepeatsRecent, FINAL_LEAD_REST,
  spokenLink, timeFragment, joinFragment, failureLine, fixLine, requestFormat, formatLine, hookType,
  finishScript, buildBeatPlan, buildHooks, selectStories, finalMayAsk, FINAL_MAX_QUESTIONS, FINAL_PRODUCT_LINES,
  type BeatPlan, type PlanBeat,
} from '../finalWriter'
import type { WriterItem } from '../factsOnly'
import { world } from './finalQuality.test'
import { simRequest, newState, type SimCreator, type SimRequest } from './finalSim'

const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const item = (id: string, text: string, origin = 'her_fact', extra: Partial<WriterItem> = {}): WriterItem => ({ ref: id, id, origin, text, layer: 'fact', ...extra })
const pb = (n: number, role: PlanBeat['role'], source: string, text: string, story: string | null = null): PlanBeat => ({ n, role, source, ref: source, origin: role === 'product' ? 'product_fact' : role === 'cta' ? 'offer' : 'her_story', text, story, must: role === 'lead' })
const planOf = (beats: PlanBeat[]): BeatPlan => ({ beats, words: 0, budget: { words: 140, min: 119, max: 154 }, lead: beats.find((b) => b.role === 'lead')?.source ?? null, support: null })
const lines = (bs: ReadonlyArray<{ line?: unknown }>) => bs.map((b) => String(b.line ?? '')).filter(Boolean)
const FW = EDGE.slice(EDGE.indexOf('const fwAsk = finalAfterCheckAsk('), EDGE.indexOf("{\n        if (thin.thin && !fwShort)"))

describe('1. answer the request: an off-request script asks instead of shipping', () => {
  it('off request, while asking is allowed: ask (the request question first)', () => {
    expect(finalAfterCheckAsk({ words: 130, thin: false, offRequest: true, floor: 120, mayAsk: true })).toBe('request_unanswered')
    const q = finalAfterCheckQuestion('request_unanswered', { note: 'can a Moss Bowl go in the microwave', product: { id: 'bowl', name: 'Moss Bowl' } }, null, { productNames: ['Moss Bowl'] })
    expect(q?.key).toMatch(/^mn:fo:request:/)
    expect(q?.question.toLowerCase()).toContain('microwave')
  })
  it('a yarn choice the items do not answer asks about the yarn', () => {
    const q = finalAfterCheckQuestion('request_unanswered', { note: 'which yarn do I choose for a first scarf' }, null, { items: [item('f1', 'The first scarf took a whole winter.')] })
    expect(q).not.toBeNull()
    expect(q!.question.toLowerCase()).toContain('yarn')
  })
  it('a key already asked is not asked again; a QE v2 question stands in when a picture is given', () => {
    const req = { note: 'which yarn do I choose for a first scarf' }
    const first = finalAfterCheckQuestion('request_unanswered', req, null, {})!
    const p = { mode: 'idea' as const, angle: { kind: '', gist: '' }, subject: '"which yarn"', lead: null, have: [], missing: ['detail' as const], outsidePrompts: [] }
    const all = [first.key, `mn:fo:request:x`]
    const next = finalAfterCheckQuestion('request_unanswered', req, null, { askedKeys: all, picture: p })
    expect(next?.key).not.toBe(first.key)
  })
  it('asking no longer allowed (skipped, or 3 asked): delivered with its note', () => {
    expect(finalAfterCheckAsk({ words: 130, thin: false, offRequest: true, floor: 120, mayAsk: finalMayAsk({ skip: true }) })).toBeNull()
    expect(finalAfterCheckAsk({ words: 130, thin: false, offRequest: true, floor: 120, mayAsk: finalMayAsk({ askedHere: FINAL_MAX_QUESTIONS }) })).toBeNull()
  })
  it('edge: the off-request case and the plan\'s unanswered request question feed the ask, through the refunded thin stop', () => {
    expect(FW).toContain('offRequest: offRequest || !!fwPlan?.unanswered')
    expect(FW).toContain('mayAsk: finalMayAsk({ skip: fwSkip, askedHere: fwAskedHere })')
    expect(EDGE).toContain("if ((thin.thin || (!!fwThinQ)) && (!!fwThinQ || thin.words === 0 || thin.thin)) {")
    const stop = EDGE.slice(EDGE.indexOf("if ((thin.thin || (!!fwThinQ))"), EDGE.indexOf("{\n        if (thin.thin && !fwShort)"))
    expect(stop).toContain("await refundOnce('facts_only_thin')")
    expect(stop.match(/refundOnce\(/g)).toHaveLength(1)
  })
})

describe('2. story rotation and no word-for-word repeat', () => {
  it('a lead used in her last 3 scripts asks for a fresh story', () => {
    const led = recentLeadIds(['s1', null, 's2', 's3', 's4'])
    expect(FINAL_LEAD_REST).toBe(3)
    expect([...led]).toEqual(['s1', 's2'])
    expect(finalAfterCheckAsk({ words: 130, thin: false, offRequest: false, floor: 120, mayAsk: true, leadReused: led.has('s2') })).toBe('lead_reused')
    expect(finalAfterCheckAsk({ words: 130, thin: false, offRequest: false, floor: 120, mayAsk: true, leadReused: led.has('s4') })).toBeNull()
    const q = finalAfterCheckQuestion('lead_reused', { note: 'how I started weaving' }, { id: 's2', text: 'The first scarf took a whole winter.' })
    expect(q?.key).toMatch(/^mn:fo:story:/)
  })
  it('selection still prefers a fresh fitting story over one that led recently', () => {
    const rows = [{ id: 'a', text: 'I wove my first scarf on a floor loom one winter.' }, { id: 'b', text: 'I wove a scarf for my sister on the floor loom in spring.' }]
    expect(selectStories(rows, 'weaving a scarf on a floor loom', { recentLeads: new Map([['a', 1]]) }).lead).toBe('b')
  })
  it('a script that says what her recent scripts said asks; a fresh one does not', () => {
    const recent = ['Forty percent of our own support email was the same five questions.', 'We wrote five saved replies and our inbox halved.']
    const same = [{ section: 'Hook', line: 'Forty percent of our own support email was the same five questions.' }, { section: 'Body', line: 'We wrote five saved replies and our inbox halved.' }]
    const fresh = [{ section: 'Hook', line: 'I once lost a whole Saturday to a support ticket.' }, { section: 'Body', line: 'It was really a typo in our help page.' }]
    expect(scriptRepeatsRecent(same, recent)).toBe(true)
    expect(scriptRepeatsRecent(fresh, recent)).toBe(false)
    expect(finalAfterCheckAsk({ words: 130, thin: false, offRequest: false, floor: 120, mayAsk: true, repeats: true })).toBe('repeat')
  })
  it('edge: the last 3 leads are read with the recent scripts, and the repeat check reads her recent lines', () => {
    expect(EDGE).toContain('fwLeads3 = recentLeadIds(((led ?? []) as Array<{ lead?: unknown }>).map((r) => r.lead))')
    expect(FW).toContain('leadReused: !!fwPlan?.lead && fwLeads3.has(fwPlan.lead), repeats: scriptRepeatsRecent(bpo.script as Array<{ line?: unknown; section?: unknown }>, fwRecentLines)')
  })
})

describe('3. length floor: the lower band of the requested length', () => {
  it('2 words a second: 30 s → 60, 60 s → 120, 90 s → 180; no length → 120', () => {
    expect(finalFloorWords(30)).toBe(60)
    expect(finalFloorWords(60)).toBe(120)
    expect(finalFloorWords(90)).toBe(180)
    expect(finalFloorWords(undefined)).toBe(120)
    expect(finalFloorWords(38, true)).toBe(120)
  })
  it('under the floor asks for more while asking is allowed; at or over it, writes', () => {
    expect(finalAfterCheckAsk({ words: 70, thin: false, offRequest: false, floor: 120, mayAsk: true })).toBe('under_floor')
    expect(finalAfterCheckAsk({ words: 125, thin: false, offRequest: false, floor: 120, mayAsk: true })).toBeNull()
    expect(finalAfterCheckAsk({ words: 70, thin: false, offRequest: false, floor: 120, mayAsk: false })).toBeNull()
    const q = finalAfterCheckQuestion('under_floor', { note: 'how I started weaving' }, { id: 's1', text: 'The first scarf took a whole winter.' })
    expect(q?.key).toBe('mn:fo:piece:s1:more')
  })
  it('edge: the floor is read from the requested seconds', () => {
    expect(FW).toContain('floor: finalFloorWords(body.target_seconds, softwareTargetSec != null)')
  })
  it('simulator (the 93 panel requests): with the after-check on, short and off-request scripts are asked about first, never more than 3 questions', () => {
    type Fx = { creators: SimCreator[]; requests: SimRequest[] }
    const PANEL = JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')) as Fx
    const runAll = (afterCheck: boolean) => {
      const out: Array<ReturnType<typeof simRequest>> = []
      for (const c of PANEL.creators) { const st = newState(); for (const r of PANEL.requests.filter((x) => x.creator === c.key)) out.push(simRequest(c, r, st, afterCheck ? { afterCheck: { targetSeconds: 60 } } : {})) }
      return out
    }
    const sum = (rs: ReturnType<typeof runAll>) => {
      const sc = rs.filter((x) => x.result === 'script')
      return { requests: rs.length, scripts: sc.length, questions: rs.reduce((n, x) => n + x.asked.length, 0), after_check_asks: rs.reduce((n, x) => n + x.asked.filter((a) => (a as { after_check?: string | null }).after_check).length, 0), under_floor: sc.filter((x) => x.words < 120).length, avg_words: Math.round(sc.reduce((n, x) => n + x.words, 0) / Math.max(1, sc.length)) }
    }
    const before = sum(runAll(false)), after = sum(runAll(true))
    console.log('SIM fixes before', JSON.stringify(before), 'after', JSON.stringify(after))
    expect(after.after_check_asks).toBeGreaterThan(0)
    expect(after.questions).toBeGreaterThan(before.questions)
    for (const x of runAll(true)) expect(x.asked.length).toBeLessThanOrEqual(FINAL_MAX_QUESTIONS)
  })
})

describe('4. product close: one or two spoken lines, then a soft call to action; never a URL', () => {
  it('a URL is said as "link in bio"', () => {
    expect(spokenLink('Harbor Fog Scarf at https://example.com/quiet-loom')).toBe('Harbor Fog Scarf, link in bio.')
    expect(spokenLink('Shop it at www.flowdesk.io today.')).toBe('Shop it today, link in bio.')
    expect(spokenLink('https://example.com')).toBe('Link in bio.')
    expect(spokenLink('No link here.')).toBe('No link here.')
  })
  it('the plan holds at most two product facts after her story', () => {
    const w = world('quiet-loom', 'scarf', 'how a Harbor Fog Scarf gets made')
    expect(w.plan.beats.filter((b) => b.role === 'product').length).toBeLessThanOrEqual(FINAL_PRODUCT_LINES)
    const out = w.fromPlan()
    expect(out.some((l) => /https?:\/\//.test(l))).toBe(false)
  })
  it('the finish step keeps two product lines and ends on the offer, said with "link in bio"', () => {
    const plan = planOf([pb(1, 'lead', 's1', 'The first scarf took a whole winter.', 's1'), pb(2, 'product', 'p1', 'Harbor Fog Scarf is $85 per scarf.'), pb(3, 'product', 'p2', 'It is hand-woven from undyed wool.'), pb(4, 'product', 'p3', 'It is about 180 cm long and 30 cm wide.'), pb(5, 'cta', 'o1', 'Harbor Fog Scarf at https://example.com/quiet-loom')])
    const fin = finishScript(plan.beats.map((b) => ({ section: 'Body', line: b.text, source_ids: [b.source] })), plan, { productName: 'Harbor Fog Scarf' })
    const ls = lines(fin.beats)
    expect(ls.filter((l) => /\$85|undyed|180 cm/.test(l))).toHaveLength(2)
    expect(ls[ls.length - 1]).toBe('Harbor Fog Scarf, link in bio.')
    expect(fin.record.product_cut).toBe(1)
  })
})

describe('5. answer fragments join their story line', () => {
  it('a time said on its own is a fragment; a sentence with its own clause is not', () => {
    expect(timeFragment('The spring after we launched.')).toBe(true)
    expect(timeFragment('Last winter.')).toBe(true)
    expect(timeFragment('That winter I quit my job.')).toBe(false)
    expect(joinFragment('We wrote five saved replies.', 'The spring after we launched.')).toBe('We wrote five saved replies, the spring after we launched.')
  })
  it('the finish step never says "The spring after we launched." as a line of its own, and never glues it to her story line (owner, 10 Dec rule 5)', () => {
    const plan = planOf([pb(1, 'lead', 's1', 'We wrote five saved replies and our inbox halved.', 's1'), { ...pb(2, 'answer', 'a1', 'The spring after we launched.', 's1'), origin: 'her_answer' }, pb(3, 'fact', 'f1', 'Forty percent of our support email was the same five questions.')])
    const fin = finishScript(plan.beats.map((b) => ({ section: 'Body', line: b.text, source_ids: [b.source] })), plan, {})
    const ls = lines(fin.beats)
    expect(ls.some((l) => l.trim() === 'The spring after we launched.')).toBe(false)
    expect(ls.join(' ')).toContain('We wrote five saved replies and our inbox halved.')
    expect(ls.join(' ')).not.toMatch(/the spring after we launched/i)
  })
})

describe('6. flow: no repeats, failure before fix', () => {
  it('a failure line and a fix line are told apart', () => {
    expect(failureLine('The shared login setup broke first, because nobody knew who had replied.')).toBe(true)
    expect(fixLine('So we wrote five saved replies.')).toBe(true)
  })
  it('in one story the problem is said before the solution', () => {
    const plan = planOf([pb(1, 'lead', 's1', 'I run a two-person support desk for our shop.', 's1'), pb(2, 'lead', 's1', 'So we wrote five saved replies.', 's1'), pb(3, 'lead', 's1', 'The shared login broke first, because nobody knew who had replied.', 's1')])
    const fin = finishScript(plan.beats.map((b) => ({ section: 'Body', line: b.text, source_ids: [b.source] })), plan, {})
    const ls = lines(fin.beats)
    expect(ls[0]).toContain('two-person support desk')
    expect(ls.findIndex((l) => /broke first/.test(l))).toBeLessThan(ls.findIndex((l) => /saved replies/.test(l)))
    expect(fin.record.failure_first).toBe(1)
  })
  it('a line that repeats another is said once', () => {
    const plan = planOf([pb(1, 'lead', 's1', 'Forty percent of our support email was the same five questions.', 's1'), pb(2, 'fact', 'f1', 'Forty percent of our own support email was the same five questions.')])
    const fin = finishScript([{ section: 'Hook', line: plan.beats[0]!.text, source_ids: ['s1'] }, { section: 'Body', line: plan.beats[1]!.text, source_ids: ['f1'] }], plan, {})
    expect(lines(fin.beats)).toHaveLength(1)
  })
})

describe('7. reference format (C14) in the plan', () => {
  it('the format is read from the request, else from the reference', () => {
    expect(requestFormat('3 mistakes I made opening a shop')).toBe('mistakes')
    expect(requestFormat('things I wish I knew before weaving')).toBe('wish_knew')
    expect(requestFormat('a confession about my first loom')).toBe('confession')
    expect(requestFormat('my weaving story', '{"beats":["hook","mistake one","mistake two"]}')).toBe('mistakes')
    expect(requestFormat('my weaving story', '')).toBeNull()
    expect(formatLine('I bought the wrong yarn for my first scarf.', 'mistakes')).toBe(true)
  })
  it('her lines that carry the format come right after her story, before her other points', () => {
    const items = [
      item('s1', 'I opened my yarn shop on a rainy Tuesday with forty skeins.', 'her_story'),
      item('f1', 'Shop shelves look best with yarn sorted by colour.'),
      item('f2', 'My first mistake was buying the wrong yarn for the shop.'),
    ]
    const sel = { lead: 's1', support: null, link: null, others: [] as string[] }
    const base = { sel, note: 'mistakes I made opening a yarn shop', budget: { words: 140, min: 119, max: 154 }, anyTopic: true }
    const withF = buildBeatPlan(items, { ...base, format: 'mistakes' })
    const order = withF.beats.map((b) => b.source)
    expect(order[0]).toBe('s1')
    expect(order.indexOf('f2')).toBeLessThan(order.indexOf('f1'))
  })
  it('edge: the format comes from the request and the reference structure, to the gap step and the plan', () => {
    expect(EDGE).toContain("fwFormat = requestFormat(reference_note, JSON.stringify((ref as { structure?: unknown } | null)?.structure ?? ''))")
    expect(EDGE).toContain("noOffer: soldOutG || brief.promotes === 'review_only', format: fwFormat, reference: fwReference, floor: fwFloorG, usedLately: fwRecentLines3, leads3: fwLeads3, questionsStep: flowStepOf(body as { flow_step?: unknown; angle?: unknown }) === 'questions', herCta, hasCtas: herCtas.length > 0 })")
    expect(EDGE).toContain('buildBeatPlan(foItems, { format: fwFormat, reference: fwReference,')
  })
})

describe('8. hooks: three kinds, never a copy of line 1', () => {
  it('hook types', () => {
    expect(hookType('We wrote five saved replies and our inbox halved.')).toBe('outcome')
    expect(hookType('Most small shops do not need a help desk.')).toBe('contrast')
    expect(hookType('I once spent a Saturday chasing a support ticket.')).toBe('curiosity')
  })
  it('a hook that copies the opening line is dropped, and the kinds are spread', () => {
    const w = world('flowdesk', null, 'support')
    const all = buildHooks(w.plan, w.items, [], w.ckOpts)
    if (!all.length) return
    const opening = all[0]!
    const without = buildHooks(w.plan, w.items, [], w.ckOpts, { opening })
    expect(without).not.toContain(opening)
    const kinds = new Set(all.map(hookType))
    const firstThree = new Set(all.slice(0, Math.min(3, kinds.size)).map(hookType))
    expect(firstThree.size).toBe(Math.min(3, kinds.size))
  })
  it('edge: the hooks are built with the script\'s opening line', () => {
    expect(EDGE).toContain("bpo.hook_options = buildHooks(fwPlan, foItems, fwModelHooks, fwOpts, { opening: (bpo.script as Array<{ line?: unknown }>).map(")
  })
})

describe('edge: every new rule is on the final path only, and logged', () => {
  it('the ask is computed only with finalNow(), and its event is registered', () => {
    expect(EDGE).toContain("const fwAsk = finalAfterCheckAsk({")
    expect(EDGE).toContain("const fwThinQ = fwAsk ? finalAfterCheckQuestion(fwAsk, foReqT,")
    const guard = readFileSync(new URL('../../../../../scripts/ci/check_counter_durability.mjs', import.meta.url), 'utf8')
    expect(guard).toContain('final_after_check_ask:')
  })
})

describe('thin stop is never a dead end (14 Dec)', () => {
  it('with every first-line question already asked, the thin question still asks for her view, then one more moment', async () => {
    const { finalThinQuestion } = await import('../finalWriter')
    const req = { note: 'why the bottom of a mug is not glazed', goal: null, product: null } as never
    const lead = { id: 's1', text: 'My first kiln load came out glued to the shelf.' }
    const asked: string[] = []
    const seen: string[] = []
    for (let i = 0; i < 8; i++) {
      const q = finalThinQuestion(req, lead, { askedKeys: asked })
      if (!q) break
      expect(asked).not.toContain(q.key)
      asked.push(q.key); seen.push(q.kind)
    }
    expect(seen.length).toBeGreaterThanOrEqual(4)
    expect(seen).toContain('opinion')
    expect(asked.some((k) => k.startsWith('mn:fo:more:'))).toBe(true)
    // a request with no real words never gets a made-up question
    expect(finalThinQuestion({ note: 'mnmnmn', goal: null, product: null } as never, null, {})).toBeNull()
  })
})
