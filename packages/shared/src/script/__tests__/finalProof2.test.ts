// final-proof-2 (30 Nov): all four bars passed; these are the defects found
// while reading the 10 shipped scripts and the 2 stops.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { quietLoomWithoutStories } from './panelNoStory'
import { writerItems, type WriterItem } from '../factsOnly'
import { buildLedger } from '../inventionGate'
import { STORY_KINDS } from '../storyRotation'
import { buildBeatPlan, checkAgainstPlan, cleanHerText, selectStories, storyRowsOf, finalGapStep, finalNextSteps, FINAL_ENOUGH_WORDS } from '../finalWriter'

const FIX = quietLoomWithoutStories(JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8'))) as { creators: Array<{ key: string; stories: Array<{ kind: string; text: string }>; products: Array<{ key: string; name: string; offer?: string; facts: Array<{ field: string; value: string }> }> }>; requests: Array<{ creator: string; note: string; product?: string; goal: string }> }
const STANDARD = { words: 140, min: 119, max: 154 }
function world(n: number, extraRows: Array<{ id: string; kind: string; text: string }> = []) {
  const req = FIX.requests[n]!
  const c = FIX.creators.find((x) => x.key === req.creator)!
  const rows = [...c.stories.map((s, i) => ({ id: `${c.key}-s${i}`, kind: s.kind, text: s.text })), ...extraRows]
  const products = c.products.map((p) => ({ id: p.key, name: p.name, offer: p.offer ?? '', knowledge: p.facts.map((f) => ({ field: f.field, value: f.value })) }))
  const product = req.product ? { id: req.product, name: c.products.find((p) => p.key === req.product)!.name } : null
  const ledger = buildLedger({ knowledge: rows, answers: {}, note: req.note, products, targetProductId: product?.id ?? null, offer: product ? c.products.find((p) => p.key === req.product)!.offer ?? '' : '', now: Date.now() } as never)
  const items = writerItems(ledger)
  const storyRows = storyRowsOf(rows, STORY_KINDS)
  return { req, c, rows, items, ledger, storyRows, product, fo: { note: req.note, goal: req.goal, product } }
}
const said = (r: { beats: Array<{ line?: unknown }> }) => r.beats.map((b) => String(b.line ?? '')).join(' ')

describe('1. cleaning her text', () => {
  it('request 8: "kept, like, answering" joins; "fed up, like, really fed up" keeps its comma', () => {
    const t = cleanHerText('So yeah, um, FlowDesk started because me and my partner kept, like, answering the same customer email twice, and it was one winter, well, most of a winter, and I just built the thing.')
    expect(t).toContain('my partner kept answering the same customer email twice')
    expect(t).not.toMatch(/kept,/)
    expect(cleanHerText('Um, honestly, kind of fed up, like, really fed up.')).toBe('Honestly, kind of fed up, really fed up.')
    expect(cleanHerText('it turned out it was, like, a typo')).toBe('It turned out it was a typo')
  })
  it('request 18: a second "mind you" goes and the sentence still reads', () => {
    const w = world(18)
    const sel = selectStories(w.storyRows, w.req.note, {})
    const plan = buildBeatPlan(w.items, { sel, note: w.req.note, budget: STANDARD })
    const text = plan.beats.map((b) => b.text).join(' ')
    expect(text.match(/mind you/gi)?.length ?? 0).toBeLessThanOrEqual(1)
    expect(text).not.toMatch(/is honest it shows/)
    if (/bare clay foot/.test(text)) expect(text).toMatch(/I think a bare clay foot is honest, (?:mind you, )?it shows what the mug is made of\./)
    // The check's own clean-up does not undo it.
    const r = checkAgainstPlan(plan.beats.map((b) => ({ section: 'Story', line: b.text })), plan, w.items, {})
    expect(said(r)).not.toMatch(/is honest it shows/)
  })
  it('requests 8 and 29: a fragment with no planned beat ("Replies drafted.", "Soft grey.") is not a line', () => {
    const w = world(29)
    const plan = buildBeatPlan(w.items, { sel: { lead: null, support: null, link: null, others: [] }, note: w.req.note, product: w.product, budget: STANDARD, productFactsOnly: true })
    const r = checkAgainstPlan([...plan.beats.map((b) => ({ section: 'Story', line: b.text })), { section: 'Story', line: 'Soft grey.' }, { section: 'Close', line: 'Replies drafted.' }], plan, w.items, { targetProductId: 'scarf', products: [{ id: 'scarf', name: 'Harbor Fog Scarf' }] })
    expect(said(r)).not.toMatch(/Soft grey\.|Replies drafted\./)
  })
})

describe('2. rotation at the story choice', () => {
  it('the repeat of request 6 leads with the other throw-out story, though both were told the first time', () => {
    const w = world(6)
    const first = selectStories(w.storyRows, w.req.note, {})
    expect(first.lead).not.toBeNull()
    expect(first.support).not.toBeNull()
    // After the first script both stories count as used once (lead and support), as the spend ledger records them.
    const recent = new Map([[first.lead!, 1], [first.support!, 1]])
    // Old behaviour, the defect: with use alone, the same story leads again.
    expect(selectStories(w.storyRows, w.req.note, { recent }).lead).toBe(first.lead)
    // With the record of what LED, the other fitting story leads.
    const again = selectStories(w.storyRows, w.req.note, { recent, recentLeads: new Map([[first.lead!, 1]]) })
    expect(again.lead).toBe(first.support)
    expect(again.lead).not.toBe(first.lead)
  })
  it('no other fitting story: the same story still leads (a named story never goes missing)', () => {
    const w = world(10)
    const first = selectStories(w.storyRows.filter((r) => /first paying customer found a bug in the first hour/.test(r.text)), w.req.note, {})
    const again = selectStories(w.storyRows.filter((r) => /first paying customer found a bug in the first hour/.test(r.text)), w.req.note, { recentLeads: new Map([[first.lead!, 2]]) })
    expect(again.lead).toBe(first.lead)
  })
  it('through the edge step: the third telling alternates back', () => {
    const w = world(6)
    const step = (recentLeads: Map<string, number>) => finalGapStep({ req: w.fo, knowledgeRows: w.rows.map((r) => ({ ...r, basis: 'stated' })), savedRows: [], history: [], closedKeys: [], items: w.items, ledger: w.ledger, storyKinds: STORY_KINDS, recentLeads, skip: true })
    const a = step(new Map()).sel.lead!
    const b = step(new Map([[a, 1]])).sel.lead!
    expect(b).not.toBe(a)
    // Both have led once: the tie falls back to fit, never to "no story".
    expect(step(new Map([[a, 1], [b, 1]])).sel.lead).not.toBeNull()
  })
})

describe('3. never ask a question that cannot change the outcome', () => {
  const SCARF = { id: 'saved-story', kind: 'experience', text: 'The first scarf took a whole winter. I unpicked it twice. Slowly, it came right.' }
  // Owner, 4 Dec (fix 2): under 26 planned words means ASK, not stop. After the questions are used, her true lines are written with a note.
  it('Quiet Loom repeat: her 15-word story is on file; she is asked for more of it, and never the question she already answered', () => {
    const w = world(28, [SCARF])
    const base = { req: w.fo, knowledgeRows: w.rows.map((r) => ({ ...r, basis: 'stated' })), savedRows: [{ id: SCARF.id, text: SCARF.text, source_ref: 'asked:mn:fo:story:started-weaving' }], history: [], closedKeys: ['mn:fo:story:started-weaving'], items: w.items, ledger: w.ledger, storyKinds: STORY_KINDS }
    const g = finalGapStep(base)
    expect(g.sel.lead).toBe(SCARF.id)
    expect(g.planWords).toBeLessThan(26)
    expect(g.plan.action).toBe('ask')
    if (g.plan.action === 'ask') for (const q of g.plan.questions) expect(q.key).not.toBe('mn:fo:story:started-weaving')
    // Owner, 10 Dec (rule 3): thin = ask, never write. Skipped and still under the bar, nothing short ships: the stop names what is missing.
    const used = finalGapStep({ ...base, askedHere: 3 })
    expect(used.plan.action).toBe('stop')
    expect((used.plan as { missing?: string[] }).missing?.length ?? 0).toBeGreaterThan(0)
    const steps = finalNextSteps(w.fo, g.lead, w.items, g.planWords)
    expect(steps[0]!.suggestion).toContain('Your story "The first scarf took a whole winter')
    for (const s of steps) expect(s.where.path).toMatch(/^\//)
  })
  it('a story-fit request with enough material is written with no question (the tiers)', () => {
    for (const n of [5, 6, 8, 10, 16, 18]) {
      const w = world(n)
      const g = finalGapStep({ req: w.fo, knowledgeRows: w.rows.map((r) => ({ ...r, basis: 'stated' })), savedRows: w.rows.map((r) => ({ id: r.id, text: r.text, source_ref: null })), history: [], closedKeys: [], items: w.items, ledger: w.ledger, storyKinds: STORY_KINDS })
      if (g.planWords >= FINAL_ENOUGH_WORDS && !g.gap) expect(g.plan.action, `request ${n}`).toBe('write')
      else expect(g.plan.action, `request ${n}`).toBe('ask')
    }
  })
  it('no story on file at all: the one first-story question is still asked (a real story can be long enough)', () => {
    const w = world(28)
    const g = finalGapStep({ req: w.fo, knowledgeRows: [], savedRows: [], history: [], closedKeys: [], items: w.items, ledger: w.ledger, storyKinds: STORY_KINDS })
    expect(g.plan).toMatchObject({ action: 'ask', tier: 'first_story' })
  })
  it('next steps with no story name the request, never a generic "add more"', () => {
    const w = world(28)
    const steps = finalNextSteps(w.fo, null, w.items)
    expect(steps[0]!.suggestion).toContain('how I started weaving')
    expect(steps.length).toBeGreaterThan(1)
  })
})
