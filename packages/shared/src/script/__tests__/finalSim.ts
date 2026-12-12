// THE OFFLINE PLAN SIMULATOR OF THE FINAL WRITER (owner, 4 Dec, Phase 3).
// No model call. One request runs the same shared functions the edge runs, in
// the same order: the question step (finalGapStep, plan built once), her
// answers (from a fixture, or skipped), then the script from the plan through
// the single check, the finish, the refill and the hooks. A "voice" may stand
// in for the writing call to add the lines a model adds (an invented claim, a
// question to the viewer, a cut sentence), so the check is proved on them.
import { writerItems, polishFactsOnly, type WriterItem, type FoQuestion } from '../factsOnly'
import { buildLedger } from '../inventionGate'
import { STORY_KINDS, STORY_REST_AFTER } from '../storyRotation'
import {
  craftLineOk, craftTopic,
  finalGapStep, scriptFromPlan, checkAgainstPlan, finishScript, refillFromPlan, buildHooks, hookReport, finalScriptThin, metaInstruction,
  instructionLeak, namedProducts, productTagger, brokenSentence, sceneOnly, subjectAndVerb, spokenClause, nearDuplicate, saysBeat, hookOk, answerFitsRequest, requestNeed,
  FINAL_MAX_QUESTIONS, GENERIC_QUESTION, type BeatPlan, type GapStepResult,
  answerDetail, finalAfterCheckAsk, finalAfterCheckQuestion, finalFloorWords, finalMayAsk, recentLeadIds, scriptRepeatsRecent,
} from '../finalWriter'

export interface SimCreator {
  key: string
  stories: Array<{ kind: string; text: string; product?: string }>
  products: Array<{ key: string; name: string; offer?: string; facts: Array<{ field: string; value: string }> }>
  answers?: Record<string, string>
  piece_answers?: Array<Record<string, unknown>>
  /** Answers she would give when asked, by request note (simulator only): `{ note: { request?: string, story?: string, opinion?: string, steps?: string, moment?: string } }`. */
  sim_answers?: Record<string, Record<string, string>>
}
export interface SimRequest { creator: string; note: string; product?: string; goal?: string; angle?: string }
export interface SimState {
  history: Array<{ slot_id: string; outcome: string; wording: string; created_at: string }>
  saved: Array<{ id: string; text: string; source_ref: string }>
  /** Her last scripts, newest first (up to 5). */
  scripts: Array<{ lines: string[]; lead: string | null; support: string | null }>
  clock: number
}
export const newState = (): SimState => ({ history: [], saved: [], scripts: [], clock: 0 })
export type Answerer = (q: FoQuestion, c: SimCreator, r: SimRequest) => string | null
export const SKIP_TEXT = 'Nothing specific, keep it general.'
type Beat = { section: string; line: string; source_ids?: string[]; layer_tag?: string }
export interface SimResult {
  result: 'script' | 'none'
  /** Written from what is known, with a note of what was missing. */
  short: boolean
  missing: string[]
  lines: string[]
  hooks: string[]
  hook_report: { options: number; strong: number }
  words: number
  /** Every question asked in this request, in order, by round. */
  asked: Array<{ round: number; key: string; kind: string; question: string; answered: boolean; quick: boolean; tier?: string | null; after_check?: string | null }>
  rounds: number
  plan: BeatPlan | null
  gap: GapStepResult['gap']
  allowRepeats: boolean
  planCuts: BeatPlan['cuts'] | null
  items: WriterItem[]
  check: ReturnType<typeof checkAgainstPlan>['record'] | null
  refilled: number
  opening: string | null
  /** planCheck: the first round's fill (plan words before and after her own fitting lines were added). */
  fill?: { before: number; after: number; added: number } | null
  /** planCheck: the reasons the plan was asked about before writing. */
  plan_checks?: string[]
}

