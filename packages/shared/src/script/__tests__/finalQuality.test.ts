// THE FINAL WRITER, quality round (after compare-3). One test group per fix;
// each replays a line that SHIPPED in compare-3 and fails if it comes back.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { type WriterItem, foSlug } from '../factsOnly'
import {
  buildBeatPlan, checkAgainstPlan, selectStories, storyLikeText, sayableProductFact, HOOK_WHOLE_MAX_WORDS,
  finishScript, buildHooks, hookOk, stripFillers, fillersIn, brokenSentence, clippedLine, nearDuplicate, requestUnanswered, fitsTopic, HOOK_MAX_WORDS,
} from '../finalWriter'
import { itemsFor } from './finalCheckCompare2.test'

type Creator = Parameters<typeof itemsFor>[0]
const panel = JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')) as { creators: Creator[]; requests: Array<{ creator: string; product?: string; note: string }> }
const BUDGET = { words: 140, min: 119, max: 154 }
const SPRINT = { words: 70, min: 60, max: 77 }
const wc = (t: string) => t.split(/\s+/).filter(Boolean).length

export function world(creator: string, target: string | null, note: string, extra: WriterItem[] = [], budget = BUDGET) {
  const c = panel.creators.find((x) => x.key === creator)!
  const items = [...itemsFor(c, target, note), ...extra]
  const stories = items.filter((it) => it.layer === 'fact' && !it.profile && it.id !== 'note' && (it.origin === 'her_story' || (it.origin === 'her_fact' && storyLikeText(it.text))))
  const products = (c.products ?? []).map((p) => ({ id: p.key, name: p.name }))
  const product = target ? products.find((p) => p.id === target)! : null
  const sel = selectStories(stories.map((s) => ({ id: s.id, text: s.text })), note, { product, products })
  const storyOf = new Map(stories.filter((s) => s.origin !== 'her_story').map((s) => [s.id, s.id]))
  const plan = buildBeatPlan(items, { sel, note, product, products, budget, storyOf, answerIds: extra.map((e) => e.id) })
  const name = products.find((p) => p.id === plan.product)?.name ?? null
  const ckOpts = { targetProductId: plan.product ?? target, products, note }
  /** The script when the writing call fails: her planned beats, checked and finished. */
  const fromPlan = () => {
    const ck = checkAgainstPlan(plan.beats.map((b) => ({ section: 'Body', line: b.text, source_ids: [b.source] })), plan, items, ckOpts)
    return finishScript(ck.beats, plan, { productName: name }).beats.map((b) => String(b.line ?? ''))
  }
  return { items, sel, plan, products, name, ckOpts, fromPlan }
}
const beat = (line: string, source?: string) => ({ section: 'Body', line, ...(source ? { source_ids: [source] } : {}) })
const allCreators = panel.creators.map((c) => c.key)

