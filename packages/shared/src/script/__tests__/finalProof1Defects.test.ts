// final-proof-1 (30 Nov): the lines below SHIPPED. Each test replays the
// request's material and the shipped line through the single check and
// asserts the line does not survive and her real sentence is there instead.
// (Each of these fails on the check as merged in #1383.)
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import type { WriterItem } from '../factsOnly'
import { buildBeatPlan, checkAgainstPlan, selectStories, storyLikeText, sayableProductFact, cleanHerText, addedToBeat } from '../finalWriter'
import { itemsFor } from './finalCheckCompare2.test'

type Creator = Parameters<typeof itemsFor>[0]
const panel = JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')) as { creators: Creator[] }
const STANDARD = { words: 140, min: 119, max: 154 }
function world(creator: string, target: string | null, note: string, extra: WriterItem[] = [], storyOfExtra: Array<[string, string]> = [], answerIds: string[] = extra.map((e) => e.id)) {
  const c = panel.creators.find((x) => x.key === creator)!
  // As in the run: the onboarding answers are not on file for these accounts.
  const items = [...itemsFor({ ...c, answers: {} }, target, note), ...extra]
  const stories = items.filter((it) => it.layer === 'fact' && it.id !== 'note' && !extra.includes(it) && (it.origin === 'her_story' || (it.origin === 'her_fact' && storyLikeText(it.text))))
  const product = target ? { id: target, name: (c.products ?? []).find((p) => p.key === target)!.name } : null
  const sel = selectStories(stories.map((s) => ({ id: s.id, text: s.text })), note, { product })
  const storyOf = new Map<string, string>([...stories.filter((s) => s.origin !== 'her_story').map((s) => [s.id, s.id] as [string, string]), ...storyOfExtra])
  // `productNames` is what the merged code used for its no-product filler; the option is gone and is ignored now.
  const legacy = { productNames: new Map((c.products ?? []).map((p) => [p.key, p.name])) } as object
  const plan = buildBeatPlan(items, { sel, note, product, budget: STANDARD, storyOf, answerIds, ...legacy })
  const products = (c.products ?? []).map((p) => ({ id: p.key, name: p.name }))
  const check = (lines: string[]) => checkAgainstPlan(lines.map((line, i) => ({ section: i === 0 ? 'Hook' : 'Body', line })), plan, items, { targetProductId: target, products })
  return { items, sel, plan, check, stories }
}
const said = (r: { beats: Array<{ line?: unknown }> }) => r.beats.map((b) => String(b.line ?? '')).join(' ')

