// THE FINAL WRITER, part 2: her text cleaned, the beat plan, the single check.
// The 12 compare-2 defects (lines that SHIPPED on 23 Nov) are replayed through
// the single check, and the proof-4 defects (advice derived from a story, an
// orphan "Third,", transcript filler, a bare price line) each have a test.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { scriptThin, type WriterItem } from '../factsOnly'
import { buildBeatPlan, renderBeatPlan, checkAgainstPlan, cleanHerText, sayableProductFact, selectStories, storyLikeText } from '../finalWriter'
import { itemsFor } from './finalCheckCompare2.test'

type Creator = Parameters<typeof itemsFor>[0]
const panel = JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')) as { creators: Creator[]; requests: Array<{ creator: string; note: string; product?: string }> }
const shipped = JSON.parse(readFileSync(new URL('./fixtures/compare2-shipped.json', import.meta.url), 'utf8')) as Array<{ n: number; c: string; p: string | null; note: string; s: string }>
const BUDGET = { words: 140, min: 119, max: 154 }
const SPRINT = { words: 70, min: 60, max: 77 }

function world(creator: string, target: string | null, note: string, extra: WriterItem[] = [], budget = BUDGET) {
  const c = panel.creators.find((x) => x.key === creator)!
  const items = [...itemsFor(c, target, note), ...extra]
  const stories = items.filter((it) => it.layer === 'fact' && !it.profile && it.id !== 'note' && (it.origin === 'her_story' || (it.origin === 'her_fact' && storyLikeText(it.text))))
  const product = target ? { id: target, name: (c.products ?? []).find((p) => p.key === target)!.name } : null
  const sel = selectStories(stories.map((s) => ({ id: s.id, text: s.text })), note, { product })
  const storyOf = new Map(stories.filter((s) => s.origin !== 'her_story').map((s) => [s.id, s.id]))
  const answerIds = extra.map((e) => e.id)
  const plan = buildBeatPlan(items, { sel, note, product, budget, storyOf, answerIds })
  const products = (c.products ?? []).map((p) => ({ id: p.key, name: p.name }))
  const check = (beats: Array<{ section?: string; line: string; source_ids?: string[] }>) => checkAgainstPlan(beats, plan, items, { targetProductId: target, products })
  return { items, sel, plan, check, products }
}
function replay(n: number) {
  const row = shipped.find((r) => r.n === n)!
  const w = world(row.c, row.p, row.note)
  const beats = row.s.split('\n').map((l, i, a) => ({ section: i === 0 ? 'Hook' : i === a.length - 1 ? 'CTA' : 'Body', line: l.replace(/^\d+\.\s*/, '') }))
  return { ...w.check(beats), plan: w.plan }
}
const text = (n: number) => replay(n).beats.map((b) => String(b.line ?? '')).join(' ')

describe('her text, cleaned', () => {
  it('transcript filler and self-corrections go; her words stay (FlowDesk, proof-4)', () => {
    const t = cleanHerText('Our first paying customer, um, she found a bug in like the first hour, no wait, first forty minutes, and I fixed it on a call with her just, like, watching me type, which was terrifying.')
    expect(t).toBe('Our first paying customer, she found a bug in the first forty minutes, and I fixed it on a call with her just watching me type, which was terrifying.')
  })
  it('a leading "Look." goes; a clean line is unchanged', () => {
    expect(cleanHerText('Look. Annoyed. Then stubborn.')).toBe('Annoyed. Then stubborn.')
    const clean = 'My first kiln load came out with every mug glued to the shelf because I glazed the bottoms.'
    expect(cleanHerText(clean)).toBe(clean)
  })
  it('a bare product value becomes a line that can be said', () => {
    expect(sayableProductFact('$28 for a 50 ml jar', 'Calm Cream', 'price')).toBe('Calm Cream is $28 for a 50 ml jar.')
    expect(sayableProductFact('50 ml glass jar', 'Calm Cream', 'size')).toBe('Calm Cream comes in a 50 ml glass jar.')
    expect(sayableProductFact('Hand-woven from undyed wool', 'Harbor Fog Scarf', 'includes')).toBe('Harbor Fog Scarf is hand-woven from undyed wool.')
  })
})