describe('1. hooks: from her beats, one short line, traced', () => {
  it('every option is one line (a cut piece of 14 words or fewer, or her whole sentence up to 24) with no filler start, for every creator', () => {
    for (const key of allCreators) {
      const c = panel.creators.find((x) => x.key === key)!
      for (const target of [null, ...(c.products ?? []).map((p) => p.key)]) {
        const w = world(key, target, target ? (c.products ?? []).find((p) => p.key === target)!.name : 'my story')
        const hooks = buildHooks(w.plan, w.items, [], w.ckOpts)
        for (const h of hooks) {
          expect(wc(h), h).toBeLessThanOrEqual(HOOK_WHOLE_MAX_WORDS)
          expect(h, h).not.toMatch(/^(?:I think|In my experience|Honestly)\b/i)
          expect(fillersIn(h), h).toEqual([])
          expect(hookOk(h), h).toBe(true)
        }
        expect(new Set(hooks.map((h) => h.toLowerCase())).size).toBe(hooks.length)
        expect(hooks.length).toBeLessThanOrEqual(8)
      }
    }
  })
  it('more than the old two options when her material allows (Clay & Kiln, FlowDesk)', () => {
    const w = world('clay-kiln', null, 'my first kiln load')
    expect(buildHooks(w.plan, w.items, [], w.ckOpts).length).toBeGreaterThanOrEqual(3)
    const f = world('flowdesk', 'flowdesk', 'FlowDesk')
    expect(buildHooks(f.plan, f.items, [], f.ckOpts).length).toBeGreaterThanOrEqual(3)
  })
  it('a product spec line is never a hook; a pasted run-on is trimmed or dropped (compare-3 requests 67, 69, 4)', () => {
    const w = world('glow-lab', 'melt-balm', 'Melt Balm')
    const hooks = buildHooks(w.plan, w.items, ['Melt Balm is $22 for a 90 g tin.', 'Melt Balm is a cleansing balm that rinses off with warm water.', 'When I read a label, I look for fragrance, parfum and essential oils first, then I patch-test on the inner arm for a few days before using it on my face.'], w.ckOpts)
    for (const h of hooks) { expect(h).not.toMatch(/\$22|rinses off/); expect(wc(h)).toBeLessThanOrEqual(HOOK_WHOLE_MAX_WORDS) }
  })
  it('a claim that is not hers is dropped by the same check as a script line', () => {
    const w = world('clay-kiln', null, 'my first kiln load')
    const hooks = buildHooks(w.plan, w.items, ['This one trick saved me nine thousand dollars.', 'Potters lose half their mugs to this mistake.'], w.ckOpts)
    expect(hooks.join(' ')).not.toMatch(/nine thousand|half their mugs/)
  })
  it('filler never opens or sits in a hook', () => {
    const w = world('clay-kiln', null, 'my first kiln load')
    const hooks = buildHooks(w.plan, w.items, ['Mind you, I felt sick opening that kiln.', 'I think a bare clay foot is honest, mind you.'], w.ckOpts)
    expect(hooks.join(' ')).not.toMatch(/mind you|^I think/im)
  })
})

describe('2. filler and tics', () => {
  it('strips her spoken filler and leaves a clean sentence', () => {
    expect(stripFillers("I think most small shops don't actually need a help desk, it's more like they need fewer repeat emails, that's kind of the whole point of FlowDesk honestly.")).toBe("I think most small shops don't actually need a help desk, it's more like they need fewer repeat emails.")
    expect(stripFillers('Mind you, I felt sick opening that kiln.')).toBe('I felt sick opening that kiln.')
    expect(stripFillers('I think a bare clay foot is honest, mind you, it shows what the mug is made of.')).toBe('I think a bare clay foot is honest, it shows what the mug is made of.')
    expect(stripFillers('Honestly, I was crushed every time a jar split.')).toBe('I was crushed every time a jar split.')
    expect(stripFillers("So the warm-up, it's like five minutes, and like, my back was done.")).toBe("So the warm-up, it's five minutes, and my back was done.")
    expect(stripFillers('What kind of mug is that?')).toBe('What kind of mug is that?')
  })
  it('at most once per script (compare-3 requests 16 and 17: "mind you" twice)', () => {
    const w = world('clay-kiln', null, 'why the bottom of a handmade mug is not glazed')
    const r = finishScript([beat('Mind you, I felt sick opening that kiln.'), beat('I think a bare clay foot is honest, mind you, it shows what the mug is made of.'), beat('Honestly, it was a mess.'), beat('Honestly, I learned to wax every foot.')], w.plan)
    const t = r.beats.map((b) => b.line).join(' ')
    expect((t.match(/mind you/gi)?.length ?? 0) + (t.match(/honestly/gi)?.length ?? 0)).toBeLessThanOrEqual(1)
  })
  it('a phrase her last script used is not in the next one', () => {
    const w = world('clay-kiln', null, 'clay')
    const r = finishScript([beat('Mind you, I felt sick opening that kiln.'), beat('I waxed every foot after that.')], w.plan, { rested: fillersIn('I spent a whole evening, mind you, grinding glaze.') })
    expect(r.beats.map((b) => b.line).join(' ')).not.toMatch(/mind you/i)
  })
})

