// THE LIVE-38 ROOT CAUSES (owner, 10 Dec; blind score 5.0). One test block per cause, each built on the
// shape of the named live script. The live texts themselves are not in the repo; every story, number and
// name below is fictional and only copies the defect's shape (three tellings of one origin, a time said
// on its own, a made-up hook claim …).
//
//  1. No filling to a word target: the budget is a ceiling. Story → lesson → offer; nothing after the offer.
//  2. One event = one telling (S-087865 FlowDesk origin ×3, S-675151 kiln load ×3, S-9CF0A9 / S-650D99 bug ×2).
//  3. Thin = ask, not write (S-EAE960, S-99849F, S-22E882).
//  4. Clean-up runs last, for every account, with no refill after it (edge and worker).
//  5. No fragments, no glued sentences ("Three summers ago, at my kitchen table.", S-D5F940 line 3, S-6EDFAB line 2).
//  6. Hooks: 3 to 5, each a different angle, all through the same fact gate (S-7BC6AC "two uses").
//  7. Follow the request: almost-quit, copy the pacing, a conversations goal, a launch.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  buildBeatPlan, renderBeatPlan, checkAgainstPlan, finishScript, buildHooks, selectStories, finalGapStep, finalRepeatCleanup,
  sameEvent, eventCommonWords, requestMoment, requestMomentQuestion, CONVERSATION_SOURCE, spokenClause, scriptFromPlan, finalScriptThin,
  type BeatPlan, type PlanBeat,
} from '../finalWriter'
import type { WriterItem } from '../factsOnly'
import { overlap } from '../meaningOverlap'
import { world } from './finalQuality.test'

const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const WORKER = readFileSync(new URL('../../../../../worker/src/jobs/inventionRecheck.ts', import.meta.url), 'utf8')
const BUDGET = { words: 140, min: 119, max: 154 }
const story = (id: string, text: string): WriterItem => ({ ref: id, id, origin: 'her_story', layer: 'fact', text })
const fact = (id: string, text: string, extra: Partial<WriterItem> = {}): WriterItem => ({ ref: id, id, origin: 'her_fact', layer: 'fact', text, ...extra } as WriterItem)
const note = (text: string): WriterItem => ({ ref: 'N', id: 'note', origin: 'her_answer', layer: 'fact', text } as WriterItem)
const planOf = (items: WriterItem[], text: string, o: { goal?: string | null; product?: { id: string; name: string } | null; reference?: Parameters<typeof buildBeatPlan>[1]['reference'] } = {}) => {
  const stories = items.filter((it) => it.origin === 'her_story')
  const sel = selectStories(stories.map((s) => ({ id: s.id, text: s.text })), text, { product: o.product ?? null, products: o.product ? [o.product] : [] })
  return buildBeatPlan(items, { sel, note: text, budget: BUDGET, goal: o.goal ?? null, product: o.product ?? null, products: o.product ? [o.product] : [], reference: o.reference ?? null })
}
const said = (p: BeatPlan) => p.beats.map((b) => b.text).join(' ')
const finished = (p: BeatPlan, items: WriterItem[]) => finishScript(checkAgainstPlan(scriptFromPlan(p) as Array<Record<string, unknown>>, p, items, {}).beats, p, {}).beats.map((b) => String(b.line ?? ''))

// Three tellings of one origin (the S-087865 shape), a different event, and a lesson.
const ORIGIN = [
  story('o1', 'FlowDesk started because my partner and I kept answering the same customer email twice, so one winter I built the first version at our kitchen table.'),
  story('o2', 'I built the first FlowDesk at our kitchen table that winter, after we answered the same customer email twice for the third week running.'),
  story('o3', 'The same customer email got answered twice by both of us, again, and that winter at the kitchen table FlowDesk began.'),
  story('o4', 'Our first paying team found a bug on day two, and I fixed it live on a call while they watched.'),
  fact('f1', 'A shared inbox only works when every email has one owner.'),
]
// Two tellings of one bug (the S-9CF0A9 / S-650D99 shape).
const BUG = [
  story('b1', 'Our first customer found a bug in the invoice export on day two, and I fixed it live on a call while she watched.'),
  story('b2', 'On day two our first customer hit the invoice export bug, so I got on a call and fixed it live with her watching.'),
  story('b3', 'Last spring I rewrote the onboarding emails after three new teams asked the same setup question.'),
]

