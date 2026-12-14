// Owner, 8 Dec (revisions to PR #1423): fill before asking, check the plan (not the script), reference before the plan.
// Real fixtures only: the 93 requests of scripts/ops/fixtures/fictional-panel.json, through the offline simulator.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { referenceReadForPlan, fillPlan, buildBeatPlan, finalFloorWords, recentSaid, FINAL_MAX_QUESTIONS, type BeatPlan } from '../finalWriter'
import { simRequest, newState, type SimCreator, type SimRequest } from './finalSim'

type FxRequest = SimRequest & { id?: string; reference?: { structure?: unknown } }
type Fx = { creators: SimCreator[]; requests: FxRequest[] }
const PANEL = JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')) as Fx
const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const FLOOR = finalFloorWords(60)

/** Every creator's requests in order, each creator with her own history (as the panel runs). */
function runPanel(o: Parameters<typeof simRequest>[3] = {}) {
  const out: Array<{ r: FxRequest; res: ReturnType<typeof simRequest>; used3: string[]; leads3: Array<string | null> }> = []
  for (const c of PANEL.creators) {
    const st = newState()
    for (const r of PANEL.requests.filter((x) => x.creator === c.key)) {
      const used3 = st.scripts.slice(0, 3).flatMap((s) => s.lines)
      const leads3 = st.scripts.slice(0, 3).map((s) => s.lead)
      out.push({ r, res: simRequest(c, r, st, o), used3, leads3 })
    }
  }
  return out
}

describe('1. fill before asking: her own fitting lines go in before any question', () => {
  const runs = runPanel({ planCheck: { targetSeconds: 60 } })
  it('the 93 panel requests: first-round plan words before and after the fill (logged), never fewer after', () => {
    expect(runs).toHaveLength(93)
    const f = runs.map((x) => x.res.fill).filter((x): x is NonNullable<typeof x> => !!x)
    expect(f).toHaveLength(93)
    for (const x of f) expect(x.after).toBeGreaterThanOrEqual(x.before)
    const sum = (k: 'before' | 'after') => f.reduce((n, x) => n + x[k], 0)
    const med = (k: 'before' | 'after') => { const v = f.map((x) => x[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)] }
    const report = {
      requests: f.length, floor: FLOOR,
      before: { total: sum('before'), avg: Math.round(sum('before') / f.length), median: med('before'), under_floor: f.filter((x) => x.before < FLOOR).length },
      after: { total: sum('after'), avg: Math.round(sum('after') / f.length), median: med('after'), under_floor: f.filter((x) => x.after < FLOOR).length },
      requests_filled: f.filter((x) => x.added > 0).length, lines_added: f.reduce((n, x) => n + x.added, 0),
    }
    console.log('PLAN FILL (93 panel requests, first round)', JSON.stringify(report))
    // Owner, 10 Dec (rule 1): the budget is a ceiling only. Nothing is added to reach a floor; a short plan is asked about instead.
    expect(report.after.total).toBe(report.before.total)
    expect(report.lines_added).toBe(0)
  })
  it('a filled line is never one her last 3 scripts said, and never a story that led one of them', () => {
    for (const { res, used3, leads3 } of runs) {
      const said = recentSaid(used3)
      for (const b of res.plan?.beats ?? []) if (b.filled) {
        expect(said(b.text)).toBe(false)
        expect(leads3.includes(b.source)).toBe(false)
      }
    }
  })
  it('filled lines are ranked by fit to the request and are hers (from her items), placed before the product and the offer', () => {
    const r = PANEL.requests.find((x) => x.note === 'follow this mistakes list format for small shop support inboxes')!
    const c = PANEL.creators.find((x) => x.key === r.creator)!
    const st = newState()
    const res = simRequest(c, r, st, { skip: true })
    const plan = res.plan!
    const out = fillPlan({ ...plan, beats: plan.beats.slice(0, 1), words: plan.beats[0] ? plan.beats[0].text.split(/\s+/).length : 0 }, res.items, { note: r.note, floor: FLOOR, products: c.products.map((p) => ({ id: p.key, name: p.name })) })
    expect(out.added).toBeGreaterThan(0)
    for (const b of out.plan.beats.filter((x) => x.filled)) expect(res.items.some((it) => it.id === b.source)).toBe(true)
    const firstCta = out.plan.beats.findIndex((b) => b.role === 'cta')
    if (firstCta >= 0) expect(out.plan.beats.slice(firstCta + 1).some((b) => b.filled)).toBe(false)
    expect(out.plan.beats.map((b) => b.n)).toEqual(out.plan.beats.map((_, k) => k + 1))
  })
  it('at or over the floor, nothing is added', () => {
    const plan: BeatPlan = { beats: [{ n: 1, role: 'lead', source: 's', ref: 's', origin: 'her_story', text: 'x', must: true }], words: FLOOR, budget: { words: 140, min: 119, max: 154 }, lead: 's', support: null }
    expect(fillPlan(plan, [], { note: 'anything', floor: FLOOR }).added).toBe(0)
  })
})