/** A fixture answer by the kind of the question (what a creator who knows the answer would type). */
export const fixtureAnswerer: Answerer = (q, c, r) => {
  const mine = c.sim_answers?.[r.note] ?? {}
  if (/^mn:fo:request:.*:again$/.test(q.key)) return mine.request_again ?? mine.request ?? null
  if (/^mn:fo:request:/.test(q.key)) return mine.request ?? null
  if (/^mn:fo:piece:[^:]+:more$/.test(q.key) && mine.more) return mine.more
  if (/^mn:fo:piece:/.test(q.key)) {
    const piece = q.key.split(':')[4] ?? ''
    const quoted = /In your story "([^"…]+)/.exec(q.question)?.[1] ?? ''
    const norm = (t: unknown) => String(t ?? '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
    const row = (c.piece_answers ?? []).find((x) => norm(x.story).startsWith(norm(quoted)))
    const v = row?.[piece]
    return typeof v === 'string' && v.trim() ? v : null
  }
  if (/^mn:fo:product:/.test(q.key)) return mine.moment ?? null
  if (/^mn:fo:story:/.test(q.key)) return mine.story ?? null
  if (/^mn:fo:opinion:/.test(q.key)) return mine.opinion ?? null
  if (/^mn:fo:steps:/.test(q.key)) return mine.steps ?? null
  if (/^mn:fo:product_fact:/.test(q.key)) return mine.product_fact ?? null
  return mine[q.kind] ?? null
}
export const skipAnswerer: Answerer = () => null

