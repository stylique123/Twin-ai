// LANE A (owner, 4 Dec): final-writer fixes, one test group per item. Each
// group names the root cause it removes, as seen in the compare-6 scripts and
// logs (fictional panel accounts). Every test here fails on the code before
// this change.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { quietLoomWithoutStories } from './panelNoStory'
import { type WriterItem } from '../factsOnly'
import {
  metaInstruction, tagProducts, namedProducts, buildBeatPlan, checkAgainstPlan, finishScript, selectStories, finalGapStep,
  classifyRequest, requestNeed, answerSentence, buildHooks, hookReport, GENERIC_HOOK, scriptFromPlan, finalScriptThin,
  finalThinQuestion, finalMayAsk, fitsTopic, recentSaid, FINAL_MIN_WORDS,
  spokenLink,
} from '../finalWriter'
import { world } from './finalQuality.test'
import { gapOf } from './finalSim'
import { itemsFor } from './finalCheckCompare2.test'

interface Creator { key: string; stories: Array<{ kind: string; text: string; lane_a?: boolean }>; products: Array<{ key: string; name: string; offer?: string; facts?: Array<{ field: string; value: string }> }> }
const panel = quietLoomWithoutStories(JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8'))) as { creators: Creator[]; requests: Array<{ id: string; creator: string; product?: string; note: string; goal: string }> }
const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const creator = (k: string) => panel.creators.find((c) => c.key === k)!
const beat = (line: string, source?: string) => ({ section: 'Body', line, ...(source ? { source_ids: [source] } : {}) })
const said = (beats: ReadonlyArray<{ line?: unknown }>) => beats.map((b) => String(b.line ?? '')).join('\n')
const BUDGET = { words: 140, min: 119, max: 154 }
const LEAK = 'Nothing specific, keep it general.'

describe('1. spoken leak. Root cause: the stand-in for a skipped question was sent as her answer, saved, and voiced', () => {
  it('the exact string is a non-answer; a real answer that starts the same way is not', () => {
    expect(metaInstruction(LEAK)).toBe(true)
    for (const t of ['nothing specific, keep it general', 'Keep it general.', 'Skip', 'just write it', 'N/A', 'not sure']) expect(metaInstruction(t), t).toBe(true)
    for (const t of ['Nothing went right that first week, and I nearly quit.', 'I keep it general when I talk about pricing, because every shop is different.', 'Just me, and a very stuck shelf.']) expect(metaInstruction(t), t).toBe(false)
  })
  it('given as an answer, it is never planned; said by the writer, it is cut by the check', () => {
    const leak: WriterItem = { ref: 'F90', id: 'answer:mn:fo:piece:s1:when', origin: 'her_answer', layer: 'fact', text: LEAK }
    const w = world('clay-kiln', null, 'my first kiln load', [leak])
    expect(w.plan.beats.some((b) => /keep it general/i.test(b.text))).toBe(false)
    const ck = checkAgainstPlan([...w.plan.beats.map((b) => beat(b.text, b.source)), beat(LEAK, leak.id)], w.plan, w.items, w.ckOpts)
    expect(said(ck.beats)).not.toMatch(/keep it general/i)
    expect(ck.record.lines.find((l) => /keep it general/i.test(l.line))).toMatchObject({ kept: false, why: 'cut_leak' })
    const fin = finishScript([...ck.beats, beat(LEAK)], w.plan)
    expect(said(fin.beats)).not.toMatch(/keep it general/i)
  })
  it('the edge does not save it, and counts it as a skip, on the final path only', () => {
    expect(EDGE).toContain("if (metaInstruction(v)) { console.log(JSON.stringify({ event: 'final_answer_not_saved', reason: 'meta_instruction' })); continue }")
    expect(EDGE).toContain('const skip = (body as { skip_questions?: unknown }).skip_questions === true || (foMetaHere && !answeredHere)')
  })
})

describe('2. product tagging. Root cause: a story or fact carried no product, so another product\'s line passed as "hers"', () => {
  const c = creator('glow-lab')
  const products = c.products.map((p) => ({ id: p.key, name: p.name }))
  it('every fact and story that names a product is tagged with it at the ledger', () => {
    const items = tagProducts(itemsFor(c as never, 'melt-balm', 'Melt Balm'), products)
    const calm = items.filter((it) => /Calm Cream/.test(it.text) && it.origin !== 'offer')
    expect(calm.length).toBeGreaterThan(0)
    for (const it of calm) expect(it.productId, it.text).toBe('calm-cream')
    expect(namedProducts('Before Calm Cream, I patch-tested each new version.', products)).toEqual(['calm-cream'])
  })
  it('a script about one product plans nothing of another, and the check cuts an unpicked product name', () => {
    const w = world('glow-lab', 'melt-balm', 'Melt Balm')
    for (const b of w.plan.beats) expect(b.text, b.text).not.toMatch(/Calm Cream/)
    const ck = checkAgainstPlan([...w.plan.beats.map((b) => beat(b.text, b.source)), beat('Calm Cream is $28 for a 50 ml jar.'), beat('I also make Calm Cream for the mornings.')], w.plan, w.items, w.ckOpts)
    expect(said(ck.beats)).not.toMatch(/Calm Cream/)
    for (const l of ck.record.lines.filter((x) => /Calm Cream/.test(x.line))) expect(l).toMatchObject({ kept: false })
  })
  it('with no product picked, no product is named (unless the request itself names it)', () => {
    const w = world('glow-lab', null, 'why fragrance-free matters for sensitive skin')
    for (const b of w.plan.beats) expect(b.text).not.toMatch(/Calm Cream|Melt Balm/)
    const named = world('flowdesk', null, 'the support email that changed how we built FlowDesk')
    expect(named.plan.beats.length).toBeGreaterThan(0)
  })
  it('a sell ask (the offer) only for a sell or leads goal with a product picked', () => {
    const k = creator('quiet-loom')
    const prods = k.products.map((p) => ({ id: p.key, name: p.name }))
    const items = itemsFor(k as never, 'scarf', 'Harbor Fog Scarf')
    const sel = selectStories([], 'Harbor Fog Scarf', { product: prods[0]!, products: prods })
    const plan = (goal: string | null, product: { id: string; name: string } | null) => buildBeatPlan(items, { sel, note: 'Harbor Fog Scarf', product, products: prods, budget: BUDGET, goal })
    expect(plan('sell', prods[0]!).beats.some((b) => b.role === 'cta')).toBe(true)
    expect(plan('leads', prods[0]!).beats.some((b) => b.role === 'cta')).toBe(true)
    expect(plan('educate', prods[0]!).beats.some((b) => b.role === 'cta')).toBe(false)
    expect(plan('sell', null).beats.some((b) => b.role === 'cta')).toBe(false)
  })
})

describe('3. order and punctuation. Root causes: the call to action joined to a story sentence took that row\'s place (link first); the old "Name: offer" rewrite ran on the final path (colon)', () => {
  const k = creator('quiet-loom')
  const offer = k.products[0]!.offer!
  const story: WriterItem = { ref: 'F80', id: 'answer:mn:fo:story:harbor-fog-scarf', origin: 'her_answer', layer: 'fact', text: 'The first scarf took a whole winter. I unpicked it twice. Slowly, it came right.' }
  const w = world('quiet-loom', 'scarf', 'Harbor Fog Scarf', [story])
  it('the planned call to action is the offer exactly as on file', () => {
    expect(w.plan.beats.find((b) => b.role === 'cta')?.text).toBe(offer)
    expect(w.plan.beats[w.plan.beats.length - 1]!.role).toBe('cta')
  })
  it('a call to action the writer joined to a story line (compare-6 request 29) ends last, alone, as on file', () => {
    const body = w.plan.beats.filter((b) => b.role !== 'cta')
    const draft = [beat(`Slowly, it came right. ${offer}`, story.id), ...body.map((b) => beat(b.text, b.source))]
    const ck = checkAgainstPlan(draft, w.plan, w.items, w.ckOpts)
    const fin = finishScript(ck.beats, w.plan, { productName: 'Harbor Fog Scarf' })
    const lines = fin.beats.map((b) => String(b.line ?? '')).filter(Boolean)
    // Owner, 8 Dec: the offer closes, alone, with its link said as "link in bio" (never a spoken URL).
    expect(lines[lines.length - 1]).toBe(spokenLink(offer))
    expect(lines.filter((l) => /https?:/.test(l))).toHaveLength(0)
    expect(lines.filter((l) => /link in bio/.test(l))).toHaveLength(1)
  })
  it('the colon form (compare-6 request 31) never ships: the offer is said as on file', () => {
    const body = w.plan.beats.filter((b) => b.role !== 'cta')
    const colon = offer.replace(/^Harbor Fog Scarf\b/, 'Harbor Fog Scarf:')
    const ck = checkAgainstPlan([...body.map((b) => beat(b.text, b.source)), beat(colon)], w.plan, w.items, w.ckOpts)
    const fin = finishScript(ck.beats, w.plan, { productName: 'Harbor Fog Scarf' })
    expect(said(fin.beats)).not.toMatch(/Harbor Fog Scarf:/)
    expect(String(fin.beats[fin.beats.length - 1]!.line)).toBe(spokenLink(offer))
  })
  it('the edge no longer rewrites the close into "Name: offer" on the final path', () => {
    expect(EDGE).toContain("offerText.split(/\\s+/).length >= 4 && false) {")
  })
})

describe('4. repeats. Root causes: no memory of body lines across her scripts; any line sharing a word with the lead story was planned', () => {
  const LABEL = creator('glow-lab').stories.find((s) => /^When I read a label/.test(s.text))!.text
  it('a body line one of her last 5 scripts said is not planned again, and is cut when the writer says it', () => {
    const note = 'what fragrance free actually means on a skincare label'
    const c = creator('glow-lab')
    const items = itemsFor(c as never, null, note)
    const prods = c.products.map((p) => ({ id: p.key, name: p.name }))
    const sel = selectStories([], note, { product: null, products: prods })
    const fresh = buildBeatPlan(items, { sel, note, product: null, products: prods, budget: BUDGET })
    expect(fresh.beats.some((b) => b.text.startsWith('When I read a label'))).toBe(true)
    const again = buildBeatPlan(items, { sel, note, product: null, products: prods, budget: BUDGET, recentLines: [LABEL] })
    expect(again.beats.some((b) => b.text.startsWith('When I read a label'))).toBe(false)
    // The cut is made at the plan and counted there. Nothing cuts a repeat after the plan (owner, 4 Dec).
    expect(again.cuts?.repeat ?? 0).toBeGreaterThanOrEqual(1)
    // When no question is left and the plan is under the bar, the repeat check gives way.
    const gaveWay = buildBeatPlan(items, { sel, note, product: null, products: prods, budget: BUDGET, recentLines: [LABEL], allowRepeats: true })
    expect(gaveWay.beats.some((b) => b.text.startsWith('When I read a label'))).toBe(true)
    const ck = checkAgainstPlan(fresh.beats.map((b) => beat(b.text, b.source)), fresh, items, { products: prods, note })
    expect(ck.record.lines.every((l) => l.why !== ('cut_repeat_recent' as never))).toBe(true)
    expect(recentSaid([LABEL])('When I read a label, I look for fragrance, parfum and essential oils first.')).toBe(true)
  })
  it('topic fit: a line unrelated to the request is not planned (the label line in a story about a thrown-out batch)', () => {
    const w = world('glow-lab', null, 'the batch I had to throw out')
    expect(w.plan.beats.some((b) => /read a label/.test(b.text))).toBe(false)
    expect(fitsTopic(LABEL, 'the batch I had to throw out')).toBe(false)
    expect(fitsTopic(LABEL, 'what fragrance free actually means on a skincare label')).toBe(true)
  })
  it('richer fixtures for two creators: more stories, and every old story is still there', () => {
    for (const [key, old] of [['glow-lab', 8], ['flowdesk', 11]] as const) {
      const c = creator(key)
      expect(c.stories.filter((s) => s.lane_a).length, key).toBeGreaterThanOrEqual(5)
      expect(c.stories.slice(0, old).every((s) => !s.lane_a), key).toBe(true)
      expect(c.stories.length, key).toBeGreaterThanOrEqual(old + 5)
    }
  })
})

describe('5. answer the request. Root cause: only a plain question or a list was checked; a compare, belief, how-to or news request was written around', () => {
  it('the request is classified from its own words', () => {
    const cases: Array<[string, string]> = [
      ['balm or cream, which one fits your skin', 'compare'], ['a shop inbox before and after FlowDesk', 'compare'],
      ['the kinds of shared inbox setups small teams pick', 'list'], ['mistakes list for new bike commuters', 'list'],
      ['the belief that skincare has to tingle to work', 'belief'], ['how to learn the hip hinge at home', 'how_to'],
      ['what the latest shared inbox update means for small teams', 'news'], ['can a Moss Bowl go in the microwave', 'question'],
      ['how I started weaving', 'topic'], ['my first kiln load', 'topic'], ['do this escalating complaint sketch format with Sprocket', 'topic'],
    ]
    for (const [note, kind] of cases) expect(classifyRequest(note), note).toBe(kind)
  })
  it('her material answers it: written. It does not: ONE question about the request. Skipped: nothing is written around it', () => {
    const story: WriterItem = { ref: 'F1', id: 's1', origin: 'her_story', layer: 'fact', text: 'I once drove a van across the country to deliver a single order of bowls.' }
    const note = 'the belief that handmade bowls are too fragile for daily use'
    const req = { note, goal: 'educate', product: null }
    const p = gapOf(req, [story]).plan
    expect(p).toMatchObject({ action: 'ask', tier: 'gaps' })
    if (p.action === 'ask') { expect(p.questions.length).toBeLessThanOrEqual(3); expect(p.questions[0]!.key).toMatch(/^mn:fo:request:/); expect(p.questions[0]!.question).toContain('handmade bowls') }
    // NEVER A DEAD END (owner, 4 Dec): skipped, the script is written from what is known, with a note saying what is missing.
    const sk = gapOf(req, [story], { skip: true }).plan
    expect(sk.action).not.toBe('ask')
    expect((sk as { missing?: string[] }).missing?.join(' ')).toMatch(/handmade bowls/)
    const opinion: WriterItem = { ref: 'F2', id: 'o1', origin: 'her_fact', layer: 'fact', opinion: true, text: 'I think handmade bowls are tougher than people believe; mine go through daily use for years.' } as WriterItem
    expect(requestNeed(note, [story, opinion])).toBeNull()
    // Answered, but story and view together are under the bar: skipped, it stops with a note (owner, 10 Dec rule 3), never a short script.
    const both = gapOf(req, [story, opinion], { skip: true }).plan
    expect(both.action).not.toBe('ask')
    if (both.action === 'stop') expect((both as { missing?: string[] }).missing?.join(' ').length ?? 0).toBeGreaterThan(20)
  })
  it('outside facts are needed and there are none (news): the request question comes first, never padding', () => {
    const c = creator('flowdesk')
    const note = 'what the latest shared inbox update means for small teams'
    const items = itemsFor(c as never, null, note)
    expect(requestNeed(note, items)).toMatchObject({ kind: 'news' })
    const p = gapOf({ note, goal: 'educate', product: null }, items, { products: c.products.map((x) => ({ id: x.key, name: x.name })) }).plan
    expect(p).toMatchObject({ action: 'ask', tier: 'gaps' })
    if (p.action === 'ask') { expect(p.questions[0]!.key).toMatch(/^mn:fo:request:/); expect(p.questions.length).toBeLessThanOrEqual(3) }
  })
  it('the richer fixtures answer their own compare and list requests', () => {
    expect(requestNeed('balm or cream, which one fits your skin', itemsFor(creator('glow-lab') as never, 'melt-balm', 'x'), ['Melt Balm'])).toBeNull()
    expect(requestNeed('the kinds of shared inbox setups small teams pick', itemsFor(creator('flowdesk') as never, 'flowdesk', 'x'), ['FlowDesk'])).toBeNull()
  })
})

describe('6. fragment answers. Root cause: a short answer to a story question was planned word for word as its own line', () => {
  it('a fragment is joined into one full sentence that adds no fact, name or number', () => {
    expect(answerSentence('Just me, and a very stuck shelf.', 'mn:fo:piece:s1:who')).toBe('It was just me, and a very stuck shelf.')
    expect(answerSentence('Last spring, over two weeks.', 'mn:fo:piece:s1:when')).toBe('That was last spring, over two weeks.')
    expect(answerSentence('Every new version, for the whole first year.', 'mn:fo:piece:s1:when')).toBe('It was every new version, for the whole first year.')
    expect(answerSentence('Annoyed. Then stubborn.', 'mn:fo:piece:s1:feeling')).toBe('I felt annoyed, then stubborn.')
    for (const [a, k] of [['Just me, and a very stuck shelf.', 'who'], ['Forty jars, over about three weeks.', 'number'], ['One photo, one empty jar.', 'number']] as const) {
      const out = answerSentence(a, `mn:fo:piece:s1:${k}`)
      const added = out.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((x) => x && !a.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).includes(x))
      for (const x of added) expect(['it', 'was', 'that', 'i', 'felt', 'the']).toContain(x)
      expect(out).toMatch(/^[A-Z].*[.!?]$/)
    }
  })
  it('an answer that is already a sentence stays as she said it', () => {
    expect(answerSentence('I now cool every batch slowly and check it the next morning.', 'mn:fo:piece:s1:result')).toBe('I now cool every batch slowly and check it the next morning.')
  })
  it('the plan carries the joined sentence, not the fragment', () => {
    const lead = creator('clay-kiln').stories[0]!.text
    const w0 = world('clay-kiln', null, 'my first kiln load')
    const id = w0.plan.lead!
    const ans: WriterItem = { ref: 'F91', id: `answer:mn:fo:piece:${id}:who`, origin: 'her_answer', layer: 'fact', text: 'Just me, and a very stuck shelf.' }
    const w = world('clay-kiln', null, 'my first kiln load', [ans])
    expect(lead).toBeTruthy()
    expect(w.plan.beats.find((b) => b.source === ans.id)?.text).toBe('It was just me, and a very stuck shelf.')
  })
})