describe('2. one event = one telling', () => {
  it('S-087865 (FlowDesk origin ×3): the three tellings are one event; the plan tells it once', () => {
    const common = eventCommonWords(ORIGIN.filter((x) => x.origin === 'her_story').map((x) => x.text), ['FlowDesk'])
    expect(sameEvent(ORIGIN[0]!.text, ORIGIN[1]!.text, common)).toBe(true)
    expect(sameEvent(ORIGIN[0]!.text, ORIGIN[2]!.text, common)).toBe(true)
    expect(sameEvent(ORIGIN[0]!.text, ORIGIN[3]!.text, common)).toBe(false)
    const p = planOf([...ORIGIN, note('how FlowDesk started')], 'how FlowDesk started')
    const tellings = p.beats.filter((b) => ['o1', 'o2', 'o3'].includes(b.source))
    expect(tellings).toHaveLength(1)
    expect(p.support === null || !['o1', 'o2', 'o3'].includes(p.support)).toBe(true)
  })
  it('S-675151 (kiln load ×3): the first kiln load is told once; the other tellings never come back as support or a fact', () => {
    const w = world('clay-kiln', null, 'my first kiln load')
    const common = eventCommonWords(w.items.filter((x) => x.origin === 'her_story').map((x) => x.text))
    const stories = w.plan.beats.filter((b) => b.role === 'lead' || b.role === 'support' || b.role === 'answer')
    for (let i = 0; i < stories.length; i++) for (let j = i + 1; j < stories.length; j++) {
      if ((stories[i]!.story ?? stories[i]!.source) === (stories[j]!.story ?? stories[j]!.source)) continue
      expect(sameEvent(stories[i]!.text, stories[j]!.text, common), `${stories[i]!.text} | ${stories[j]!.text}`).toBe(false)
    }
  })
  it('S-9CF0A9 / S-650D99 (first-customer bug ×2): one telling of the bug, and the richer one', () => {
    const p = planOf([...BUG, note('the bug our first customer found')], 'the bug our first customer found')
    expect(p.beats.filter((b) => b.source === 'b1' || b.source === 'b2')).toHaveLength(1)
  })
  it('the support story is a DIFFERENT event that fits the request, never the lead told again', () => {
    const p = planOf([...ORIGIN, note('how FlowDesk started')], 'how FlowDesk started')
    if (p.support) {
      const sup = p.beats.find((b) => b.source === p.support)!
      const lead = p.beats.find((b) => b.role === 'lead')!
      expect(sameEvent(sup.text, lead.text)).toBe(false)
    }
  })
  it('the clean-up that runs last cuts a later retelling of an event, with no cap on how many', () => {
    const plan = { beats: [
      { n: 1, role: 'lead', source: 'o1', story: 'o1', text: ORIGIN[0]!.text, must: true },
      { n: 2, role: 'support', source: 'o4', story: 'o4', text: ORIGIN[3]!.text, must: false },
    ], words: 0, budget: BUDGET, lead: 'o1', support: 'o4' } as unknown as BeatPlan
    const beats = [
      { section: 'Story', line: ORIGIN[0]!.text, source_ids: ['o1'] },
      { section: 'Story', line: ORIGIN[3]!.text, source_ids: ['o4'] },
      { section: 'Story', line: ORIGIN[1]!.text, source_ids: ['o4'] },
      { section: 'Story', line: ORIGIN[2]!.text, source_ids: ['o4'] },
    ]
    const r = finalRepeatCleanup(beats, plan, ORIGIN, ['FlowDesk'])
    const out = r.beats.map((b) => String(b.line))
    expect(out).toContain(ORIGIN[0]!.text)
    expect(out).toContain(ORIGIN[3]!.text)
    expect(out.join(' ')).not.toContain('third week running')
    expect(out.join(' ')).not.toContain('again, and that winter')
    expect(r.record.repeat + r.record.story_repeat).toBeGreaterThanOrEqual(2)
  })
})

