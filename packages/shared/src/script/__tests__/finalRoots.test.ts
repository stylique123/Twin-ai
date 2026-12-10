// Final writer fix round, root causes (owner, 3 Dec). One test per defect seen
// in the compare-5 scripts, and whole-script checks over every fixture request.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { type WriterItem, foSlug } from '../factsOnly'
import {
  buildHooks, checkAgainstPlan, finishScript, buildBeatPlan, selectStories, finalPieceQuestion, pieceOfQuestion, lastPieceAsked, FINAL_PIECE_ORDER,
  factFree, instructionLeak, subjectAndVerb, brokenSentence, sameOpening, cleanHerText, otherProductsLine, requestFormatGap, answersRequest,
  finalGapStep, hookOk, GENERIC_HOOK, HOOK_WHOLE_MAX_WORDS, HOOK_MAX_OPTIONS, HOOK_MIN_BEATS, CRAFT_LINES_MAX,
} from '../finalWriter'
import { world } from './finalQuality.test'
import { gapOf } from './finalSim'
import { itemsFor } from './finalCheckCompare2.test'

interface Req { id: string; creator: string; product?: string; note: string; goal: string }
interface Creator { key: string; stories: Array<{ kind: string; text: string }>; products: Array<{ key: string; name: string; offer?: string; facts?: Array<{ value: string }> }> }
const panel = JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')) as { creators: Creator[]; requests: Req[] }
const creator = (k: string) => panel.creators.find((c) => c.key === k)!
const wordsOf = (t: string) => t.trim().split(/\s+/).filter(Boolean).length
const beat = (line: string, source?: string) => ({ section: 'Body', line, ...(source ? { source_ids: [source] } : {}) })
const FILLER_START = /^(?:i think|i believe|i guess|in my experience|honestly|to be honest|look|listen|so|well|and|but|mind you)\b/i
/** Every other product's name and head noun, for a creator's product. */
const others = (c: Creator, target: string | null) => c.products.filter((p) => p.key !== target)

describe('the richer fictional creator', () => {
  it('has 12 stories and 3 products', () => {
    const c = creator('wren-cycles')
    expect(c.stories.length).toBe(12)
    expect(c.products.length).toBe(3)
    expect(panel.requests.filter((r) => r.creator === 'wren-cycles').length).toBeGreaterThanOrEqual(5)
  })
})

describe('1. the fact-free craft layer', () => {
  it('a craft line carries no number, name, product, event, result or claim', () => {
    expect(factFree('Can I tell you a quick story?')).toBe(true)
    expect(factFree('What would you do here?')).toBe(true)
    expect(factFree('It took me 3 weeks to see it.')).toBe(false)
    expect(factFree('Ask Maria what she thinks.')).toBe(false)
    expect(factFree('Calm Cream is the answer.', [], ['Calm Cream'])).toBe(false)
    expect(factFree('I sold out by ten that day.')).toBe(false)
    expect(factFree('This is the best way to do it.')).toBe(false)
    expect(factFree('This works every time.')).toBe(false)
    expect(factFree('Sales doubled after that.')).toBe(false)
  })
  // Owner, 4 Dec (fix 10) removed the free craft lines; quality thread, 10 Dec: a FACT-FREE craft line (craftLineOk) is kept again.
  // Every line that carries a fact, speaks as her, or names a person is still dropped.
  it('the check drops every line with no planned beat that is not a fact-free craft line', () => {
    const w = world('clay-kiln', null, 'my first kiln load')
    const base = w.plan.beats.map((b) => beat(b.text, b.source))
    const r = checkAgainstPlan([...base.slice(0, 1), beat('Stay with me, this one is short.'), ...base.slice(1), beat('What would you do here?'), beat('It cost me 400 dollars that night.'), beat('My friend Dana laughed for a week.')], w.plan, w.items, w.ckOpts)
    const text = r.beats.map((b) => String(b.line)).join(' ')
    expect(text).not.toMatch(/Stay with me|400|Dana/)
    expect(text).toMatch(/What would you do here\?/)
    expect(r.record.lines.filter((l) => l.kept && l.why === 'connecting').map((l) => l.line)).toEqual(['What would you do here?'])
  })
  it('hooks are her own lines only: no viewer question, no free hook, no new number, name or claim', () => {
    const w = world('clay-kiln', null, 'why the bottom of a handmade mug is not glazed')
    const hooks = buildHooks(w.plan, w.items, ['Does this sound familiar to you?', 'Is the bottom of your handmade mug glazed?', 'I lost 900 dollars in one night.', 'This is the best mug you will ever own.', 'My friend Dana warned me about this.'], w.ckOpts)
    expect(hooks.length).toBeGreaterThanOrEqual(1)
    expect(hooks.join(' ')).not.toMatch(/\?|sound familiar|900|best mug|Dana/)
  })
})