describe('2. check the plan, not the script: ask before the writing call', () => {
  it('the 93 panel requests: with the plan check, the safety-net after-check asks less, and never more than 3 questions', () => {
    const after = runPanel({ afterCheck: { targetSeconds: 60 } })
    const both = runPanel({ afterCheck: { targetSeconds: 60 }, planCheck: { targetSeconds: 60 } })
    const n = (rs: typeof after) => rs.reduce((k, x) => k + x.res.asked.filter((a) => a.after_check).length, 0)
    const planAsks = both.reduce((k, x) => k + (x.res.plan_checks?.length ?? 0), 0)
    console.log('PLAN CHECK (93 panel requests)', JSON.stringify({ after_check_asks_script_only: n(after), plan_check_asks: planAsks, after_check_asks_with_plan_check: n(both) }))
    expect(planAsks).toBeGreaterThan(0)
    expect(n(both)).toBeLessThan(n(after))
    for (const x of both) expect(x.res.asked.length).toBeLessThanOrEqual(FINAL_MAX_QUESTIONS)
  })
  it('a question from the plan check costs no writing call: wasted (asked-after-writing) calls drop', () => {
    const wasted = (o: Parameters<typeof simRequest>[3]) => {
      let calls = 0
      const voice = (p: BeatPlan) => { calls++; return p.beats.map((b) => ({ section: 'Body', line: b.text, source_ids: [b.source] })) }
      const rs = runPanel({ ...o, voice })
      // Every writing call that did not ship a script was a paid call followed by a refund.
      return calls - rs.filter((x) => x.res.result === 'script').length
    }
    const scriptOnly = wasted({ afterCheck: { targetSeconds: 60 } })
    const planFirst = wasted({ afterCheck: { targetSeconds: 60 }, planCheck: { targetSeconds: 60 } })
    console.log('PAID-THEN-REFUNDED WRITING CALLS (93 panel requests)', JSON.stringify({ script_check_only: scriptOnly, plan_check_first: planFirst }))
    expect(planFirst).toBeLessThan(scriptOnly)
  })
  it('edge: the plan step gets the floor, her last 3 scripts and the reference, and returns its question before spend_credits', () => {
    expect(EDGE).toContain("reference: fwReference, floor: fwFloorG, usedLately: fwRecentLines3, leads3: fwLeads3, questionsStep: flowStepOf(body as { flow_step?: unknown; angle?: unknown }) === 'questions', herCta, hasCtas: herCtas.length > 0 })")
    const gap = EDGE.indexOf('reference: fwReference, floor: fwFloorG')
    const ask = EDGE.indexOf("if (d.action === 'ask') {")
    const spend = EDGE.indexOf("admin.rpc('spend_credits'")
    expect(gap).toBeGreaterThan(0)
    expect(ask).toBeGreaterThan(gap)
    expect(spend).toBeGreaterThan(ask)
    // The after-check stays, as a safety net only.
    expect(EDGE).toContain("event: 'final_after_check_ask', where: 'safety_net'")
  })
})

describe('3. reference before the plan: the plan follows the reference format', () => {
  const r = PANEL.requests.find((x) => x.note === 'follow this mistakes list format for small shop support inboxes')!
  const c = PANEL.creators.find((x) => x.key === r.creator)!
  it('the reference read of a mistakes list: format, list shape, count and hook promise', () => {
    const rr = referenceReadForPlan(r.reference!.structure, r.note)!
    expect(rr.format).toBe('mistakes')
    expect(rr.shape).toBe('list')
    expect(rr.count).toBe(3)
    expect(rr.hookPromise).toBe('You are making three mistakes with your inbox.')
    expect(rr.beats.length).toBeGreaterThanOrEqual(4)
    expect(referenceReadForPlan(null, '')).toBeNull()
  })
  it('a mistakes-list reference produces a list-shaped plan: her mistake lines first, numbered in order', () => {
    const res = simRequest(c, r, newState(), { skip: true })
    const plan0 = res.plan!
    const rr = referenceReadForPlan(r.reference!.structure, r.note)
    const sel = { lead: plan0.lead, support: plan0.support, link: null, others: [] }
    const opts = { sel, note: r.note, budget: { words: 140, min: 119, max: 154 }, products: c.products.map((p) => ({ id: p.key, name: p.name })) }
    const without = buildBeatPlan(res.items, opts)
    const withRef = buildBeatPlan(res.items, { ...opts, reference: rr })
    expect(without.shape).toBeUndefined()
    expect(withRef.shape).toBe('list')
    expect(withRef.hookPromise).toBe('You are making three mistakes with your inbox.')
    const items = withRef.beats.filter((b) => b.item)
    expect(items.length).toBeGreaterThanOrEqual(2)
    // The list is the plan's spine: her list's own first sentence opens it, then its items, numbered 1..k in a row, before her story.
    expect(withRef.beats[0]!.text).toBe('The mistakes I see in small shop support inboxes.')
    expect(withRef.beats.slice(1, 1 + items.length).map((b) => b.item)).toEqual(items.map((_, k) => k + 1))
    const firstStory = withRef.beats.findIndex((b) => b.role === 'lead' || b.role === 'support')
    expect(firstStory).toBeGreaterThan(items.length)
    // Every item is her own words, split only at her full stops.
    for (const b of items) expect(res.items.find((it) => it.id === b.source)?.text).toContain(b.text.replace(/\.$/, ''))
    // Without the reference, the same material is the story-first plan.
    expect(['lead', 'support']).toContain(without.beats[0]!.role)
  })
  it('edge: the reference read is loaded before the plan is built', () => {
    const load = EDGE.indexOf('fwReference = referenceReadForPlan(')
    const plan = EDGE.indexOf('let gs = finalGapStep(')
    expect(load).toBeGreaterThan(0)
    expect(plan).toBeGreaterThan(load)
    expect(EDGE).toContain('buildBeatPlan(foItems, { format: fwFormat, reference: fwReference,')
  })
})
