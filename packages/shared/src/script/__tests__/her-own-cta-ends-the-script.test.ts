// OWNER, 12-13 Dec: "can't we just take it out from their videos, what the normal CTAs is, 2-3 CTAs, and use them again
// after like changing them up?" and "at create, they can actually choose which CTA they want". Her CTAs (heard by the scan,
// confirmed by her) end the script, said her way; Create stops asking for a next step when she has one. Fictional stories.
import { describe, it, expect } from 'vitest'
import { finalGapStep, buildBeatPlan, checkAgainstPlan, ctaRewordOk, HER_CTA_SOURCE, NEXT_STEP_KEY } from '../finalWriter'
import { pickHerCta } from '../ctaAllocation'
import type { WriterItem } from '../factsOnly'

const S1 = 'One winter I built the first version of FlowDesk at our kitchen table. My partner and I kept answering the same customer email twice, sometimes three times. By spring the two of us had stopped double replying, and that tiny tool was the whole product.'
const story = (id: string, text: string): WriterItem => ({ ref: id, id, origin: 'her_story', layer: 'fact', text })
const items = [story('s1', S1)]
const HERS = ['Grab the free checklist from the link in my bio.', 'Follow for the next part of the FlowDesk story.']
const base = { req: { note: 'how FlowDesk started', goal: 'leads', product: null }, knowledgeRows: [{ id: 's1', kind: 'experience', text: S1 }], savedRows: [], history: [], closedKeys: [], items, storyKinds: new Set(['experience']) }

describe('her own CTA ends the script', () => {
  it('the plan ends on her CTA; the writer is told it is hers', () => {
    const plan = buildBeatPlan(items, { sel: { lead: 's1', support: [] } as never, goal: 'leads', herCta: HERS[0] })
    const cta = plan.beats.find((b) => b.role === 'cta')
    expect(cta?.source).toBe(HER_CTA_SOURCE)
    expect(cta?.text).toBe(HERS[0])
  })
  it('"No ask" in Create plans no CTA; her pick wins over the best fit', () => {
    expect(pickHerCta('leads', { chosen: null, recurring: HERS })).toBeNull()
    expect(pickHerCta('leads', { chosen: HERS[1], recurring: HERS })?.text).toBe(HERS[1])
    const plan = buildBeatPlan(items, { sel: { lead: 's1', support: [] } as never, goal: 'leads', herCta: null })
    expect(plan.beats.some((b) => b.role === 'cta')).toBe(false)
  })
  it('a leads script is not asked for a next step when she has CTAs; it is when she has none', () => {
    const asked = (o: Record<string, unknown>) => finalGapStep({ ...base, ...o } as never).plan
    const keysOf = (p: { questions?: Array<{ key: string }> }) => (p.questions ?? []).map((q) => q.key)
    expect(keysOf(asked({ herCta: HERS[0], hasCtas: true }) as never).some((k) => NEXT_STEP_KEY.test(k))).toBe(false)
    expect(keysOf(asked({ herCta: null, hasCtas: true }) as never).some((k) => NEXT_STEP_KEY.test(k))).toBe(false)
    expect(keysOf(asked({}) as never).some((k) => NEXT_STEP_KEY.test(k))).toBe(true)
  })
  it('the writer may change her CTA up, but never add a link, number or new place to go', () => {
    expect(ctaRewordOk('Grab my free checklist, the link is in my bio.', HERS[0]!)).toBe(true)
    expect(ctaRewordOk('Grab the free checklist at flowdesk.com/free.', HERS[0]!)).toBe(false)
    expect(ctaRewordOk('Grab the 10 free checklists from the link in my bio.', HERS[0]!)).toBe(false)
    expect(ctaRewordOk('DM me for the free checklist.', HERS[0]!)).toBe(false)
  })
  it('the delivered script ends on her CTA said her way', () => {
    const plan = buildBeatPlan(items, { sel: { lead: 's1', support: [] } as never, goal: 'leads', herCta: HERS[0] })
    const said = plan.beats.filter((b) => b.role !== 'cta').map((b) => ({ section: 'Story', line: b.text, source_ids: [b.source] }))
    const out = checkAgainstPlan([...said, { section: 'CTA', line: 'Grab my free checklist, the link is in my bio.', source_ids: [] }], plan, items)
    expect(String(out.beats.at(-1)?.line)).toBe('Grab my free checklist, the link is in my bio.')
    const out2 = checkAgainstPlan([...said, { section: 'CTA', line: 'DM me the word FLOW for the checklist.', source_ids: [] }], plan, items)
    expect(String(out2.beats.at(-1)?.line)).toBe(HERS[0])
  })
})