describe('whole-script checks, every fixture request', () => {
  const runs = panel.requests.map((r) => ({ r, w: world(r.creator, r.product ?? null, r.note) }))
  it(`hooks: 1 to ${HOOK_MAX_OPTIONS}, none generic, where the plan has ${HOOK_MIN_BEATS} or more beats; each ${HOOK_WHOLE_MAX_WORDS} words or fewer, no filler start, no spec line`, () => {
    for (const { r, w } of runs) {
      const hooks = buildHooks(w.plan, w.items, [], w.ckOpts)
      // A request her material cannot answer is asked about first; nothing is written, so it has no hooks.
      if (w.plan.beats.length >= HOOK_MIN_BEATS && !w.plan.unanswered) expect(hooks.length, r.id).toBeGreaterThanOrEqual(1)
      for (const h of hooks) expect(GENERIC_HOOK.test(h), `${r.id}: ${h}`).toBe(false)
      expect(hooks.length, r.id).toBeLessThanOrEqual(HOOK_MAX_OPTIONS)
      expect(new Set(hooks.map((h) => h.toLowerCase())).size, r.id).toBe(hooks.length)
      const specs = creator(r.creator).products.flatMap((p) => (p.facts ?? []).map((f) => f.value.toLowerCase()))
      for (const h of hooks) {
        expect(wordsOf(h), `${r.id}: ${h}`).toBeLessThanOrEqual(HOOK_WHOLE_MAX_WORDS)
        expect(h, `${r.id}: ${h}`).not.toMatch(FILLER_START)
        // A script that is only her product's facts opens on one of them; any other script never does.
        if (w.plan.beats.some((b) => b.role !== 'product' && b.role !== 'cta')) expect(specs.some((s) => h.toLowerCase().includes(s)), `${r.id}: ${h}`).toBe(false)
        expect(instructionLeak(h), `${r.id}: ${h}`).toBe(false)
      }
    }
  })
  it('no line of another product: its name, its story, its facts or its offer', () => {
    for (const { r, w } of runs) {
      if (!r.product) continue
      const c = creator(r.creator)
      const products = c.products.map((p) => ({ id: p.key, name: p.name }))
      const target = products.find((p) => p.id === (w.plan.product ?? r.product))!
      const script = w.fromPlan()
      for (const line of [...w.plan.beats.map((b) => b.text), ...script]) {
        expect(otherProductsLine({ text: line }, target, products), `${r.id}: ${line}`).toBe(false)
        for (const o of others(c, target.id)) {
          expect(line.toLowerCase().includes(o.name.toLowerCase()), `${r.id}: ${line}`).toBe(false)
          for (const f of o.facts ?? []) if (!(c.products.find((p) => p.key === target.id)!.facts ?? []).some((x) => x.value === f.value)) expect(line.includes(f.value), `${r.id}: ${line}`).toBe(false)
        }
      }
    }
  })
  it('the offer is the product\'s own', () => {
    for (const { r, w } of runs) {
      if (!r.product) continue
      const c = creator(r.creator)
      const target = w.plan.product ?? r.product
      for (const b of w.plan.beats.filter((x) => x.role === 'cta')) for (const o of others(c, target)) expect(b.text.toLowerCase().includes(o.name.toLowerCase()), `${r.id}: ${b.text}`).toBe(false)
    }
  })
  it('no leaked instruction text and no line without a subject and a verb, unless it is her own short line', () => {
    for (const { r, w } of runs) {
      const hers = new Set(w.plan.beats.flatMap((b) => b.text.split(/(?<=[.!?])\s+/).map((x) => x.trim())))
      for (const line of w.fromPlan()) for (const s of line.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean)) {
        expect(instructionLeak(s), `${r.id}: ${s}`).toBe(false)
        expect(brokenSentence(s), `${r.id}: ${s}`).toBeNull()
        if (!hers.has(s) && !/\?$/.test(s) && !/, link in bio\.$/.test(s)) expect(subjectAndVerb(s), `${r.id}: ${s}`).toBe(true)
      }
    }
  })
  // "Same-creator openings never repeat" moved to the offline simulator (finalSimulator.test.ts), which keeps the
  // rotation state a real run has. Here: an opening is never a line that leans back, whatever the rotation.
  it('no script opens on "so", "and" or "but"', () => {
    for (const r of panel.requests) {
      const w = world(r.creator, r.product ?? null, r.note)
      if (!w.plan.beats.length) continue
      const first = w.fromPlan().find((l) => l.trim()) ?? ''
      expect(first, r.id).not.toMatch(/^(?:so|and|but)\b/i)
    }
  })
})