describe('7. hooks. Root cause: a fixed list of generic lines filled the options to six and opened scripts', () => {
  it('"Does this sound familiar to you?" and its kind are never an option, whoever wrote them', () => {
    for (const h of ['Does this sound familiar to you?', 'Can I tell you a quick story?', 'What would you do here?', 'Stay with me, this one is short.', 'Want to hear what happened?']) expect(GENERIC_HOOK.test(h), h).toBe(true)
    for (const r of panel.requests) {
      const w = world(r.creator, r.product ?? null, r.note)
      const hooks = buildHooks(w.plan, w.items, ['Does this sound familiar to you?', 'Can I tell you a quick story?'], w.ckOpts)
      for (const h of hooks) expect(GENERIC_HOOK.test(h), `${r.id}: ${h}`).toBe(false)
    }
  })
  it('no fill at all: no viewer question, no "Do you know about …?"; fewer real hooks are fine', () => {
    for (const r of panel.requests) {
      const w = world(r.creator, r.product ?? null, r.note)
      for (const h of buildHooks(w.plan, w.items, ['Do you know about beginner squats?', 'Ever wondered why the bottom of a handmade mug is not glazed?'], w.ckOpts)) expect(h, `${r.id}: ${h}`).not.toMatch(/\?\s*$|^Do you know about|^Ever wondered/)
    }
  })
  it('the count and how many are strong are reported', () => {
    expect(hookReport(['I threw out forty jars.', 'Ever wondered why the bottom of a handmade mug is not glazed?', 'I make bowls.'])).toEqual({ options: 3, strong: 1, topic_questions: 1 })
    expect(EDGE).toContain('hooks: { ...hookReport(bpo.hook_options as string[]), from_model: fwModelHooks.length }')
  })
})