/** One request, start to end. `voice` stands in for the writing call (default: her planned beats, as planned). */
export function simRequest(c: SimCreator, r: SimRequest, state: SimState, o: { answer?: Answerer; skip?: boolean; voice?: (plan: BeatPlan) => Beat[]; modelHooks?: string[]; budget?: { words: number; min: number; max: number }; /** QE v2 on (design 2-5): the objective rule and the nag guard as given. */ qe?: { objectiveAskedHere?: boolean; nag?: boolean; referenceUrl?: string | null }; /** Owner, 8 Dec: the edge's after-check ask (off request, under the length floor, lead reused, a repeat). */ afterCheck?: { targetSeconds?: number }; /** Owner, 8 Dec (revisions): the edge's plan step: fill to the floor from her own lines, then check the PLAN before the writing call. */ planCheck?: { targetSeconds?: number } } = {}): SimResult {
  const answer = o.answer ?? fixtureAnswerer
  const products = c.products.map((p) => ({ id: p.key, name: p.name }))
  const product = r.product ? products.find((p) => p.id === r.product) ?? null : null
  const rows = [
    ...c.stories.map((s, i) => ({ id: `${c.key}-s${i}`, kind: s.kind, text: s.text, product_entity_id: s.product ?? null, basis: 'stated' })),
    // Answers saved in earlier requests are her knowledge now (source 'asked').
    ...state.saved.map((s) => ({ id: s.id, kind: 'answer', text: s.text, product_entity_id: null, basis: 'stated' })),
  ]
  const req = { note: r.note, goal: r.goal ?? null, product, angle: r.angle ?? null }
  const answers: Record<string, string> = {}
  const asked: SimResult['asked'] = []
  const recentLines = state.scripts.flatMap((s) => s.lines)
  const recentLeads = new Map<string, number>()
  const recent = new Map<string, number>()
  for (const s of state.scripts) {
    if (s.lead) { recentLeads.set(s.lead, (recentLeads.get(s.lead) ?? 0) + 1); recent.set(s.lead, (recent.get(s.lead) ?? 0) + 1) }
    if (s.support) recent.set(s.support, (recent.get(s.support) ?? 0) + 1)
  }
  let gs: GapStepResult | null = null
  let items: WriterItem[] = []
  let rounds = 0
  let fill: SimResult['fill'] = null
  const checks: string[] = []
  for (let pass = 0; ; pass++) {
  for (; rounds < 6; rounds++) {
    const ledger = buildLedger({ knowledge: rows, answers, note: r.note, products: c.products.map((p) => ({ id: p.key, name: p.name, offer: p.offer ?? '', knowledge: p.facts.map((f) => ({ field: f.field, value: f.value })) })), targetProductId: product?.id ?? null, offer: '', now: 0 } as never)
    items = writerItems(ledger)
    const real = Object.entries(answers).filter(([, v]) => !metaInstruction(v))
    const skipped = Object.values(answers).some((v) => metaInstruction(v))
    gs = finalGapStep({
      req, knowledgeRows: rows, savedRows: state.saved, history: state.history, products, items, ledger, storyKinds: STORY_KINDS, recent, recentLeads, restAfter: STORY_REST_AFTER,
      closedKeys: [...state.history.filter((h) => ['answered', 'skipped', 'filler'].includes(h.outcome)).map((h) => h.slot_id), ...state.saved.map((s) => s.source_ref.replace(/^asked:/, ''))],
      ...(o.qe ? { qe: { request: { note: r.note, product, referenceUrl: o.qe.referenceUrl ?? null, angle: r.angle ?? null }, objectiveAskedHere: o.qe.objectiveAskedHere === true, nag: o.qe.nag === true, seen: state.history.map((h) => h.wording) } } : {}),
      skip: o.skip === true || skipped, answeredHere: real.length > 0, askedHere: Object.keys(answers).length, answerIds: real.map(([k]) => `answer:${k}`), recentLines, budget: o.budget,
      ...(o.planCheck ? { floor: finalFloorWords(o.planCheck.targetSeconds ?? 60), usedLately: state.scripts.slice(0, 3).flatMap((s) => s.lines), leads3: recentLeadIds(state.scripts.map((x) => x.lead)) } : {}),
    })
    if (fill === null && gs.fill) fill = gs.fill
    if (gs.check) checks.push(gs.check)
    if (gs.plan.action !== 'ask') break
    for (const q of gs.plan.questions) {
      const a = o.skip ? null : answer(q, c, r)
      answers[q.key] = a ?? SKIP_TEXT
      state.history.push({ slot_id: q.key, outcome: a ? 'answered' : 'skipped', wording: q.question, created_at: String(++state.clock).padStart(6, '0') })
      asked.push({ round: rounds, key: q.key, kind: q.kind, question: q.question, answered: !!a, quick: !!q.quick?.length, tier: gs.plan.qe_tier ?? null })
    }
  }
  const base = { fill, plan_checks: checks, asked, rounds, gap: gs!.gap, allowRepeats: gs!.allowRepeats, items, planCuts: gs!.beatPlan.cuts ?? null }
  // Her real answers are saved, linked to the question that asked them.
  const saveAnswers = () => { for (const [k, v] of Object.entries(answers)) if (!metaInstruction(v)) state.saved.push({ id: `${c.key}-a${state.saved.length}`, text: v, source_ref: `asked:${k}` }) }
  if (gs!.plan.action !== 'write') {
    saveAnswers()
    return { ...base, result: 'none', short: false, missing: gs!.plan.action === 'stop' ? gs!.plan.missing ?? [] : [], lines: [], hooks: [], hook_report: { options: 0, strong: 0 }, words: 0, plan: gs!.beatPlan, check: null, refilled: 0, opening: null }
  }
  const plan = gs!.beatPlan
  const ckOpts = { targetProductId: plan.product ?? product?.id ?? null, products, note: r.note }
  const draft = o.voice ? o.voice(plan) : scriptFromPlan(plan)
  const ck = checkAgainstPlan(draft, plan, items, ckOpts)
  const name = products.find((p) => p.id === (plan.product ?? product?.id))?.name ?? null
  const fin = finishScript(polishFactsOnly(ck.beats, { keepOrdinals: true }).beats, plan, { productName: name, note: r.note, productNames: products.map((p) => p.name), recentOpenings: state.scripts.map((s) => s.lines[0] ?? '').filter(Boolean) })
  const rf = refillFromPlan(fin.beats, plan)
  const lines = rf.beats.map((b) => String(b.line ?? '')).filter(Boolean)
  const hooks = buildHooks(plan, items, o.modelHooks ?? [], ckOpts)
  const hr = hookReport(hooks)
  if (o.afterCheck) {
    const t0 = finalScriptThin(rf.beats)
    const ledBefore = recentLeadIds(state.scripts.map((x) => x.lead))
    const reason = finalAfterCheckAsk({ words: t0.words, thin: t0.thin, offRequest: !!ck.record.off_request || !!plan.unanswered, floor: finalFloorWords(o.afterCheck.targetSeconds ?? 60), mayAsk: finalMayAsk({ skip: o.skip === true || Object.values(answers).some((v) => metaInstruction(v)), askedHere: Object.keys(answers).length }), leadReused: !!plan.lead && ledBefore.has(plan.lead), repeats: scriptRepeatsRecent(rf.beats, recentLines) })
    const q = reason ? finalAfterCheckQuestion(reason, req, gs!.lead, { askedKeys: [...Object.keys(answers), ...state.history.map((h) => h.slot_id)], picture: gs!.picture ?? null, items, productNames: products.map((p) => p.name) }) : null
    if (q) {
      const a = answer(q, c, r)
      answers[q.key] = a ?? SKIP_TEXT
      state.history.push({ slot_id: q.key, outcome: a ? 'answered' : 'skipped', wording: q.question, created_at: String(++state.clock).padStart(6, '0') })
      asked.push({ round: rounds, key: q.key, kind: q.kind, question: q.question, answered: !!a, quick: !!q.quick?.length, tier: null, after_check: reason })
      continue
    }
  }
  saveAnswers()
  // THIN = ASK, NEVER WRITE (owner, 10 Dec), as on the edge: a finished script under the thin bar is not delivered; the stop says what is missing.
  if (finalScriptThin(rf.beats).thin) {
    return { ...base, result: 'none', short: false, missing: [...(gs!.plan.missing ?? []), `Only about ${finalScriptThin(rf.beats).words} words of your own fit this request. Tell one real story for it and it will be written.`], lines: [], hooks: [], hook_report: { options: 0, strong: 0 }, words: 0, plan, check: ck.record, refilled: rf.refilled, opening: null }
  }
  state.scripts.unshift({ lines, lead: plan.lead, support: plan.support })
  state.scripts.length = Math.min(state.scripts.length, 5)
  const thin = finalScriptThin(rf.beats)
  return { ...base, result: 'script', short: thin.thin || !!gs!.gap, missing: gs!.plan.missing ?? [], lines, hooks, hook_report: { options: hr.options, strong: hr.strong }, words: thin.words, plan, check: ck.record, refilled: rf.refilled, opening: fin.record.opening ?? null }
  }
}