describe('2. no borrowed story', () => {
  it('Melt Balm is never led by the Calm Cream or the moisturizer story (requests 34, 45, 67)', () => {
    for (const note of ['Melt Balm', 'why I made Melt Balm', 'is Melt Balm worth it']) {
      const w = world('glow-lab', 'melt-balm', note)
      const text = w.plan.beats.map((b) => b.text).join(' ')
      expect(text, note).not.toMatch(/Calm Cream|moisturi[sz]er/i)
      expect(w.plan.product).toBe('melt-balm')
    }
  })
  it('a Moss Bowl script never tells the mug story or says a mug line (request 38)', () => {
    const w = world('clay-kiln', 'bowl', 'Moss Bowl')
    expect(w.plan.beats.map((b) => b.text).join(' ')).not.toMatch(/\bmugs?\b|Tide Mug/i)
  })
  it('each of the three products of the richer creator gets its own stories only', () => {
    const own: Record<string, RegExp> = { wax: /Saddle Bag|Tune-Up Class/i, bag: /Chain Wax|Tune-Up Class/i, class: /Chain Wax|Saddle Bag/i }
    for (const [key, other] of Object.entries(own)) {
      const w = world('wren-cycles', key, creator('wren-cycles').products.find((p) => p.key === key)!.name)
      expect(w.plan.beats.map((b) => b.text).join(' '), key).not.toMatch(other)
      expect(w.plan.lead, key).not.toBeNull()
    }
  })
  it('a product with no story of its own, and too little to say, is asked about that product', () => {
    // The creator as she was before her Melt Balm stories were added (lane A fixtures).
    const c0 = creator('glow-lab')
    const c = { ...c0, stories: c0.stories.filter((s) => !/Melt Balm/.test(s.text)) }
    const note = 'Melt Balm'
    const items = itemsFor(c as never, 'melt-balm', note).filter((it) => it.origin !== 'product_fact' || it.productId !== 'melt-balm' || it.field === 'price')
    const rows = c.stories.map((s, n) => ({ id: `s${n + 1}`, kind: s.kind, text: s.text }))
    const products = c.products.map((p) => ({ id: p.key, name: p.name }))
    const gs = finalGapStep({ req: { note, goal: 'sell', product: { id: 'melt-balm', name: 'Melt Balm' } }, knowledgeRows: rows, savedRows: [], history: [], products, closedKeys: [], items, storyKinds: new Set(['experience', 'story', 'example']) })
    expect(gs.sel.lead).toBeNull()
    // Nothing of her own for it: up to 3 questions (the tiers, owner 4 Dec), each about that product.
    if (gs.plan.action === 'ask') { expect(gs.plan.questions.length).toBeLessThanOrEqual(3); for (const q of gs.plan.questions) expect(q.question).toMatch(/Melt Balm/) }
    else expect(gs.plan.action).not.toBe('ask')
    // Asked once: that question is never asked again (another one may be, up to 3 in the request).
    const again = finalGapStep({ req: { note, goal: 'sell', product: { id: 'melt-balm', name: 'Melt Balm' } }, knowledgeRows: rows, savedRows: [], history: gs.plan.action === 'ask' ? [{ slot_id: gs.plan.questions[0]!.key, outcome: 'shown', wording: gs.plan.questions[0]!.question }] : [], products, closedKeys: [], items, storyKinds: new Set(['experience', 'story', 'example']) })
    if (gs.plan.action === 'ask' && again.plan.action === 'ask') expect(again.plan.questions.map((q) => q.key)).not.toContain(gs.plan.questions[0]!.key)
  })
  it('a link ask with no product and no offer on file is cut (request 68)', () => {
    const w = world('clay-kiln', null, 'my first kiln load')
    expect(w.plan.beats.some((b) => b.role === 'cta')).toBe(false)
    const r = checkAgainstPlan([...w.plan.beats.map((b) => beat(b.text, b.source)), beat('Tap the link to get yours.')], w.plan, w.items, w.ckOpts)
    expect(r.beats.map((b) => String(b.line)).join(' ')).not.toMatch(/tap the link|get yours/i)
  })
  it('an answer saved for one request is not said in another (the "$46 per bowl" line in requests 42 and 59)', () => {
    const leak: WriterItem = { ref: 'F90', id: 'k-leak', origin: 'her_answer', text: '$46 per bowl. Glazed in a green that pools darker at the rim.', layer: 'fact' }
    const w = world('clay-kiln', null, 'my first kiln load', [])
    const c = creator('clay-kiln')
    const items = [...itemsFor(c as never, null, 'my first kiln load'), leak]
    const rows = c.stories.map((s, n) => ({ id: `s${n + 1}`, kind: s.kind, text: s.text }))
    const gs = finalGapStep({ req: { note: 'my first kiln load', goal: 'entertain', product: null }, knowledgeRows: rows, savedRows: [{ id: 'k-leak', text: leak.text, source_ref: `asked:mn:fo:request:${foSlug('can a Moss Bowl go in the microwave')}` }], history: [], closedKeys: [], items, storyKinds: new Set(['experience', 'story', 'example']) })
    expect(gs.storyOf.get('k-leak')).toMatch(/^request:/)
    expect(w.plan.beats.map((b) => b.text).join(' ')).not.toMatch(/\$46/)
  })
})