describe('1. no filling to a word target: the budget is a ceiling', () => {
  it('the plan holds one lead, at most one support, at most one opinion, at most 2 facts; never over the budget', () => {
    for (const [c, t, n] of [['flowdesk', 'flowdesk', 'FlowDesk'], ['clay-kiln', null, 'my first kiln load'], ['glow-lab', 'calm-cream', 'Calm Cream']] as const) {
      const w = world(c, t, n)
      const roles = w.plan.beats.map((b) => b.role)
      expect(roles.filter((r) => r === 'lead').length > 0 ? new Set(w.plan.beats.filter((b) => b.role === 'lead').map((b) => b.story ?? b.source)).size : 1).toBe(1)
      expect(new Set(w.plan.beats.filter((b) => b.role === 'support').map((b) => b.story ?? b.source)).size).toBeLessThanOrEqual(1)
      expect(new Set(w.plan.beats.filter((b) => b.role === 'opinion').map((b) => b.source)).size).toBeLessThanOrEqual(1)
      expect(new Set(w.plan.beats.filter((b) => b.role === 'fact').map((b) => b.source)).size).toBeLessThanOrEqual(2)
      expect(w.plan.words).toBeLessThanOrEqual(w.plan.budget.max)
    }
  })
  it('the writer is never told a length to reach, and the check never adds an unused beat to reach one', () => {
    const w = world('flowdesk', 'flowdesk', 'FlowDesk')
    const prompt = renderBeatPlan(w.plan)
    // The only length it hears is what the plan holds, and the ceiling (never a target to reach).
    expect(prompt.replace(/LENGTH: the plan holds about \d+ spoken words/, '')).not.toMatch(/about \d+\+? (?:spoken )?words|at least \d+ words|aim for \d+/i)
    expect(prompt).toMatch(/never add a line to reach a length/i)
    const lead = w.plan.beats.filter((b) => b.role === 'lead').map((b) => ({ section: 'Story', line: b.text, source_ids: [b.source] }))
    expect(checkAgainstPlan(lead, w.plan, w.items, w.ckOpts).record.lengthened).toBe(0)
  })
  it('story → lesson → offer: nothing is said after the offer', () => {
    const w = world('flowdesk', 'flowdesk', 'FlowDesk')
    const cta = w.plan.beats.findIndex((b) => b.role === 'cta')
    if (cta >= 0) expect(cta).toBe(w.plan.beats.length - 1)
    const firstProduct = w.plan.beats.findIndex((b) => b.role === 'product')
    const lastStory = w.plan.beats.map((b) => b.role).lastIndexOf('lead')
    if (firstProduct >= 0 && lastStory >= 0) expect(lastStory).toBeLessThan(firstProduct)
  })
  it('product facts and the offer only for a sell or leads goal', () => {
    const p = { id: 'flowdesk', name: 'FlowDesk' }
    const items = [...ORIGIN, fact('pf1', 'FlowDesk is $12 per month for a team of three.', { origin: 'product_fact', productId: 'flowdesk', field: 'price' } as Partial<WriterItem>), { ref: 'O', id: 'offer', origin: 'offer', layer: 'fact', productId: 'flowdesk', text: 'FlowDesk, link in bio' } as WriterItem]
    const ed = planOf(items, 'how FlowDesk started', { goal: 'educate', product: p })
    expect(ed.beats.some((b) => b.role === 'product' || b.role === 'cta')).toBe(false)
    const sell = planOf(items, 'how FlowDesk started', { goal: 'sell', product: p })
    expect(sell.beats.some((b) => b.role === 'cta')).toBe(true)
  })
})