describe('final-proof-1 defects', () => {
  it('request 4: advice she never gave, and "synthetic" / "concentrated" added to her label rule', () => {
    const w = world('glow-lab', null, 'why fragrance-free matters for sensitive skin')
    const r = w.check([
      'I think fragrance is in most skincare for the shopper, not for the skin.',
      'The first rule is scanning past synthetic fragrance and parfum.',
      'The second rule is checking for concentrated essential oils. A short ingredient list is kinder to sensitive skin than a long one full of extracts.',
      'If the skin shows redness, you protect your barrier before damage occurs.',
    ])
    expect(said(r)).not.toMatch(/barrier|damage occurs|synthetic|concentrated/)
    expect(said(r)).toContain('When I read a label, I look for fragrance, parfum and essential oils first')
  })
  it('request 6: "Calm formulation requires patience." is nobody\'s line', () => {
    const w = world('glow-lab', null, 'the batch I had to throw out')
    const r = w.check(['My first batch separated in the jar overnight.', 'Calm formulation requires patience.'])
    expect(said(r)).not.toMatch(/requires patience/)
    // It was traced to a Calm Cream fact that should never have been in a no-product script.
    expect(w.plan.beats.some((b) => b.role === 'product')).toBe(false)
  })
  it('request 10: a time she retracted is not hers ("first hour, no wait, first forty minutes")', () => {
    // FlowDesk tells this story twice. Against the telling she corrected, "the first hour" is an added time.
    const told = cleanHerText('Our first paying customer, um, she found a bug in like the first hour, no wait, first forty minutes, and I fixed it on a call with her just, like, watching me type, which was terrifying.')
    expect(told).toContain('first forty minutes')
    expect(addedToBeat('Our first paying customer found a bug in the very first hour.', [told]).quantities).toContain('hour')
    expect(addedToBeat('She found a bug in the first forty minutes.', [told])).toEqual({ words: [], quantities: [], numbers: [] })
    expect(addedToBeat('It took months to finish.', ['The first scarf took a whole winter.']).quantities).toContain('month')
  })
  it('request 10: an answer given about another story is never spoken in this one', () => {
    // The feeling she gave for the "same email twice" story, saved on file and bound to that story.
    const other = 'OTHER-STORY'
    const saved: WriterItem = { ref: 'F90', id: 'saved-row-1', origin: 'her_fact', layer: 'fact', text: 'Honestly, I was fed up with every repeat email from a paying customer.' }
    const w = world('flowdesk', null, 'our first paying customer found a bug', [saved], [['saved-row-1', other]], [])
    expect(w.plan.beats.some((b) => b.source === 'saved-row-1')).toBe(false)
    const r = w.check(['Our first paying customer found a bug.', 'Honestly, I was kind of fed up, like.'])
    expect(said(r)).not.toMatch(/fed up/)
  })
  it('request 10: the same saved answer IS spoken when the script tells its own story', () => {
    const w0 = world('flowdesk', null, 'our first paying customer found a bug')
    const lead = w0.sel.lead!
    const saved: WriterItem = { ref: 'F90', id: 'saved-row-1', origin: 'her_fact', layer: 'fact', text: 'First week after launch.' }
    const w = world('flowdesk', null, 'our first paying customer found a bug', [saved], [['saved-row-1', lead]], [])
    expect(w.plan.beats.find((b) => b.source === 'saved-row-1')).toMatchObject({ role: 'answer', must: true, story: lead })
  })
  it('request 28: invented weaving lines go, and "The first scarf took a whole winter." is put back', () => {
    const ans: WriterItem = { ref: 'A1', id: 'answer:mn:fo:story:started-weaving', origin: 'her_answer', layer: 'fact', text: 'The first scarf took a whole winter. I unpicked it twice. Slowly, it came right.' }
    const w = world('quiet-loom', null, 'how I started weaving', [ans])
    const r = w.check(['I unpicked it twice.', 'Every single row took hours to reverse.', 'Slowly, the rhythm changed. The wool begins to settle where it belongs.', 'Have you ever had to restart a project from scratch just to make it right?'])
    expect(said(r)).not.toMatch(/hours to reverse|rhythm changed|settle where it belongs/)
    expect(said(r)).toContain('The first scarf took a whole winter.')
    expect(said(r)).toContain('I unpicked it twice.')
    expect(said(r)).toContain('Slowly, it came right.')
  })
  it('request 1028: "a whole winter" is not "months"; a product fact is not turned into "I weave…"', () => {
    const ans: WriterItem = { ref: 'A1', id: 'answer:mn:fo:story:started-weaving', origin: 'her_answer', layer: 'fact', text: 'The first scarf took a whole winter. I unpicked it twice. Slowly, it came right.' }
    const w = world('quiet-loom', null, 'how I started weaving', [ans])
    const r = w.check(['The first scarf took a whole winter.', 'It took months to finish.', 'I weave on a floor loom.'])
    expect(said(r)).not.toMatch(/months|I weave on a floor loom/)
  })
  it('request 18: no product picked, so no product facts are planned as filler', () => {
    const w = world('clay-kiln', null, 'my first kiln load')
    expect(w.plan.beats.some((b) => b.role === 'product')).toBe(false)
  })
  it('request 5: "completely fragrance free" adds a degree she did not state', () => {
    const w = world('glow-lab', 'calm-cream', 'Calm Cream launch')
    const r = w.check(['Calm Cream is completely fragrance free, formulated without essential oils.'])
    expect(said(r)).not.toMatch(/completely/)
  })
  it('request 8: "FlowDesk is A shared inbox" capital, and a dangling "like"', () => {
    expect(sayableProductFact('A shared inbox that turns each email into a card on a board', 'FlowDesk', 'includes')).toBe('FlowDesk is a shared inbox that turns each email into a card on a board.')
    expect(sayableProductFact('SMS and email in one place', 'FlowDesk', 'includes')).toMatch(/SMS and email/)
    expect(cleanHerText('Um, honestly, kind of fed up, like')).toBe('Honestly, kind of fed up')
  })
  it('a passed line covers a beat only when it really says it', () => {
    const w = world('glow-lab', null, 'the batch I had to throw out')
    const lead = w.plan.beats.filter((b) => b.role === 'lead')
    // Two of her words, nothing more: not the beat.
    const r = w.check(['My first batch.'])
    for (const b of lead) expect(said(r)).toContain(b.text)
  })
})