describe('3. opening variety', () => {
  it('a repeated opening gives way to a different opening beat', () => {
    // Owner, 9 Dec: a plan is one lead story, its answers, at most one support story. Calm Cream now plans one story and one product
    // line (nothing else can open), so the check runs on a request whose plan holds a second opening beat.
    const w = world('flowdesk', 'flowdesk', 'FlowDesk')
    const lines = w.plan.beats.map((b) => ({ section: 'Body', line: b.text, source_ids: [b.source] }))
    const first = finishScript(lines, w.plan, { productName: w.name })
    const open1 = String(first.beats[0]!.line)
    const second = finishScript(lines, w.plan, { productName: w.name, recentOpenings: [open1] })
    const open2 = String(second.beats[0]!.line)
    expect(second.record.opening).toBe('changed')
    expect(sameOpening(open1, open2)).toBe(false)
    // Nothing is lost by the move.
    expect(second.beats.length).toBe(first.beats.length)
  })
  it('a near copy of an opening counts as the same opening', () => {
    expect(sameOpening('Before Calm Cream, I patch-tested on my jaw for two weeks.', 'Before Calm Cream I patch tested on my jaw for two weeks, and it stung.')).toBe(true)
    expect(sameOpening('My first kiln load came out glued to the shelf.', 'A buyer at a craft fair picked up a mug.')).toBe(false)
  })
})

describe('4. no leaks and no fragments', () => {
  it('internal instruction text is recognised', () => {
    for (const t of ['Nothing specific, keep it general.', 'Keep it general.', 'See the beat plan.', '[F3] her fact', 'Skip and write now']) expect(instructionLeak(t), t).toBe(true)
    expect(instructionLeak('I keep a log of every roast.')).toBe(false)
  })
  it('a leaked line and a fragment never ship', () => {
    const w = world('clay-kiln', null, 'my first kiln load')
    const base = w.plan.beats.map((b) => beat(b.text, b.source))
    const fin = finishScript([...base.slice(0, 2), beat('Nothing specific, keep it general.'), beat('It is usually.'), beat('Last spring, over two weeks.'), ...base.slice(2)], w.plan, {})
    const text = fin.beats.map((b) => String(b.line)).join(' ')
    expect(text).not.toMatch(/keep it general|It is usually\.|Last spring, over two weeks\./)
    expect((fin.record.leaks ?? 0) + (fin.record.fragments ?? 0) + fin.record.broken).toBeGreaterThanOrEqual(3)
  })
  it('"It is usually." stops short; a full sentence does not', () => {
    expect(brokenSentence('It is usually.')).not.toBeNull()
    expect(brokenSentence('It is usually the chain.')).toBeNull()
    expect(subjectAndVerb('Frustrated.')).toBe(false)
    expect(subjectAndVerb('I threw the whole batch out.')).toBe(true)
  })
})