describe('the beat plan', () => {
  it('request 6 (the batch I had to throw out): lead story, her answer with it, the linked support, then fitting facts', () => {
    const w = world('glow-lab', null, 'the batch I had to throw out', [{ ref: 'A99', id: 'answer:mn:fo:piece:LEAD:feeling', origin: 'her_answer', layer: 'fact', text: 'Honestly, I was crushed every time a jar split.' }])
    // the answer is for the lead story
    const lead = w.sel.lead!
    const w2 = world('glow-lab', null, 'the batch I had to throw out', [{ ref: 'A99', id: `answer:mn:fo:piece:${lead}:feeling`, origin: 'her_answer', layer: 'fact', text: 'Honestly, I was crushed every time a jar split.' }])
    const roles = w2.plan.beats.map((b) => b.role)
    expect(roles[0]).toBe('lead')
    expect(roles).toContain('answer')
    expect(roles).toContain('support')
    expect(roles.indexOf('answer')).toBeLessThan(roles.indexOf('support'))
    expect(w2.plan.beats.filter((b) => b.must).every((b) => b.role === 'lead' || b.role === 'answer')).toBe(true)
    // one tic at most
    expect(w2.plan.beats.filter((b) => /^In my experience,/i.test(b.text)).length).toBeLessThanOrEqual(1)
    // no story outside lead and support
    const allowed = new Set([w2.sel.lead, w2.sel.support])
    for (const b of w2.plan.beats) if (b.origin === 'her_story') expect(allowed.has(b.source)).toBe(true)
  })
  it('a product request plans the product\'s own facts as full lines and ends on the offer; never another product', () => {
    const w = world('glow-lab', 'calm-cream', 'Calm Cream launch', [], SPRINT)
    expect(w.plan.beats.at(-1)!.role).toBe('cta')
    expect(w.plan.beats.some((b) => b.role === 'product' && /^Calm Cream /.test(b.text))).toBe(true)
    expect(w.plan.beats.some((b) => /Melt Balm|90 g tin/.test(b.text))).toBe(false)
    expect(renderBeatPlan(w.plan)).toContain('End on the call to action on file, word for word')
  })
  it('the plan stays inside the word budget and says how long to write', () => {
    for (const r of [4, 5, 6, 8, 10, 16, 18, 40]) {
      const q = panel.requests[r]!
      const w = world(q.creator, q.product ?? null, q.note)
      expect(w.plan.words, `request ${r}`).toBeLessThanOrEqual(BUDGET.max + 45)
      // One rule set (C16, 14 Dec): the live wide plan's soft range, a ceiling reached only with the same thread.
      expect(renderBeatPlan(w.plan)).toMatch(/LENGTH: about \d+-\d+ spoken words, never more than \d+/)
      expect(renderBeatPlan(w.plan)).toMatch(/never with craft lines and never with a second unrelated story/i)
    }
  })
  it('no story on file, question skipped: product facts and the offer only', () => {
    const c = panel.creators.find((x) => x.key === 'quiet-loom')!
    const items = itemsFor(c, 'scarf', 'how a Harbor Fog Scarf gets made')
    const plan = buildBeatPlan(items, { sel: { lead: null, support: null, link: null, others: [] }, note: 'how a Harbor Fog Scarf gets made', product: { id: 'scarf', name: 'Harbor Fog Scarf' }, budget: SPRINT, productFactsOnly: true })
    expect(plan.beats.length).toBeGreaterThan(1)
    expect(plan.beats.every((b) => b.role === 'product' || b.role === 'cta')).toBe(true)
  })
})