describe('3. duplicates', () => {
  it('the FlowDesk "help desk" line is said once (compare-3 request 44)', () => {
    const w = world('flowdesk', 'flowdesk', 'a shop inbox before and after FlowDesk')
    const r = finishScript([
      beat('Most small shops do not need a help desk. They need fewer repeat emails.'),
      beat('FlowDesk is a shared inbox that turns each email into a card on a board.'),
      beat('Most small shops do not need a help desk. They need fewer repeat emails.'),
      beat("I think most small shops don't actually need a help desk, it's more like they need fewer repeat emails, that's kind of the whole point of FlowDesk honestly."),
    ], w.plan, { productName: 'FlowDesk' })
    const t = r.beats.map((b) => b.line).join(' ')
    expect(t.match(/help desk/gi)?.length).toBe(1)
    expect(r.record.duplicates).toBeGreaterThanOrEqual(2)
  })
  it('"We counted. We counted." is said once, and her number comes back (compare-3 request 71)', () => {
    const w = world('flowdesk', null, 'we counted our own support email and wrote five saved replies')
    expect(w.plan.beats.some((b) => /We counted/.test(b.text))).toBe(true)
    const r = finishScript([beat('We counted. We counted. Forty percent of our own support email was the same a few questions. So we wrote five saved replies. Inbox halved.')], w.plan)
    const t = String(r.beats[0]!.line)
    expect(t.match(/We counted/g)?.length).toBe(1)
    expect(t).not.toMatch(/the same a few/)
  })
  it('a product sentence does not repeat; a hook-length echo of the next line goes (requests 16, 48)', () => {
    const w = world('clay-kiln', null, 'why the bottom of a handmade mug is not glazed')
    const r = finishScript([beat('My first kiln load had every mug glued to the shelf.'), beat('My first kiln load came out with every mug glued to the shelf because I glazed the bottoms.')], w.plan)
    expect(r.beats.length).toBe(1)
    expect(String(r.beats[0]!.line)).toMatch(/because I glazed the bottoms/)
    expect(nearDuplicate('I unpicked it twice.', 'The first scarf took a whole winter.')).toBe(false)
  })
  it('the plan itself never holds the same thing twice', () => {
    for (const key of allCreators) {
      const c = panel.creators.find((x) => x.key === key)!
      for (const target of [null, ...(c.products ?? []).map((p) => p.key)]) {
        const beats = world(key, target, target ?? 'my work').plan.beats.filter((b) => b.role !== 'cta')
        for (let i = 0; i < beats.length; i++) for (let j = i + 1; j < beats.length; j++) expect(nearDuplicate(beats[i]!.text, beats[j]!.text), `${key}: ${beats[i]!.text} | ${beats[j]!.text}`).toBe(false)
      }
    }
  })
})