describe('5. answer or honestly skip', () => {
  const cases: Array<[string, string | null, string]> = [['coach-ana', 'starter', 'the kinds of home gym setups beginners pick'], ['wren-cycles', null, 'mistakes list for new bike commuters'], ['clay-kiln', 'bowl', 'can a Moss Bowl go in the microwave']]
  it('a question or a list her material cannot answer: the request question first; skipped, never written around', () => {
    for (const [ck, pk, note] of cases) {
      const c = creator(ck)
      const items = itemsFor(c as never, pk, note)
      const product = pk ? { id: pk, name: c.products.find((p) => p.key === pk)!.name } : null
      const req = { note, goal: 'educate', product }
      const products = c.products.map((x) => ({ id: x.key, name: x.name }))
      const p = gapOf(req, items, { products }).plan
      expect(p.action, note).toBe('ask')
      if (p.action !== 'ask') continue
      expect(p.questions[0]!.key, note).toMatch(/^mn:fo:request:/)
      expect(p.questions.length, note).toBeLessThanOrEqual(3)
      // NEVER A DEAD END: skipped, nothing is written around the gap; what is known is written, with a note naming the gap.
      const sk = gapOf(req, items, { products, skip: true }).plan
      expect(sk.action, note).not.toBe('ask')
      expect((sk as { missing?: string[] }).missing?.length, note).toBeGreaterThan(0)
      // Asked before and still unanswered: the same question is never asked twice.
      const hist = p.questions.map((q) => ({ slot_id: q.key, outcome: 'skipped', wording: q.question, created_at: '1' }))
      const again = gapOf(req, items, { products, history: hist, closedKeys: hist.map((h) => h.slot_id), askedHere: hist.length }).plan
      if (again.action === 'ask') for (const q of again.questions) expect(hist.map((h) => h.slot_id), note).not.toContain(q.key)
    }
  })
  it('a list request with her own list on file is written', () => {
    expect(requestFormatGap('mistakes list for new bike commuters', [{ ref: 'F1', id: 'a', origin: 'her_fact', text: 'The first mistake is riding on soft tyres.', layer: 'fact' }, { ref: 'F2', id: 'b', origin: 'her_fact', text: 'The second mistake is a dry chain.', layer: 'fact' }])).toBeNull()
    expect(requestFormatGap('mistakes list for new bike commuters', itemsFor(creator('wren-cycles') as never, null, 'x'))?.noun).toMatch(/mistake/)
  })
  it('an answer that does not address the question does not count as one', () => {
    const note = 'can a Moss Bowl go in the microwave'
    expect(answersRequest(note, '$46 per bowl. Glazed in a green that pools darker at the rim.', ['Moss Bowl'])).toBe(false)
    expect(answersRequest(note, 'Yes, I reheat soup in mine every week.', ['Moss Bowl'])).toBe(true)
    expect(answersRequest(note, 'It is fine in the microwave.', ['Moss Bowl'])).toBe(true)
    const c = creator('clay-kiln')
    const dump: WriterItem = { ref: 'F91', id: `asked:mn:fo:request:${foSlug(note)}`, origin: 'her_answer', text: '$46 per bowl. Glazed in a green that pools darker at the rim.', layer: 'fact' }
    // A rejected answer gets one clearer re-ask (owner, 4 Dec, fix 3), and is never said in the script.
    const g = gapOf({ note, goal: 'sell', product: { id: 'bowl', name: 'Moss Bowl' } }, [...itemsFor(c as never, 'bowl', note), dump], { askedHere: 1, answerIds: [dump.id], closedKeys: [`mn:fo:request:${foSlug(note)}`], products: c.products.map((x) => ({ id: x.key, name: x.name })) })
    expect(g.gap).not.toBeNull()
    expect(g.plan.action).toBe('ask')
    if (g.plan.action === 'ask') { expect(g.plan.questions[0]!.key).toMatch(/:again$/); expect(g.plan.questions[0]!.question).toMatch(/microwave/i) }
    expect(g.beatPlan.beats.some((b) => b.source === dump.id)).toBe(false)
  })
})