describe('the single check', () => {
  const w = world('glow-lab', null, 'the batch I had to throw out')
  const leadText = w.plan.beats.filter((b) => b.role === 'lead').map((b) => b.text).join(' ')
  it('a retelling in her own words is kept as written; one that brings new words is replaced by her sentence', () => {
    // Her whole sentence, reordered and reconnected with her own words only.
    const hers = /forty jars/.test(leadText) ? 'I threw out forty jars before I got the emulsion right, because my first batch separated in the jar overnight.' : 'The batch I threw out taught me more than any good one, so now I write the temperature of every step in a notebook beside the stove.'
    expect(w.check([{ section: 'Hook', line: hers }]).record.lines[0]).toMatchObject({ kept: true })
    expect(['voiced', 'her_words']).toContain(w.check([{ section: 'Hook', line: hers }]).record.lines[0]!.why)
    const loose = /forty jars/.test(leadText) ? 'So I ended up binning forty jars before the emulsion finally behaved.' : 'That ruined batch taught me more than any perfect batch ever did.'
    const r = w.check([{ section: 'Hook', line: loose }])
    expect(r.record.lines[0]!.kept).toBe(false)
    expect(r.beats.map((b) => String(b.line)).join(' ')).not.toMatch(/binning|behaved|ruined|perfect/)
  })
  it('advice derived from a story is replaced by her own words (Glow Lab 4, proof-4 hook)', () => {
    const w4 = world('glow-lab', null, 'why fragrance-free matters for sensitive skin')
    const r = w4.check([{ section: 'Hook', line: 'Stop applying new moisturizers before patch testing on your inner arm.' }, { section: 'Body', line: 'Third, I always patch-test on the inner arm for three days to monitor any redness before applying it.' }])
    const said = r.beats.map((b) => String(b.line)).join(' ')
    expect(said).not.toMatch(/Stop applying/)
    expect(said).not.toMatch(/^Third,|\bThird, I always/)
  })
  it('a new number, a feeling from another story, or an invented detail never ships', () => {
    const r = w.check([
      { section: 'Hook', line: 'I threw out ninety jars that month.' },
      { section: 'Body', line: 'I was terrified when the batch separated overnight.' },
      { section: 'Body', line: 'The supplier had sent me the wrong emulsifier and my landlord complained about the smell.' },
    ])
    const said = r.beats.map((b) => String(b.line)).join(' ')
    expect(said).not.toMatch(/ninety|terrified|supplier|landlord/)
  })
  it('the script is never thinner than the plan\'s lead story: a lost beat is put back, and her answer is always in', () => {
    const lead = w.sel.lead!
    const wa = world('glow-lab', null, 'the batch I had to throw out', [{ ref: 'A99', id: `answer:mn:fo:piece:${lead}:feeling`, origin: 'her_answer', layer: 'fact', text: 'Honestly, I was crushed every time a jar split.' }])
    const r = wa.check([{ section: 'Hook', line: 'Here is a story about my kitchen.' }])
    const said = r.beats.map((b) => String(b.line)).join(' ')
    for (const b of wa.plan.beats.filter((x) => x.must)) expect(said).toContain(b.text)
    expect(said).toContain('I was crushed every time a jar split.')
    expect(r.record.restored).toBeGreaterThan(0)
  })
  it('under the budget, nothing is added to reach a length: the budget is a ceiling only (owner, 10 Dec rule 1)', () => {
    const r = w.check(w.plan.beats.filter((b) => b.role === 'lead').map((b) => ({ section: 'Story', line: b.text, source_ids: [b.ref] })))
    expect(r.record.lengthened).toBe(0)
    const planTexts = new Set(w.plan.beats.map((b) => b.text))
    for (const l of r.record.lines.filter((x) => x.why === 'lengthened')) expect(planTexts.has(l.line)).toBe(true)
  })
  it('every kept line names its source (or is a CTA, a viewer question or a connecting line)', () => {
    const r = w.check([...w.plan.beats.map((b) => ({ section: 'Story', line: b.text })), { section: 'CTA', line: 'Tell me in the comments.' }])
    for (const l of r.record.lines.filter((x) => x.kept)) expect(l.source !== null || ['cta_on_file', 'viewer_question', 'connecting'].includes(l.why)).toBe(true)
  })
  it('a line from a story outside the plan is cut, even when she has that story on file', () => {
    const r = w.check([{ section: 'Body', line: 'A customer emailed me a photo of her empty jar with a note that said she finally found one that does not sting.' }])
    const others = new Set(w.sel.others)
    const kept = r.record.lines.filter((x) => x.kept && x.source && others.has(x.source))
    expect(kept).toHaveLength(0)
  })
})

describe('the 12 compare-2 defects, replayed through the single check', () => {
  it('S-4126D9: invented sample reply', () => expect(text(71)).not.toMatch(/Thanks for checking in|order is on the way/))
  it('S-0AA5A8: invented "DM me"', () => expect(text(49)).not.toMatch(/DM me/))
  it('S-339D5F: invented process (Quiet Loom, scarf)', () => expect(text(29)).not.toMatch(/One wrong thread ruins everything|Tension must stay balanced|I pull the weft/))
  it('S-20D4B5: invented process (Quiet Loom, how I started)', () => expect(text(28)).not.toMatch(/This is how the weaving works|Pulling the thread through/))
  it('S-F72D0F: invented advice', () => expect(text(40)).not.toMatch(/reveal how your barrier responds/))
  it('S-AEF883: a thin script is thin or completed from her own words, never padded', () => {
    const r = replay(48)
    const planTexts = r.plan.beats.map((b) => b.text)
    for (const l of r.record.lines.filter((x) => x.why === 'restored' || x.why === 'lengthened')) expect(planTexts).toContain(l.line)
    expect(scriptThin(r.beats).thin || r.record.words >= 40).toBe(true)
  })
  it('S-85B1C6: profile line (paraphrased)', () => expect(text(56)).not.toMatch(/small skincare maker/))
  it('S-C955A7: profile line', () => expect(text(68)).not.toMatch(/small skincare maker/))
  it('S-8448EC: profile line "I weave alone. Slowly."', () => expect(text(31)).not.toMatch(/I weave alone/))
  it('S-2F6966: "that whole evening" never comes before the kiln load it points to', () => {
    const lines = replay(18).beats.map((b) => String(b.line ?? ''))
    const evening = lines.findIndex((l) => /that whole evening/.test(l))
    const load = lines.findIndex((l) => /first kiln load/.test(l))
    expect(evening === -1 || (load !== -1 && load <= evening)).toBe(true)
  })
  it('S-5C7731: orphan fragments', () => expect(text(35)).not.toMatch(/It was just unclear copy|what changes the entire problem/))
  it('S-B85B52: lines that say nothing', () => expect(text(71)).not.toMatch(/So remember: here is the rewrite/))
})