describe('4. broken sentences', () => {
  it('"comes in a holds about 20 oz" is fixed at the template (compare-3 requests 38, 42)', () => {
    expect(sayableProductFact('Holds about 20 oz', 'Moss Bowl', 'size')).toBe('Moss Bowl holds about 20 oz.')
    expect(sayableProductFact('14-day free trial with no card needed', 'FlowDesk')).toBe('FlowDesk has a 14-day free trial with no card needed.')
    expect(sayableProductFact('Saved replies for the questions your shop gets every week', 'FlowDesk')).toBe('FlowDesk has saved replies for the questions your shop gets every week.')
  })
  it('a step is said as given and a sentence-shaped size is not a container (baseline 6 Dec, Quiet Chain Wax)', () => {
    expect(sayableProductFact('Rub on a clean chain and leave it overnight', 'Quiet Chain Wax', 'process_step')).toBe('Rub on a clean chain and leave it overnight.')
    expect(sayableProductFact('One tin covers about ten chains', 'Quiet Chain Wax', 'size')).toBe('One tin covers about ten chains.')
    expect(sayableProductFact('Serves 4', 'Harbor Blend', 'size')).toBe('Harbor Blend serves 4.')
    // Unchanged: a container size and a step that names its product.
    expect(sayableProductFact('50 ml glass jar', 'Calm Cream', 'size')).toBe('Calm Cream comes in a 50 ml glass jar.')
    expect(sayableProductFact('Harbor Blend beans are roasted on Tuesdays', 'Harbor Blend', 'process_step')).toBe('Harbor Blend beans are roasted on Tuesdays.')
  })
  it('every fact line of every product in the fixture is grammatical', () => {
    for (const c of panel.creators) for (const p of (c.products ?? []) as Array<{ key: string; name: string }>) {
      const w = world(c.key, p.key, p.name)
      for (const b of w.plan.beats.filter((x) => x.role === 'product')) {
        expect(brokenSentence(b.text), b.text).toBeNull()
        expect(b.text, b.text).not.toMatch(/\bis (?:a )?\d+-day\b|\bis saved replies\b|\bcomes in a (?:holds|is|comes|one|each)\b|\bcomes in a \w+ \w+ (?:covers|serves|feeds)\b|\bis (?:rub|apply|leave|grind|pour|wash|spray|wipe)\b/i)
      }
    }
  })
  it('the check finds "a holds", a line that stops on "is a", and a stray clipped line', () => {
    expect(brokenSentence('Moss Bowl comes in a holds about 20 oz.')).toBe('article_then_verb')
    expect(brokenSentence('FlowDesk is a.')).toBe('stops_short')
    expect(brokenSentence('Forty percent was the same a few questions.')).toBe('doubled_article')
    expect(brokenSentence('I think a bare clay foot is honest, it shows what the mug is made of.')).toBeNull()
    expect(brokenSentence('I know what it is.')).toBeNull()
    expect(clippedLine('Last spring, over two weeks.')).toBe(true)
    expect(clippedLine('Annoyed. Then stubborn.')).toBe(true)
    expect(clippedLine('I unpicked it twice.')).toBe(false)
  })
  it('a broken or clipped line does not ship on its own (compare-3 requests 37, 38)', () => {
    const w = world('clay-kiln', 'bowl', 'Moss Bowl')
    const pf = w.plan.beats.find((b) => b.role === 'product')!
    const r = finishScript([beat('Moss Bowl comes in a holds about 20 oz.', pf.source), beat('I glazed the first one twice.'), beat('Last spring, over two weeks.')], w.plan, { productName: 'Moss Bowl' })
    for (const b of r.beats) { expect(brokenSentence(String(b.line))).toBeNull(); expect(clippedLine(String(b.line))).toBe(false) }
  })
})