const SENT = /(?<=[.!?])\s+/
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
/**
 * THE DEFECTS OF ONE RESULT, each one a count that must be 0 (owner, Phase 3):
 * leak, wrong product, link first, added colon, fragment or broken join,
 * broken hook, repeated fact, topic swap, claim with no source, silent stop.
 */
export function defectsOf(res: SimResult, c: SimCreator, r: SimRequest): Record<string, string[]> {
  const d: Record<string, string[]> = { leak: [], wrong_product: [], link_first: [], added_colon: [], fragment: [], broken_hook: [], repeated_fact: [], topic_swap: [], no_source: [], silent_stop: [], over_asked: [], generic_question: [] }
  const products = c.products.map((p) => ({ id: p.key, name: p.name }))
  const target = res.plan?.product ?? r.product ?? null
  const allowed = new Set([...(target ? [target] : []), ...namedProducts(r.note, products)])
  const tagOf = productTagger(res.items, products)
  if (res.asked.length > FINAL_MAX_QUESTIONS) d.over_asked!.push(`${res.asked.length} questions`)
  for (const q of res.asked) if (GENERIC_QUESTION.test(q.question) || /tell (?:me )?a story\b/i.test(q.question)) d.generic_question!.push(q.question)
  if (res.result === 'none') { if (!res.missing.length && !res.asked.length) d.silent_stop!.push(r.note); return d }
  if (res.short && !res.missing.length) d.silent_stop!.push(`short with no note: ${r.note}`)
  // NOTHING CUTS AFTER THE PLAN: every planned beat is said (its first sentence, with the product named or as "It").
  d.cut_after_plan = []
  const saidAll = norm(res.lines.join(' '))
  // A detail of hers that is not a line on its own (a time, a place, who was there) is joined to its story sentence or dropped, by design.
  for (const b of res.plan?.beats ?? []) { const first = norm(String(b.text).split(SENT)[0] ?? "").split(" ").slice(-3).join(" "); if (first && !saidAll.includes(first) && !answerDetail(String(b.text).split(SENT)[0] ?? '', [b.source])) d.cut_after_plan.push(b.text) }
  const planSents = (res.plan?.beats ?? []).flatMap((b) => [b.text, ...b.text.split(SENT)]).map(norm)
  const offer = c.products.find((p) => p.key === target)?.offer ?? ''
  const all: string[] = []
  res.lines.forEach((line, i) => {
    if (metaInstruction(line) || instructionLeak(line)) d.leak!.push(line)
    const isCta = !!offer && norm(line) === norm(offer)
    if (/https?:\/\/|\blink in (?:my |the |our )?bio\b/i.test(line) && i !== res.lines.length - 1) d.link_first!.push(line)
    if (!isCta && offer && saysBeat(line, offer) >= 0.8 && norm(line) !== norm(offer)) d.added_colon!.push(line)
    if (!isCta && /^[A-Z][\w ]{2,30}:\s/.test(line) && !res.items.some((it) => String(it.text).includes(line.replace(/[.!?]+$/, '')))) d.added_colon!.push(line)
    if (allowed.size) { const named = namedProducts(line, products); const tag = named.length ? null : tagOf(line); if (named.some((id) => !allowed.has(id)) || (tag && !allowed.has(tag))) d.wrong_product!.push(line) }
    if (isCta) return
    for (const s of line.split(SENT).map((x) => x.trim()).filter(Boolean)) {
      const hers = planSents.includes(norm(s))
      if (brokenSentence(s)) d.fragment!.push(s)
      else if (sceneOnly(s)) d.fragment!.push(s)
      else if (!hers && !subjectAndVerb(s)) d.fragment!.push(s)
      // A time of hers joined to its story sentence ("…, an evening last autumn.") is said from two of her planned lines.
      const pb = res.plan?.beats ?? []
      // A fact-free craft line (quality thread, 10 Dec) has no source by design; craftLineOk is what holds it.
      if (!hers && !craftLineOk(s, craftTopic([r.note, ...pb.map((b) => b.text)])) && !pb.some((b) => saysBeat(b.text, s) >= 0.99) && !pb.some((a) => pb.some((b) => a !== b && saysBeat(`${a.text} ${b.text}`, s) >= 0.99))) d.no_source!.push(s)
      if (all.some((x) => nearDuplicate(x, s))) d.repeated_fact!.push(s)
      all.push(s)
    }
  })
  const herSentence = (h: string) => res.items.some((it) => norm(String(it.text)).includes(norm(h).split(" ").slice(-6).join(" ")))
  for (const h of res.hooks) if (!hookOk(h) || sceneOnly(h) || !spokenClause(h) || /\?\s*$/.test(h) || (/\b(?:my partner|and|or|but|the|a|an|my|our|to|of|with|for)\.$/i.test(h) && !herSentence(h))) d.broken_hook!.push(h)
  // TOPIC SWAP: the request's own question is in the script as answered, by a line that does not answer it.
  for (const b of res.plan?.beats ?? []) if (/(?:^|:)mn:fo:request:/.test(b.source) && !answerFitsRequest(r.note, b.text, products.map((p) => p.name))) d.topic_swap!.push(b.text)
  if (res.gap && !res.short) d.topic_swap!.push(`gap open and no note: ${r.note}`)
  return d
}
/** A question that her material already answers (it must never be asked). */
export function askedKnown(res: SimResult, itemsBefore: readonly WriterItem[], r: SimRequest, names: readonly string[]): string[] {
  const out: string[] = []
  for (const q of res.asked) if (/^mn:fo:request:/.test(q.key) && !requestNeed(r.note, itemsBefore.filter((it) => !/mn:fo:request:/.test(it.id)), names)) out.push(q.question)
  return out
}

/** The gap step for a list of items (unit tests): her story items stand as her knowledge rows. */
export function gapOf(req: { note: string; goal?: string | null; product?: { id: string; name: string } | null }, items: readonly WriterItem[], o: { skip?: boolean; askedHere?: number; history?: SimState['history']; products?: Array<{ id: string; name: string }>; answerIds?: string[]; closedKeys?: string[] } = {}): GapStepResult {
  const rows = items.filter((it) => it.layer === 'fact' && !it.profile && it.id !== 'note' && it.origin !== 'product_fact' && it.origin !== 'offer').map((it) => ({ id: it.id, kind: it.opinion ? 'opinion' : it.origin === 'her_story' ? 'experience' : 'fact', text: it.text, product_entity_id: it.productId ?? null, basis: 'stated' }))
  return finalGapStep({ req: { note: req.note, goal: req.goal ?? null, product: req.product ?? null, angle: null }, knowledgeRows: rows, savedRows: [], history: o.history ?? [], products: o.products ?? (req.product ? [req.product] : []), closedKeys: o.closedKeys ?? [], items, storyKinds: STORY_KINDS, skip: o.skip, askedHere: o.askedHere ?? 0, answerIds: o.answerIds })
}