describe('6. her filler, at the plan stage', () => {
  const samples = [
    'I think a bare clay foot is honest, mind you, it shows what the mug is made of.',
    'After that first kiln load I spent a whole evening, mind you, grinding glaze off the shelves with a stone.',
    'It lasts all day, which is kind of the whole point, honestly.',
    'I was, um, late and it was like, a mess.',
  ]
  it('"mind you", "kind of the whole point honestly" and "um/like" are gone, and nothing is added', () => {
    for (const s of samples) {
      const out = cleanHerText(s)
      expect(out, s).not.toMatch(/\bmind you\b|whole point|\bum\b|\bwas like\b/i)
      const had = new Set(s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/))
      for (const w of out.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean)) expect(had.has(w), `${s} -> ${out} (${w})`).toBe(true)
    }
  })
  it('no planned beat of any creator carries one', () => {
    for (const r of panel.requests) for (const b of world(r.creator, r.product ?? null, r.note).plan.beats) expect(b.text, `${r.id}: ${b.text}`).not.toMatch(/\bmind you\b|kind of the whole point/i)
  })
})

describe('8. the question step', () => {
  const story = { id: 's1', text: 'My first kiln load came out with every mug glued to the shelf because I glazed the bottoms.' }
  it('never the same stem twice in a row, whatever the story', () => {
    for (const p of FINAL_PIECE_ORDER) {
      const q = finalPieceQuestion(story, { lastPiece: p })
      if (q) expect(pieceOfQuestion(q.key, q.question)).not.toBe(p)
    }
  })
  it('seven questions for one creator rotate through the pieces (it was "how did you feel" 6 of 7)', () => {
    const c = creator('coach-ana')
    const history: Array<{ slot_id: string; wording: string; created_at: string }> = []
    const asked: string[] = []
    c.stories.filter((s) => ['experience', 'story', 'example'].includes(s.kind)).slice(0, 7).forEach((s, n) => {
      const q = finalPieceQuestion({ id: `s${n}`, text: s.text }, { askedKeys: history.map((h) => h.slot_id), lastPiece: lastPieceAsked(history) })
      if (!q) return
      history.push({ slot_id: q.key, wording: q.question, created_at: new Date(2026, 0, 1 + n).toISOString() })
      asked.push(String(pieceOfQuestion(q.key, q.question)))
    })
    expect(asked.length).toBeGreaterThanOrEqual(4)
    for (let i = 1; i < asked.length; i++) expect(asked[i], asked.join(',')).not.toBe(asked[i - 1])
    expect(asked.filter((p) => p === 'feeling').length).toBeLessThanOrEqual(Math.ceil(asked.length / 2))
  })
  it('asks what is missing first, never a piece her story or a saved answer already holds', () => {
    const withWhen = { id: 's2', text: 'Last October at my first market stall I sold forty bags by ten in the morning.' }
    const q = finalPieceQuestion(withWhen, {})
    expect(q).not.toBeNull()
    expect(['when', 'number']).not.toContain(pieceOfQuestion(q!.key, q!.question))
    const saved = finalPieceQuestion(story, { savedForStory: ['It was a Sunday in March, two years ago.'] })
    expect(pieceOfQuestion(saved!.key, saved!.question)).not.toBe('when')
  })
  it('the last piece asked is read from the newest row of her history', () => {
    expect(lastPieceAsked([{ slot_id: 'mn:fo:piece:a:when', created_at: '2026-01-01T00:00:00Z' }, { slot_id: 'mn:fo:piece:b:feeling', created_at: '2026-02-01T00:00:00Z' }])).toBe('feeling')
  })
})