describe('5. order and ending', () => {
  // Owner, 4 Dec (fix 11): product facts stay in ONE block near the end. The older rule that moved one of her lines behind the product block is gone.
  it('the plan keeps the product facts in one block, last before the call to action', () => {
    for (const c of panel.creators) for (const p of (c.products ?? []) as Array<{ key: string; name: string }>) {
      const beats = world(c.key, p.key, p.name).plan.beats
      if (beats.some((b) => b.role === 'cta')) expect(beats[beats.length - 1]!.role).toBe('cta')
      const roles = beats.filter((b) => b.role !== 'cta').map((b) => b.role)
      const first = roles.indexOf('product')
      if (first >= 0) expect(roles.slice(first).every((r) => r === 'product'), `${c.key}/${p.key}: ${roles.join(',')}`).toBe(true)
    }
  })
  it('an answer never comes before the story it belongs to; a clipped answer with no verb is dropped, never glued (request 57; owner, 10 Dec rule 5)', () => {
    const w = world('flowdesk', null, 'the support email that changed how we built FlowDesk')
    const lead = w.plan.beats.find((b) => b.role === 'lead')!
    const fake = { ...w.plan, beats: [...w.plan.beats, { n: 99, role: 'answer' as const, source: 'ans1', ref: 'F99', origin: 'her_answer', text: 'Annoyed. Then stubborn.', story: lead.story ?? null, must: true }] }
    const r = finishScript([beat('Annoyed. Then stubborn.', 'ans1'), beat(lead.text, lead.source)], fake)
    expect(r.beats.length).toBe(1)
    expect(String(r.beats[0]!.line)).toBe(lead.text)
  })
  it('the product is not named line after line', () => {
    const w = world('flowdesk', 'flowdesk', 'FlowDesk')
    const t = w.fromPlan().join(' ')
    expect(t).not.toMatch(/FlowDesk (?:is|has) [^.]*\. FlowDesk (?:is|has) /)
  })
})

describe('6 and 7. the right feeling, the right offer', () => {
  it('a Calm Cream story closes on the Calm Cream link, not the first product in the list (compare-3 request 33)', () => {
    const w = world('glow-lab', 'melt-balm', 'what is new at Glow Lab this week')
    const leadText = w.items.find((it) => it.id === w.plan.lead)?.text ?? ''
    const cta = w.plan.beats.find((b) => b.role === 'cta')
    if (/calm cream/i.test(leadText)) { expect(w.plan.product).toBe('calm-cream'); if (cta) expect(cta.text).toMatch(/Calm Cream/) }
    if (cta) expect(cta.text).not.toMatch(new RegExp(w.plan.product === 'calm-cream' ? 'Melt Balm' : 'Calm Cream'))
  })
  it('the offer always belongs to the product the script is about', () => {
    for (const c of panel.creators) for (const p of (c.products ?? []) as Array<{ key: string; name: string }>) {
      const w = world(c.key, p.key, p.name)
      expect(w.plan.product).toBe(p.key)
      const cta = w.plan.beats.find((b) => b.role === 'cta')
      const offer = cta ? w.items.find((it) => it.id === cta.source) : null
      if (offer?.productId) expect(offer.productId).toBe(p.key)
      for (const b of w.plan.beats.filter((x) => x.role === 'product')) expect(w.items.find((it) => it.id === b.source)!.productId).toBe(p.key)
    }
  })
  it('a feeling saved for one story is not told in a script led by another, nor in a sell script for another product', () => {
    const fx = (lead: string) => {
      const c = panel.creators.find((x) => x.key === 'glow-lab')!
      const items = itemsFor(c, 'melt-balm', 'Melt Balm')
      const stories = items.filter((it) => it.origin === 'her_story')
      const calm = stories.find((s) => /calm cream/i.test(s.text))!
      const other = stories.find((s) => s.id !== calm.id)!
      const feeling: WriterItem = { ref: 'F90', id: 'feel-calm', origin: 'her_answer', text: 'I felt calm doing it, it made me trust the cream.', layer: 'fact' }
      const products = (c.products ?? []).map((p) => ({ id: p.key, name: p.name }))
      const sel = lead === 'other' ? { lead: other.id, support: calm.id, link: 'product' as const, others: [] } : { lead: calm.id, support: null, link: null, others: [] }
      return buildBeatPlan([...items, feeling], { sel, note: 'Melt Balm', product: products.find((p) => p.id === 'melt-balm')!, products, budget: BUDGET, storyOf: new Map([['feel-calm', calm.id]]) })
    }
    expect(fx('other').beats.map((b) => b.text).join(' ')).not.toMatch(/I felt calm doing it/)
    // Calm Cream story leading a script the request names Melt Balm for: the feeling stays out.
    expect(fx('calm').beats.map((b) => b.text).join(' ')).not.toMatch(/I felt calm doing it/)
  })
})

