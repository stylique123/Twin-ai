// Owner, 9 Dec: questions → directions → write. Two free steps on the final path, then the write charged once (as #1403).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { flowStepOf, directionCards } from '../finalWriter'
import type { WriterItem } from '../factsOnly'

const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const item = (id: string, text: string, origin = 'her_fact', extra: Partial<WriterItem> = {}): WriterItem => ({ ref: id, id, origin, text, layer: 'fact', ...extra })

describe('which step a request asks for', () => {
  it('no angle: the step it names; with an angle (her pick or "let Twin pick"): write; no flow_step: the old single request', () => {
    expect(flowStepOf({ flow_step: 'questions' })).toBe('questions')
    expect(flowStepOf({ flow_step: 'directions' })).toBe('directions')
    expect(flowStepOf({ flow_step: 'directions', angle: { kind: 'feeling_story', gist: 'Open on what happened to you.' } })).toBeNull()
    expect(flowStepOf({ flow_step: 'questions', angle: 'twin_pick' })).toBeNull()
    expect(flowStepOf({})).toBeNull()
    expect(flowStepOf({ flow_step: 'write-now' })).toBeNull()
  })
})

describe('three direction cards from her answers and facts', () => {
  const items = [
    item('s1', 'The first scarf took a whole winter. I unpicked it twice. Slowly, it came right.', 'her_story'),
    item('o1', 'A first winter scarf wants plain wool, not a blend. Wool forgives uneven tension.', 'her_fact', { opinion: true }),
    item('a1', 'I weave one scarf at a time now.', 'her_answer'),
    item('p1', 'Harbor Fog Scarf is $85 per scarf.', 'product_fact'),
    item('x1', 'Harbor Fog Scarf at https://example.com/quiet-loom', 'offer'),
  ]
  it('each opens on a line of hers, lists what it uses, and says what is missing', () => {
    const cards = directionCards({ note: 'my first winter scarf', items, lead: { id: 's1', text: items[0]!.text }, productNames: ['Harbor Fog Scarf'] })
    expect(cards.map((c) => c.kind)).toEqual(['feeling_story', 'contrarian_claim', 'result_first'])
    expect(cards[0]!.opening).toBe('The first scarf took a whole winter.')
    expect(cards[1]!.opening).toBe('A first winter scarf wants plain wool, not a blend.')
    for (const c of cards) {
      expect(c.needs).toEqual([])
      expect(c.uses.length).toBeGreaterThan(0)
      // Every opening and every used line is hers, word for word; the offer is never "used" as material.
      for (const u of c.uses) expect(items.some((it) => it.id === u.id && it.text === u.text)).toBe(true)
      expect(c.uses.some((u) => u.id === 'x1')).toBe(false)
    }
  })
  it('a direction with nothing of hers says what it needs and invents no opening', () => {
    const cards = directionCards({ note: 'why I weave in silence', items: [item('p1', 'Harbor Fog Scarf is $85 per scarf.', 'product_fact')], lead: null, productNames: ['Harbor Fog Scarf'] })
    const story = cards.find((c) => c.kind === 'feeling_story')!
    expect(story.opening).toBeNull()
    expect(story.uses).toEqual([])
    expect(story.needs).toEqual(['One real moment of yours this is about.'])
  })
  it('a yes-or-no request leads with the card that answers it', () => {
    const cards = directionCards({ note: 'can a Moss Bowl go in the microwave', items: [item('f1', 'Moss Bowl is fine in the microwave for reheating.', 'product_fact')], lead: null, productNames: ['Moss Bowl'] })
    expect(cards[0]!.kind).toBe('problem_question')
    expect(cards[0]!.opening).toBe('Moss Bowl is fine in the microwave for reheating.')
  })
})

describe('the edge: both steps free, the write charged once, her answers reused', () => {
  const spendAt = EDGE.indexOf("await admin.rpc('spend_credits'")
  const dirAt = EDGE.indexOf("return json({ flow_step: 'directions', directions, final_writer: true, ...v1GoalOut })")
  const qAt = EDGE.indexOf("return json({ flow_step: 'questions', questions: [], final_writer: true, ...v1GoalOut })")
  const askAt = EDGE.indexOf("finalNow() && fwStep === 'questions' ? 200 : 409)")
  it('(a) questions and (b) directions return before anything is spent', () => {
    for (const at of [dirAt, qAt, askAt]) { expect(at).toBeGreaterThan(0); expect(at).toBeLessThan(spendAt) }
    // Nothing between the top of the request and these returns calls the model writer or refunds (nothing to refund).
    const free = EDGE.slice(EDGE.indexOf('const fwStep = finalNow()'), Math.max(dirAt, qAt))
    expect(free).not.toMatch(/spend_credits|refundOnce|callModel|callClaude/)
  })
  it('(c) a request with an angle takes the one path that spends, once (the #1403 path, unchanged)', () => {
    expect(EDGE.match(/admin\.rpc\('spend_credits'/g)).toHaveLength(1)
    expect(EDGE).toContain('const fwStep = finalNow() ? flowStepOf(body as { flow_step?: unknown; angle?: unknown }) : null')
  })
  it('her answers from (a) are saved before either step, so (b) and (c) read them back', () => {
    const storeAt = EDGE.indexOf("event: 'qc_answer_stored'")
    const savedReadAt = EDGE.indexOf("admin.from('creator_knowledge').select('id, text, source_ref').eq('owner_id', user.id).eq('source', 'asked')")
    const stepAt = EDGE.indexOf('const fwStep = finalNow()')
    expect(storeAt).toBeGreaterThan(0)
    expect(storeAt).toBeLessThan(savedReadAt)
    expect(savedReadAt).toBeLessThan(stepAt)
    // The cards are built from the same items the writer plans from (her saved answers included).
    expect(EDGE).toContain('directionCards({ note: String(foReq.note ?? \'\'), items: foItemsGap,')
  })
})