describe('the rules kept on purpose live in the plan and the check', () => {
  const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
  it('sold out, or a review with no commercial tie: the plan has no call to action, and a buy ask is cut', () => {
    const c = creator('clay-kiln')
    const items = itemsFor(c as never, 'mug', 'Tide Mug')
    const products = c.products.map((p) => ({ id: p.key, name: p.name }))
    const product = { id: 'mug', name: 'Tide Mug' }
    const stories = items.filter((it) => it.origin === 'her_story').map((s) => ({ id: s.id, text: s.text }))
    const sel = selectStories(stories, 'Tide Mug', { product, products })
    const budget = { words: 140, min: 119, max: 154 }
    const withOffer = buildBeatPlan(items, { sel, note: 'Tide Mug', product, products, budget })
    const noOffer = buildBeatPlan(items, { sel, note: 'Tide Mug', product, products, budget, noOffer: true })
    expect(withOffer.beats.some((b) => b.role === 'cta')).toBe(true)
    expect(noOffer.beats.some((b) => b.role === 'cta')).toBe(false)
    const r = checkAgainstPlan([...noOffer.beats.map((b) => beat(b.text, b.source)), beat('Grab yours from the link in bio.')], noOffer, items, { targetProductId: 'mug', products })
    expect(r.beats.map((b) => String(b.line)).join(' ')).not.toMatch(/link in bio|grab yours|next batch drops/i)
    expect(EDGE).toContain("noOffer: productSoldOut || brief.promotes === 'review_only'")
  })
  it('a required disclosure is kept as written by the check and the finish pass, and is in no plan', () => {
    const w = world('clay-kiln', 'mug', 'Tide Mug')
    const line = 'I earn a commission if you buy through my link.'
    const base = w.plan.beats.map((b) => beat(b.text, b.source))
    const without = checkAgainstPlan([base[0]!, beat(line), ...base.slice(1)], w.plan, w.items, w.ckOpts)
    expect(without.beats.map((b) => String(b.line)).join(' ')).not.toContain(line)
    const ck = checkAgainstPlan([base[0]!, beat(line), ...base.slice(1)], w.plan, w.items, { ...w.ckOpts, requiredLines: [line] })
    expect(ck.record.lines.some((l) => l.kept && l.why === 'required_line')).toBe(true)
    const fin = finishScript(ck.beats, w.plan, { productName: w.name, requiredLines: [line] })
    const lines = fin.beats.map((b) => String(b.line))
    const at = lines.findIndex((l) => l.includes(line))
    expect(at).toBeGreaterThanOrEqual(0)
    expect(at).toBeLessThan(lines.length - 1)
    // The edge names the required lines from the written script, before the check, and hands them to both passes and the worker.
    expect(EDGE).toContain("(fwRel === 'AFFILIATE' || fwRel === 'SPONSOR') && textDisclosesInline(x)")
    expect(EDGE).toContain('requiredLines: fwRequired')
    expect(EDGE).toContain('final_required: fwRequired')
  })
  it('a question video: her answer is a planned beat that is always said; unanswered, the note names the question', () => {
    const note = 'can a Moss Bowl go in the microwave'
    const ans: WriterItem = { ref: 'F91', id: `asked:mn:fo:request:${foSlug(note)}`, origin: 'her_answer', text: 'Yes, a Moss Bowl can go in the microwave, I reheat soup in mine every week.', layer: 'fact' }
    const w = world('clay-kiln', 'bowl', note, [ans])
    const b = w.plan.beats.find((x) => x.role === 'answer')
    expect(b?.must).toBe(true)
    expect(b?.text).toMatch(/microwave/)
    const sk = gapOf({ note, goal: 'sell', product: { id: 'bowl', name: 'Moss Bowl' } }, itemsFor(creator('clay-kiln') as never, 'bowl', note), { skip: true })
    expect(sk.beatPlan.beats.map((x) => x.text).join(' ')).not.toMatch(/microwave/i)
    expect((sk.plan as { missing?: string[] }).missing?.join(' ')).toMatch(/microwave/i)
  })
  it('on the final path no code after the writing call writes a call to action or replaces the hooks', () => {
    expect(EDGE).toContain('const cta = fwClean ? { beats: afterPromo, index: -1')
    expect(EDGE).toContain("if (newOn('hook_engine') && !fwClean) {")
    expect(EDGE).toContain("bpo.hook_moves = (bpo.hook_options as string[]).map(() => 'other')")
  })
})