describe('3. thin = ask, not write (S-EAE960, S-99849F, S-22E882)', () => {
  const base = (items: WriterItem[], text: string, extra: Record<string, unknown> = {}) => ({
    req: { note: text, goal: 'educate', product: null }, knowledgeRows: items.filter((x) => x.origin === 'her_story').map((x) => ({ id: x.id, kind: 'experience', text: x.text })),
    savedRows: [], history: [], closedKeys: [], items, storyKinds: new Set(['experience']), ...extra,
  })
  it('no lead story for the request: a question first, never a script of facts', () => {
    const items = [fact('f1', 'I answer every support email within four hours.'), note('why I never use a chatbot')]
    const g = finalGapStep(base(items, 'why I never use a chatbot'))
    expect(g.plan.action).toBe('ask')
  })
  it('one short line of hers: asked; skipped, it stops with a note saying what is missing; nothing short ships', () => {
    const items = [story('s1', 'My skin stung after the first batch.')]
    const g = finalGapStep(base(items, 'why my first batch stung'))
    expect(g.plan.action).toBe('ask')
    const sk = finalGapStep(base(items, 'why my first batch stung', { skip: true }))
    expect(sk.plan.action).toBe('stop')
    expect(((sk.plan as { missing?: string[] }).missing ?? []).join(' ').length).toBeGreaterThan(20)
  })
  it('only a price and an offer left: a question, never a spec-and-link script', () => {
    const items = [fact('pf1', 'Calm Cream is $28 for a 50 ml jar.', { origin: 'product_fact', productId: 'cc', field: 'price' } as Partial<WriterItem>), { ref: 'O', id: 'offer', origin: 'offer', layer: 'fact', productId: 'cc', text: 'Calm Cream, link in bio' } as WriterItem]
    const g = finalGapStep({ ...base(items, 'Calm Cream'), req: { note: 'Calm Cream', goal: 'sell', product: { id: 'cc', name: 'Calm Cream' } }, products: [{ id: 'cc', name: 'Calm Cream' }] })
    expect(g.plan.action).toBe('ask')
    const sk = finalGapStep({ ...base(items, 'Calm Cream', { skip: true }), req: { note: 'Calm Cream', goal: 'sell', product: { id: 'cc', name: 'Calm Cream' } }, products: [{ id: 'cc', name: 'Calm Cream' }] })
    expect(sk.plan.action).toBe('stop')
  })
  it('the edge never ships a final-path script under the bar: it asks, or stops refunded', () => {
    expect(EDGE).toContain("(!!fwThinQ || thin.words === 0 || thin.thin)")
  })
})

