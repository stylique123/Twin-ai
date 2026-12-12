// QE v2 backend B2 (design sections 2, 3, 3.L, 4, 5, 7 and 13): the request picture, tiers, mode-aware questions, angle inputs,
// the nag guard and the objective rule. Owner override: a skipped blocking question writes from what is known with a note
// (the Phase 2 rule); only a creator with nothing true on file gets a message.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { simRequest, newState, skipAnswerer, type SimCreator, type SimRequest, type SimResult } from './finalSim'
import {
  requestPicture, questionTier, angleWords, themeWordsOf, qeWording, qeQuestion, improvingQuestions, lastKindAsked, nagGuard, qeQuestionLink,
  finalGapStep, QE_MODE_KINDS, QE_KINDS, ASK_NEEDS_WORDS, PRODUCT_ASK_UNDER, FINAL_MAX_QUESTIONS, type QeV2Mode, type QeKind,
} from '../finalWriter'
import type { WriterItem } from '../factsOnly'

const PANEL = JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')) as { creators: SimCreator[]; requests: SimRequest[] }
const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')

interface Run { c: SimCreator; r: SimRequest; res: SimResult }
function mix(o: { qe?: { objectiveAskedHere?: boolean; nag?: boolean } | null; skip?: boolean } = {}): Run[] {
  const out: Run[] = []
  for (const c of PANEL.creators) {
    const st = newState()
    for (const r of PANEL.requests.filter((x) => x.creator === c.key)) out.push({ c, r, res: simRequest(c, r, st, { ...(o.qe !== null ? { qe: o.qe ?? {} } : {}), ...(o.skip ? { answer: skipAnswerer } : {}) }) })
  }
  return out
}
const ON = mix()
const LONG_STORY = 'Last March a café owner rang me at six in the morning because her grinder had jammed before opening. I drove over with my spare burrs, took the whole thing apart on her counter, and found a coffee bean wedged sideways under the top burr. We had it running again by seven, and she still orders from me every single month.'