describe('8. length: her real beats, never padding', () => {
  it('with no lead story, only her lines about the request are planned; an unrelated story is not told to fill the length (owner, 4 Dec)', () => {
    const w = world('glow-lab', null, 'why fragrance-free matters for sensitive skin')
    expect(w.plan.words).toBeGreaterThanOrEqual(40)
    for (const b of w.plan.beats) expect(fitsTopic(w.items.find((it) => it.id === b.source)!.text, 'why fragrance-free matters for sensitive skin'), b.text).toBe(true)
    const texts = new Set(w.items.map((it) => it.id))
    for (const b of w.plan.beats) expect(texts.has(b.source)).toBe(true)
  })
  it('thin material ships short and honest: the plan holds only her items (Quiet Loom)', () => {
    const w = world('quiet-loom', 'scarf', 'Harbor Fog Scarf drop', [], SPRINT)
    for (const b of w.plan.beats) expect(w.items.some((it) => it.id === b.source)).toBe(true)
    expect(w.plan.words).toBeLessThanOrEqual(SPRINT.max)
  })
})

describe('9. a request that asks a question', () => {
  const c = panel.creators.find((x) => x.key === 'clay-kiln')!
  const note = 'can a Moss Bowl go in the microwave'
  const items = itemsFor(c, 'bowl', note)
  it('the microwave question is not answered by her material', () => {
    expect(requestUnanswered(note, items, ['Moss Bowl'])).toBe('microwave')
    expect(requestUnanswered('why the bottom of a handmade mug is not glazed', items, [])).toBeNull()
    expect(requestUnanswered('Tide Mug', items, ['Tide Mug'])).toBeNull()
  })
  it('the plan never writes around the question, and no hook asks it back', () => {
    const w = world('clay-kiln', 'bowl', note)
    expect(w.plan.unanswered).toBe('microwave')
    expect(w.plan.beats.map((b) => b.text).join(' ')).not.toMatch(/microwave/i)
    const r = finishScript([beat('Can a Moss Bowl go in the microwave?'), ...w.plan.beats.map((b) => beat(b.text, b.source))], w.plan, { productName: 'Moss Bowl' })
    expect(r.beats.map((b) => b.line).join(' ')).not.toMatch(/microwave/i)
    expect(buildHooks(w.plan, w.items, ['Can a Moss Bowl go in the microwave?'], w.ckOpts).join(' ')).not.toMatch(/microwave/i)
  })
  it('once she answers, her answer is in the plan', () => {
    const ans: WriterItem = { ref: 'F91', id: `asked:mn:fo:request:${foSlug(note)}`, origin: 'her_answer', text: 'Yes, a Moss Bowl can go in the microwave, I reheat soup in mine every week.', layer: 'fact' }
    const w = world('clay-kiln', 'bowl', note, [ans])
    expect(w.plan.unanswered).toBeNull()
    expect(w.plan.beats.map((b) => b.text).join(' ')).toMatch(/microwave/)
  })
})