describe('4. clean-up runs last, for every account, with no refill after it', () => {
  it('edge: on the final path the panel pass and cleanup v1 wait until after the final check; the repeat clean-up runs there for every account', () => {
    expect(EDGE).toContain('const fwCleanLater = !!fwPlan')
    expect(EDGE.match(/if \(!fwCleanLater && blueprint/g)).toHaveLength(2)
    const at = EDGE.indexOf('const rc = finalRepeatCleanup(bpo.script')
    expect(at).toBeGreaterThan(EDGE.indexOf('const rf = refillFromPlan(fin.beats'))
    // Nothing refills after the clean-up.
    const after = EDGE.slice(at, EDGE.indexOf('bpo.facts_only = { final_writer: true, calls_skipped'))
    expect(after).not.toMatch(/refillFromPlan|scriptFromPlan/)
    // Every account: the repeat clean-up is not behind the panel or the cleanup switch.
    const head = EDGE.slice(EDGE.lastIndexOf('try {', at), at)
    expect(head).not.toMatch(/isPanel|cleanupV1/)
  })
  it('worker: the final check runs first, then the panel pass and cleanup v1; the repeat clean-up has no refill after it', () => {
    const body = WORKER.slice(WORKER.indexOf('export function applyPasses'), WORKER.indexOf('export function applyFactsOnly'))
    const fin = body.slice(body.indexOf('if (extra.final_writer === true)'), body.indexOf('return'))
    expect(fin.indexOf('applyFactsOnly')).toBeLessThan(fin.indexOf('applyPanelFinalPass'))
    const fo = WORKER.slice(WORKER.indexOf('const rc = finalRepeatCleanup('), WORKER.indexOf("console.log(JSON.stringify({ event: 'final_writer_check', where: 'worker'"))
    expect(fo).not.toMatch(/refillFromPlan|scriptFromPlan/)
  })
})

describe('5. no fragments, never two items glued', () => {
  const pb = (n: number, role: PlanBeat['role'], source: string, text: string, storyId: string | null = null): PlanBeat => ({ n, role, source, ref: `F${n}`, origin: role === 'answer' ? 'her_answer' : 'her_story', text, story: storyId, must: role === 'lead' || role === 'answer' })
  const fin = (beats: PlanBeat[]) => {
    const plan = { beats, words: 0, budget: BUDGET, lead: beats[0]?.source ?? null, support: null } as unknown as BeatPlan
    return finishScript(beats.map((b) => ({ section: 'Story', line: b.text, source_ids: [b.source] })), plan, {}).beats.map((b) => String(b.line))
  }
  it('"Three summers ago, at my kitchen table." is never said on its own and never glued to her story', () => {
    const out = fin([pb(1, 'lead', 's1', 'I mixed my first batch of soap and every bar cracked in the mould.', 's1'), pb(2, 'answer', 'a1', 'Three summers ago, at my kitchen table.', 's1')])
    expect(out.join(' ')).not.toMatch(/three summers ago/i)
    expect(out).toEqual(['I mixed my first batch of soap and every bar cracked in the mould.'])
  })
  it('"It was just me, with the notebook." is a detail with no event: dropped', () => {
    const out = fin([pb(1, 'lead', 's1', 'I tested forty glaze recipes before one held on the rim.', 's1'), pb(2, 'answer', 'a1', 'It was just me, with the notebook.', 's1')])
    expect(out.join(' ')).not.toMatch(/with the notebook/)
  })
  it('S-D5F940 / S-6EDFAB shape: a stand-alone beat with no verb, or under 6 words, is not planned; a list item is kept', () => {
    const items = [story('s1', 'I spent a whole winter learning to throw a straight cylinder on the wheel.'), fact('f1', 'Wedging first.'), fact('f2', 'Centre the clay before you open it, every single time.'), note('learning the wheel')]
    const p = planOf(items, 'learning the wheel')
    expect(said(p)).not.toContain('Wedging first.')
    for (const b of p.beats) if (b.role !== 'cta' && b.role !== 'product' && !b.item) for (const s of b.text.split(/(?<=[.!?])\s+/)) expect(spokenClause(s), s).toBe(true)
  })
  it('two planned beats are never joined into one sentence by the finish step', () => {
    const out = fin([pb(1, 'lead', 's1', 'I lost my biggest client in March.', 's1'), pb(2, 'fact', 'f1', 'Now every client gets a written scope before I start.')])
    expect(out.some((l) => /March,\s+now every client/i.test(l))).toBe(false)
  })
})

describe('6. hooks: 3 to 5, each a different angle, all through the same fact gate', () => {
  it('S-7BC6AC ("two uses"): a model hook with a claim she never made is dropped', () => {
    const w = world('glow-lab', 'melt-balm', 'Melt Balm')
    const hooks = buildHooks(w.plan, w.items, ['Melt Balm has two uses nobody talks about.', 'There are two uses for this balm you need to know.'], w.ckOpts)
    expect(hooks.join(' ')).not.toMatch(/two uses/i)
  })
  it('3 to 5 where her material allows; no two hooks overlap 0.6 or more', () => {
    for (const [c, t, n] of [['flowdesk', 'flowdesk', 'FlowDesk'], ['clay-kiln', null, 'my first kiln load']] as const) {
      const w = world(c, t, n)
      const hooks = buildHooks(w.plan, w.items, [], w.ckOpts)
      expect(hooks.length, n).toBeGreaterThanOrEqual(3)
      expect(hooks.length, n).toBeLessThanOrEqual(5)
      for (let i = 0; i < hooks.length; i++) for (let j = i + 1; j < hooks.length; j++) expect(overlap(hooks[i]!, hooks[j]!), `${hooks[i]} | ${hooks[j]}`).toBeLessThan(0.6)
    }
  })
  it('every hook is her own line (the planned story, or another telling of that same event), never invented', () => {
    const w = world('clay-kiln', null, 'my first kiln load')
    // Each hook is one piece of ONE of her stored lines (her asides like "mind you" left out), never a mix and never new words.
    for (const h of buildHooks(w.plan, w.items, [], w.ckOpts)) expect(Math.max(...w.items.filter((it) => it.origin === 'her_story').map((it) => overlap(h, String(it.text)))), h).toBeGreaterThanOrEqual(0.99)
  })
})

describe('7. follow the request', () => {
  it('"my almost-quit moment" with no such moment on file: the moment is asked for, never another story in its place', () => {
    expect(requestMoment('the night I almost quit the shop')?.key).toBe('almost_quit')
    const items = [story('s1', 'I sold my first forty candles at a winter market in one afternoon.'), note('the night I almost quit the shop')]
    const p = planOf(items, 'the night I almost quit the shop')
    expect(p.momentMissing).toBeTruthy()
    const g = finalGapStep({ req: { note: 'the night I almost quit the shop', goal: 'educate', product: null }, knowledgeRows: [{ id: 's1', kind: 'experience', text: items[0]!.text }], savedRows: [], history: [], closedKeys: [], items, storyKinds: new Set(['experience']) })
    expect(g.plan.action).toBe('ask')
    if (g.plan.action === 'ask') expect(g.plan.questions[0]!.key).toMatch(/:moment:almost_quit$/)
  })
  it('she skips the moment question: Twin writes from her other stories, never stops for it (owner, 15 Dec)', () => {
    const texts = ['The first winter the shop sold almost nothing. I paid the rent on the shop from my savings three months in a row.', 'One night in the shop I counted forty unsold candles on the shelf and sat on the floor until the heater clicked off.', 'My sister came to the shop the next morning, poured the new batch with me, and we wrote a list of every market in the county.']
    const items = [...texts.map((t, k) => story(`s${k + 1}`, t)), note('the night I almost quit the shop')]
    const args = { req: { note: 'the night I almost quit the shop', goal: 'educate', product: null }, knowledgeRows: texts.map((t, k) => ({ id: `s${k + 1}`, kind: 'experience', text: t })), savedRows: [], history: [], closedKeys: [], items, storyKinds: new Set(['experience']) }
    const asked = finalGapStep(args)
    expect(asked.plan.action).toBe('ask')
    if (asked.plan.action === 'ask') expect(asked.plan.questions[0]!.skipNote?.writeAnyway).toBe('Write anyway')
    const skipped = finalGapStep({ ...args, skip: true })
    expect(skipped.plan.action).toBe('write')
  })
  it('her own almost-quit moment on file is the lead', () => {
    const items = [story('s1', 'I sold my first forty candles at a winter market in one afternoon.'), story('s2', 'After the third empty market in a row I almost quit, and I had the shop listing half deleted before my sister talked me out of it.'), note('the night I almost quit the shop')]
    const p = planOf(items, 'the night I almost quit the shop')
    expect(p.momentMissing ?? null).toBeNull()
    expect(p.beats.find((b) => b.role === 'lead')?.source).toBe('s2')
  })
  it('"copy the pacing of this video": the reference\'s moves go to the writer, never its facts', () => {
    const ref = { format: null, shape: 'story' as const, count: null, hookPromise: null, beats: ['a cold open on the result', 'one line of setup', 'the turn', 'the lesson in one line'] }
    const items = [...ORIGIN, note('copy the pacing of this video for how FlowDesk started')]
    const p = planOf(items, 'copy the pacing of this video for how FlowDesk started', { reference: ref })
    expect(p.pacing).toEqual(ref.beats)
    expect(renderBeatPlan(p)).toMatch(/PACING[^\n]*cold open on the result/)
  })
  it('a "conversations" goal ends on one question to the viewer, and only one', () => {
    const p = planOf([...ORIGIN, note('how FlowDesk started')], 'how FlowDesk started', { goal: 'conversations' })
    const last = p.beats[p.beats.length - 1]!
    expect(last.source).toBe(CONVERSATION_SOURCE)
    expect(last.text).toMatch(/\?$/)
    expect(p.beats.filter((b) => /\?\s*$/.test(b.text)).length).toBe(1)
  })
  it('"our launch" with no launch on file: the launch is asked for', () => {
    expect(requestMoment('how our launch went')?.key).toBe('launch')
    const items = [story('s1', 'I fixed the export bug live on a call while our first customer watched.'), note('how our launch went')]
    expect(planOf(items, 'how our launch went').momentMissing).toBeTruthy()
  })
  it('"Calm Cream launch" (her product named): sells the product as new, never asks for her launch-day story', () => {
    expect(requestMoment('Calm Cream launch', ['Calm Cream'])).toBeNull()
    expect(requestMoment('Calm Cream launch')?.key).toBe('launch')
    expect(requestMoment('how our launch went', ['Calm Cream'])?.key).toBe('launch')
    expect(requestMomentQuestion({ note: 'Calm Cream launch', product: { id: 'p1', name: 'Calm Cream' } } as never)).toBeNull()
  })
  it('a script built only from what fits is never thin-shipped: a thin plan reads as thin', () => {
    const items = [story('s1', 'I fixed the export bug live.'), note('the export bug')]
    const p = planOf(items, 'the export bug')
    expect(finalScriptThin(finished(p, items).map((line) => ({ line }))).thin).toBe(true)
  })
})