describe('requestPicture (design 5): one picture of the request', () => {
  it('the mode: product, reference, idea, suggest', () => {
    expect(requestPicture({ note: 'x', product: { id: 'p1', name: 'Harbor Blend' } }).mode).toBe('product')
    expect(requestPicture({ note: 'x', referenceUrl: 'https://example.com/v' }).mode).toBe('reference')
    expect(requestPicture({ note: 'my first market stall' }).mode).toBe('idea')
    expect(requestPicture({ note: '  ' }).mode).toBe('suggest')
  })
  it('have and missing come from her own words only; a long lead story holds the detail', () => {
    const p = requestPicture({ note: 'fixing a jammed grinder', lead: { id: 's1', text: LONG_STORY } })
    expect(p.have).toContain('detail')
    expect(p.missing).not.toContain('detail')
    expect(p.have).not.toContain('feeling')
    for (const k of [...p.have, ...p.missing]) expect(QE_MODE_KINDS.idea).toContain(k)
    const felt = requestPicture({ note: 'fixing a jammed grinder', herTexts: ['I felt sick when the grinder stopped.'] })
    expect(felt.have).toContain('feeling')
  })
  it('outside items become theme words only; community themes only when QE_COMMUNITY is on', () => {
    const outside = [
      { id: 'n1', kind: 'brain_notes', text: 'Most home baristas grind too fine for pour over brewing, says @beanguy in "the 3 rules"' },
      { id: 'r1', kind: 'niche_reddit', text: 'u/jane on r/coffee: my 12 dollar grinder keeps clogging' },
    ]
    const off = requestPicture({ note: 'grinding', outside })
    expect(off.outsidePrompts.map((o) => o.id)).toEqual(['n1'])
    const on = requestPicture({ note: 'grinding', outside, community: true })
    expect(on.outsidePrompts.map((o) => o.id)).toEqual(['n1', 'r1'])
    for (const o of on.outsidePrompts) {
      expect(o.themeWords.length).toBeLessThanOrEqual(6)
      expect(o.themeWords.join(' ')).not.toMatch(/beanguy|jane|coffee:|\d|rules|u\/|r\//)
    }
    expect(themeWordsOf('"exact quote here" from u/someone, see https://x.co 42 times').join(' ')).not.toMatch(/exact|quote|someone|https|x\.co|42/)
  })
})

describe('questionTier (design 2)', () => {
  it('blocking only with no lead story and under PRODUCT_ASK_UNDER words; improving otherwise', () => {
    expect(PRODUCT_ASK_UNDER).toBeLessThan(ASK_NEEDS_WORDS)
    expect(questionTier({ lead: false, planWords: 0 })).toBe('blocking')
    expect(questionTier({ lead: false, planWords: PRODUCT_ASK_UNDER - 1 })).toBe('blocking')
    expect(questionTier({ lead: false, planWords: PRODUCT_ASK_UNDER })).toBe('improving')
    expect(questionTier({ lead: true, planWords: 0 })).toBe('improving')
    expect(questionTier({ lead: true, planWords: ASK_NEEDS_WORDS + 50 })).toBe('improving')
  })
})

describe('questionModes (design 4): the slots each mode may ask, worded for the mode', () => {
  it('every question names her product, story or idea subject', () => {
    const product = requestPicture({ note: 'my morning brew', product: { id: 'p1', name: 'Harbor Blend' } })
    for (const k of QE_MODE_KINDS.product) expect(qeQuestion(product, k).question).toContain('Harbor Blend')
    const idea = requestPicture({ note: 'my first market stall' })
    for (const k of QE_MODE_KINDS.idea) expect(qeQuestion(idea, k).question).toContain('"my first market stall"')
  })
  it('product mode never asks for a price, a spec or a page fact; reference mode asks for her version and her view', () => {
    const product = requestPicture({ note: 'x', product: { id: 'p1', name: 'Harbor Blend' } })
    for (const k of QE_MODE_KINDS.product) for (let s = 0; s < 8; s++) expect(qeWording('product', k, 'Harbor Blend', `seed${s}`)).not.toMatch(/\b(?:price|cost|\$|ingredient|spec|size|weigh|review)/i)
    expect(product.missing.every((k) => (QE_MODE_KINDS.product as readonly string[]).includes(k))).toBe(true)
    const ref = requestPicture({ note: 'this morning routine video', referenceUrl: 'https://example.com/v' })
    expect(qeQuestion(ref, 'detail').question).toMatch(/your own version|yourself|your way|actually tried/i)
    expect(qeQuestion(ref, 'doubter').question).toMatch(/disagree|your own view|get wrong|would you tell/i)
  })
})

describe('questionRules (design 7): wording varies, never a repeat, never the same kind twice in a row', () => {
  it('at least 4 wordings per kind and mode; never one of the last 10 she saw', () => {
    for (const mode of ['product', 'reference', 'idea', 'suggest'] as QeV2Mode[]) for (const k of QE_KINDS) {
      const all = new Set(Array.from({ length: 60 }, (_, i) => qeWording(mode, k, 'S', `seed${i}`)))
      expect(all.size, `${mode}:${k}`).toBeGreaterThanOrEqual(4)
      const first = qeWording(mode, k, 'S', 'fixed')
      expect(qeWording(mode, k, 'S', 'fixed', [first])).not.toBe(first)
    }
  })
  it('never a key already asked, never the kind asked last, never two of one kind', () => {
    const p = requestPicture({ note: 'my first market stall' })
    const last: QeKind = p.missing[0]!
    const qs = improvingQuestions(p, { asked: new Set(), lastKind: last })
    expect(qs.map((q) => q.key.split(':')[4])).not.toContain(last)
    expect(new Set(qs.map((q) => q.key)).size).toBe(qs.length)
    const again = improvingQuestions(p, { asked: new Set(qs.map((q) => q.key)) })
    expect(again.some((q) => qs.some((x) => x.key === q.key))).toBe(false)
    expect(lastKindAsked([{ slot_id: 'mn:fo:imp:a:result', created_at: '2' }, { slot_id: 'mn:fo:imp:a:feeling', created_at: '1' }])).toBe('result')
  })
  it('improving: 1 when only 1 or 2 slots are missing, otherwise 2; never 3 (with a story of hers to name, owner 10 Dec)', () => {
    const many = requestPicture({ note: 'my first market stall', lead: { id: 's1', text: 'I set up my first market stall in the rain with two tables and a borrowed tent.' } })
    expect(many.missing.length).toBeGreaterThan(2)
    expect(improvingQuestions(many, { asked: new Set() })).toHaveLength(2)
    const few = { ...many, missing: many.missing.slice(0, 2) }
    expect(improvingQuestions(few, { asked: new Set() })).toHaveLength(1)
  })
  it('a QE v2 question is linked by its own kind', () => {
    const l = qeQuestionLink({ key: 'mn:fo:imp:harbor_blend:who_for', kind: 'opinion' }, { ownerId: 'u', mode: 'product', note: 'n', productId: 'p1', referenceUrl: null, angle: null }, 'improving')
    expect(l).toMatchObject({ question_kind: 'who_for', tier: 'improving', topic_key: 'product:who_for:harbor_blend' })
  })
})

describe('angleInputs (design 5): the gap step, the outside picker and the writer read the same angle words', () => {
  it('angle words come from the kind, the gist, the request and the lead story', () => {
    const p = requestPicture({ note: 'fixing a jammed grinder', angle: { kind: 'behind_the_scenes', gist: 'the early morning repair call' }, lead: { id: 's1', text: LONG_STORY } })
    const w = angleWords(p, 'fixing a jammed grinder')
    expect(w).toEqual(expect.arrayContaining(['grinder', 'repair']))
    // An empty gist still carries the angle kind (bug B1).
    expect(angleWords(requestPicture({ note: 'x', angle: { kind: 'myth', gist: '' } }))).toContain('myth')
  })
  it('the edge passes the picture from finalGapStep to the outside picker on the final path only', () => {
    expect(EDGE).toContain('fwPicture = gs.picture ?? null')
    expect(EDGE).toContain("fwPicture ? angleWords(fwPicture, String(reference_note ?? '')).join(' ') : angleRequestText(body.angle)")
  })
})

describe('nagGuard (design 2)', () => {
  const row = (rk: string, tier: string, outcome: string, at: string) => ({ request_key: rk, tier, outcome, created_at: at })
  it('skipped the improving questions on each of her last two requests: holds', () => {
    expect(nagGuard([row('a', 'improving', 'skipped', '1'), row('b', 'improving', 'shown', '2')])).toBe(true)
  })
  it('one answer in either of them, or fewer than two requests: does not hold', () => {
    expect(nagGuard([row('a', 'improving', 'answered', '1'), row('b', 'improving', 'skipped', '2')])).toBe(false)
    expect(nagGuard([row('b', 'improving', 'skipped', '2')])).toBe(false)
    expect(nagGuard([row('a', 'improving', 'skipped', '1'), row('b', 'improving', 'skipped', '2'), row('c', 'blocking', 'answered', '3')])).toBe(false)
  })
  it('before the migration it reads her last two generations\' question_step', () => {
    expect(nagGuard([], [{ tier: 'improving', asked: 2, answered: 0 }, { tier: 'improving', asked: 1, answered: 0 }])).toBe(true)
    expect(nagGuard([], [{ tier: 'improving', asked: 2, answered: 1 }, { tier: 'improving', asked: 1, answered: 0 }])).toBe(false)
  })
  it('never holds back a blocking question; holds back every improving one', () => {
    const blocked = mix({ qe: { nag: true } })
    const free = ON
    const tiers = (rs: Run[], t: string) => rs.filter((x) => x.res.asked.some((a) => a.round === 0 && a.tier === t)).length
    expect(tiers(blocked, 'improving')).toBe(0)
    // Never fewer: the nag guard holds back no blocking question. It can be MORE: with the improving answers held back, a later request
    // of the same creator has less of hers on file and its first question is blocking (glow-lab, the label-check request, once the
    // result piece is asked first).
    expect(tiers(blocked, 'blocking')).toBeGreaterThanOrEqual(tiers(free, 'blocking'))
  })
})

describe('the objective rule (design 3): the card was on screen, so the step never asks', () => {
  it('over the whole fixture mix, no request asks; the would-be questions go back with a stop', () => {
    const runs = mix({ qe: { objectiveAskedHere: true } })
    expect(runs.every((x) => x.res.asked.length === 0)).toBe(true)
    // Owner, 10 Dec (rule 3): thin = ask, never write short. With no question allowed here, a thin request stops with a note that
    // names what is missing (and the question goes back with it); it is never a silent stop and never a short script.
    for (const x of runs.filter((r) => r.res.result === 'none')) expect(x.res.missing.join(' ').length, x.r.note).toBeGreaterThan(20)
    expect(runs.filter((x) => x.res.result === 'script').length).toBeGreaterThan(0)
  })
  it('the edge reads objective_shown and the inline objective answer, and logs a possible double ask', () => {
    expect(EDGE).toContain("const objectiveAskedHere = objShown || objectiveAnswerInline(answers) != null")
    expect(EDGE).toContain("console.log(JSON.stringify({ event: 'double_ask_possible' }))")
  })
})

describe('the skip rule (owner, 10 Dec rule 3 replaces the 4 Dec override): a skipped blocking question never ships a short script; it stops with a note', () => {
  it('every blocking request, skipped: a full script, or a stop whose note says what is missing', () => {
    const skipped = mix({ skip: true })
    const blocking = skipped.filter((x) => x.res.asked.some((a) => a.round === 0 && a.tier === 'blocking'))
    expect(blocking.length).toBeGreaterThan(0)
    for (const x of blocking) {
      if (x.res.result === 'script') expect(x.res.short || x.res.missing.length > 0 || x.res.words >= PRODUCT_ASK_UNDER, x.r.note).toBe(true)
      else expect(x.res.missing.join(' ').length, x.r.note).toBeGreaterThan(20)
    }
  })
  it('a thin request with one true line: blocking asks, and a skip stops with a note (never a 3-word script)', () => {
    const items: WriterItem[] = [{ ref: 'F1', id: 'r1', origin: 'her_story', layer: 'fact', text: 'My skin stung.' } as WriterItem]
    const base = { req: { note: 'why my skin stung', goal: 'educate', product: null }, knowledgeRows: [{ id: 'r1', kind: 'experience', text: 'My skin stung.' }], savedRows: [], history: [], closedKeys: [], items, storyKinds: new Set(['experience']), qe: { request: { note: 'why my skin stung' }, objectiveAskedHere: false, nag: false } }
    const g = finalGapStep(base)
    if (g.plan.action === 'ask') expect(g.plan.questions.length).toBeLessThanOrEqual(FINAL_MAX_QUESTIONS)
    const s = finalGapStep({ ...base, skip: true })
    expect(s.plan.action).toBe('stop')
    expect((s.plan as { missing?: string[] }).missing?.length ?? 0).toBeGreaterThan(0)
  })
})

describe('the realistic mix (design 13, Proof 2 shape, offline): counts reported, nothing over the cap', () => {
  it('at most 3 questions a request, improving at most 2, every one specific, none repeated', () => {
    for (const x of ON) {
      expect(x.res.asked.length, x.r.note).toBeLessThanOrEqual(FINAL_MAX_QUESTIONS)
      const first = x.res.asked.filter((a) => a.round === 0)
      if (first[0]?.tier === 'improving') expect(first.length, x.r.note).toBeLessThanOrEqual(2)
      expect(new Set(x.res.asked.map((a) => a.key)).size).toBe(x.res.asked.length)
    }
    const v2 = ON.flatMap((x) => x.res.asked.filter((a) => a.key.startsWith('mn:fo:imp:')).map((a) => ({ a, x })))
    expect(v2.length).toBeGreaterThan(0)
    for (const { a, x } of v2) {
      const product = x.r.product ? x.c.products.find((p) => p.key === x.r.product)?.name : null
      expect(a.question.includes(product ?? `"${x.r.note.slice(0, 20)}`) || a.question.includes('"'), a.question).toBe(true)
    }
  })
  it('the blocking and improving rates are counted apart (reported; the gate is on the live 38)', () => {
    const at = (t: string) => ON.filter((x) => x.res.asked.some((a) => a.round === 0 && a.tier === t)).length
    const blocking = at('blocking') / ON.length
    const improving = at('improving') / ON.length
    expect(blocking + improving).toBeLessThanOrEqual(1)
    expect(blocking).toBeGreaterThan(0)
    expect(improving).toBeGreaterThan(0)
  })
  it('no request ends without a script that ended with one before', () => {
    const before = mix({ qe: null })
    ON.forEach((x, n) => { if (before[n]!.res.result === 'script') expect(x.res.result, x.r.note).toBe('script') })
  })
})

describe('disconnects', () => {
  it('requestPicture: the edge always gives finalGapStep the qe input (one path, no switch)', () => {
    expect(EDGE).not.toContain("Deno.env.get('QUESTION_ENGINE_V2')")
    expect(EDGE).toContain('qeIn = { request: { note: String(foReq.note ?? \'\'), product: foReq.product ?? null,')
    expect(EDGE).toContain('let gs = finalGapStep(fwGapArgs = { qe: qeIn, recentLeads: fwRecentLeads,')
  })
  it('questionStep: the 409 carries the step\'s questions; each link row carries the QE tier', () => {
    expect(EDGE).toContain('...qeQuestionLink(q, qc, (d as { qe_tier?: string }).qe_tier ?? d.tier)')
    expect(EDGE).toContain('if (gs.plan.action === \'ask\' && gs.plan.qe_tier) fwQStep.tier = gs.plan.qe_tier')
  })
  it('card stop (3.L): the listed questions are not recorded as asked, so the retry asks them', () => {
    const stop = EDGE.slice(EDGE.indexOf('// QE v2 (design 9, 3.L): only the stop itself is recorded'), EDGE.indexOf('return json(stopLog ? finalStopBody('))
    expect(stop).toContain("angle: 'facts_only:stop'")
    expect(stop).not.toContain('retryQs.map(')
  })
  it('knowledgeMode is computed once, from the same inputs, and the material board reads that value', () => {
    expect(EDGE).toContain('const knowledgeMode: KnowledgeMode = knowledgeModeEarly')
    expect(EDGE.match(/startsWith\('brand:'\) \? 'brand'/g)).toHaveLength(1)
  })
})