describe('the edge and the worker run the quality pass on the final path only', () => {
  const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
  const WORKER = readFileSync(new URL('../../../../../worker/src/jobs/inventionRecheck.ts', import.meta.url), 'utf8')
  it('the edge finishes the checked script and builds the hooks in code, inside the final branch', () => {
    const a = EDGE.indexOf('if (finalNow() && fwPlan) {\n        // FINAL_WRITER: ONE check.')
    const b = EDGE.indexOf('      } else {\n        let foPolish: unknown = null')
    expect(a).toBeGreaterThan(0); expect(b).toBeGreaterThan(a)
    const block = EDGE.slice(a, b)
    expect(block).toContain('let fin = finishScript(polishFactsOnly(ck.beats')
    // Lane A: the plan's own lines go through the SAME check and finish when the writer came back thin.
    expect(block).toContain('const fin2 = finishScript(polishFactsOnly(ck2.beats')
    expect(block).toContain('bpo.hook_options = buildHooks(fwPlan, foItems, fwModelHooks, fwOpts, { opening: ')
    expect(EDGE.match(/finishScript\(/g)).toHaveLength(2)
    expect(EDGE.match(/buildHooks\(/g)).toHaveLength(1)
    // No model call was added for hooks: the builder is code, called with no await.
    expect(block).not.toMatch(/await\s+buildHooks|callOnce\(|callModel\(/)
  })
  it('the worker runs the same pass after its own check', () => {
    // One shared check (checkOnce): the worker's script, the server's script, and the viewers' revision all go through it.
    expect(WORKER.match(/finishScript\(polishFactsOnly\(/g)).toHaveLength(1)
    expect(WORKER).toContain('const first = checkOnce(bp.script as Array<Record<string, unknown>>, fctx)')
    expect(WORKER).toContain('extra.final_rested')
  })
})

describe('a short product fact is not a repeat of a longer one', () => {
  it('Quiet Loom scarf: two product facts close the story (owner, 8 Dec: one or two product lines, never a spec list)', () => {
    const w = world('quiet-loom', 'scarf', 'how a Harbor Fog Scarf gets made')
    const product = w.plan.beats.filter((b) => b.role === 'product').map((b) => b.text)
    expect(product.length).toBe(2)
    // Shorter than before (it was at least 50 words with every spec): under the length floor the final path now asks for more of her story.
    expect(w.plan.words).toBeGreaterThanOrEqual(30)
    expect(nearDuplicate('Harbor Fog Scarf is $85 per scarf.', 'Harbor Fog Scarf is about 180 cm long and 30 cm wide.')).toBe(false)
    expect(nearDuplicate('Harbor Fog Scarf is hand-woven from undyed wool.', 'Harbor Fog Scarf is $85 per scarf.')).toBe(false)
  })
})

describe('the finished script follows the plan order: story first, her closing line last', () => {
  it('a fact line the writer put first moves behind the story; section names stay in place', () => {
    const w = world('glow-lab', 'calm-cream', 'Calm Cream launch')
    const by = (role: string) => w.plan.beats.filter((b) => b.role === role)
    const lead = by('lead')[0]!, product = by('product')[0]!, cta = by('cta')[0]
    const beats = [
      { section: 'Hook', line: product.text, source_ids: [product.source] },
      { section: 'Body', line: lead.text, source_ids: [lead.source] },
      ...(cta ? [{ section: 'CTA', line: cta.text, source_ids: [cta.source] }] : []),
    ]
    const out = finishScript(beats, w.plan, { productName: w.name ?? undefined }).beats
    expect(String(out[0]!.line)).toBe(lead.text)
    expect(out[0]!.section).toBe('Hook')
    expect(String(out[1]!.line)).toBe(product.text)
    if (cta) expect(String(out[out.length - 1]!.line)).toBe(cta.text)
  })
})

describe('hooks are whole thoughts, never a cut-off list or a trailing action', () => {
  it('no hook from any fixture request ends mid-list or mid-action', () => {
    for (const r of panel.requests) {
      const w = world(r.creator, r.product ?? null, r.note)
      for (const h of buildHooks(w.plan, w.items, [], w.ckOpts)) {
        expect(hookOk(h), h).toBe(true)
        expect((h.match(/,/g) ?? []).length, h).toBeLessThan(2)
        expect(h, h).not.toMatch(/\b(?:picked up a mug, turned it over|spent a whole evening|I wax the foot|that promised|asking it)\.$/)
      }
    }
  })
  it('Maya: her market stall, the stale bag and her opinion all give a hook', () => {
    const w = world('mayas-coffee', null, 'how to tell if your coffee beans are stale')
    expect(buildHooks(w.plan, w.items, [], w.ckOpts).length).toBeGreaterThanOrEqual(3)
  })
})