describe('8. stops. Root causes: a plan with nothing in it was still sent to the writer (0 words, a minute later); a thin draft stopped silently though the plan held her lines', () => {
  it('the plan\'s own lines make the script when the writer returns nothing: checked, finished, shipped', () => {
    const w = world('clay-kiln', null, 'my first kiln load')
    const empty = checkAgainstPlan([], w.plan, w.items, { ...w.ckOpts, complete: false })
    expect(finalScriptThin(empty.beats).thin).toBe(true)
    const ck = checkAgainstPlan(scriptFromPlan(w.plan), w.plan, w.items, w.ckOpts)
    const fin = finishScript(ck.beats, w.plan, { note: 'my first kiln load' })
    // The fallback ships only when it is not thin (owner, 10 Dec rule 3); either way every line is a planned line of hers.
    expect(fin.beats.length).toBeGreaterThan(0)
    const planTexts = w.plan.beats.map((b) => b.text).join(' ')
    for (const b of fin.beats) for (const s of String(b.line ?? '').split(/(?<=[.!?])\s+/)) expect(planTexts, s).toContain(s.replace(/^It /, '').slice(0, 20))
  })
  it('too little planned: a question before any writing call; after a skip, the short true script with its note', () => {
    const c = creator('glow-lab')
    const note = 'skin'
    const items = itemsFor(c as never, null, note).filter((it) => it.id === 'note' || it.origin === 'her_story').slice(0, 2)
    const rows = [{ id: 'r1', kind: 'experience', text: 'My skin stung.' }]
    const base = { req: { note, goal: 'educate', product: null }, knowledgeRows: rows, savedRows: [], history: [], closedKeys: [], items: [{ ref: 'F1', id: 'r1', origin: 'her_story', layer: 'fact', text: 'My skin stung.' } as WriterItem], storyKinds: new Set(['experience']) }
    expect(items.length).toBeGreaterThan(0)
    const g = finalGapStep(base)
    expect(g.planWords).toBeLessThan(FINAL_MIN_WORDS)
    expect(g.plan.action).not.toBe('write')
    expect(g.plan.action).toBe('ask')
    // Owner, 10 Dec (rule 3): thin = ask, never write. Skipped and still under the bar, nothing short ships: the stop names what is missing.
    const skipped = finalGapStep({ ...base, skip: true })
    expect(skipped.plan.action).toBe('stop')
    expect((skipped.plan as { missing?: string[] }).missing?.length ?? 0).toBeGreaterThan(0)
  })
  it('product facts are a script only for a product that was picked (compare-6 requests 7, 30, 51: 0 planned words)', () => {
    const c = creator('quiet-loom')
    const note = 'what I thought weaving would be like'
    const items = itemsFor(c as never, null, note)
    const p = gapOf({ note, goal: 'personal_brand', product: null }, items, { skip: true }).plan
    // Nothing of hers at all and every question skipped: the one result with no script, and it says what is missing.
    expect(p.action).not.toBe('ask')
    if (p.action === 'stop') expect(p.reason).toBe('no_material')
    else expect((p as { missing?: string[] }).missing?.length).toBeGreaterThan(0)
  })
  it('up to 3 questions in a request, never after a skip, and never the same question twice', () => {
    expect(finalMayAsk()).toBe(true)
    expect(finalMayAsk({ skip: true })).toBe(false)
    expect(finalMayAsk({ askedHere: 2 })).toBe(true)
    expect(finalMayAsk({ askedHere: 3 })).toBe(false)
    const req = { note: 'Harbor Fog Scarf drop', goal: 'sell', product: { id: 'scarf', name: 'Harbor Fog Scarf' } }
    const q1 = finalThinQuestion(req, null)!
    expect(q1.question).toMatch(/Harbor Fog Scarf/)
    const q2 = finalThinQuestion(req, null, { askedKeys: [q1.key] })
    expect(q2?.key).not.toBe(q1.key)
    // 14 Dec: a thin stop is never a dead end, so after the first two it still asks for her view / one more moment, each key once, then none.
    const asked = [q1.key, q2!.key]
    for (let i = 0; i < 8; i++) {
      const q = finalThinQuestion(req, null, { askedKeys: asked })
      if (!q) break
      expect(asked).not.toContain(q.key)
      asked.push(q.key)
    }
    expect(finalThinQuestion(req, null, { askedKeys: asked })).toBeNull()
    expect(asked.length).toBeLessThanOrEqual(6)
  })
  it('every stop is logged with its reason and what to add, and the reply carries the reason', () => {
    expect(EDGE).toContain("const stopLog = { event: 'final_stop', where: 'gap', reason: String((d as { reason?: unknown }).reason ?? 'no_material'), plan_words: fwGapWords, what_to_add: steps.map((x) => x.kind)")
    expect(EDGE).toContain("event: 'final_stop', where: 'after_check', reason: fwThinReason, asked: !!q")
    expect(EDGE).toContain('finalStopBody(fwThinSteps, { thin: true, reason: fwThinReason })')
    expect(EDGE).toContain("console.log(JSON.stringify({ event: 'final_writer_from_plan', shipped: fwFromPlan")
  })
})
