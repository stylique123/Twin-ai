// GENERATED FROM packages/shared/src/script/hookCraft.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// HOOKS FROM WINNERS (owner, 11 Dec, ideas 5 and 6; thread "Build hooks, directions and endings from winners").
//
// The writer's own line 1 is one try. This module asks for about 8 more first lines, two per hook move that
// the top videos of her niche use for this goal (niche_playbooks, #1455; plain defaults with no playbook),
// one of them allowed to name her audience's pain in their own words (Reddit, corpus notes: plan.audience).
// Every candidate goes through the same fact gate as any hook (her planned line, cut down, or a fact-free craft
// line); then a BLIND judge, which sees only the request, the goal, the lines and the script that follows,
// ranks them. The best one becomes line 1 only when it beats the writer's own line 1; the top 3 are the
// hook options. Nothing here adds a fact: a hook that is not her line and not fact-free never gets through.
//
// No I/O. The two model calls (writer, judge) are made by the caller with the prompts built here.
import {
  checkAgainstPlan, craftLineOk, craftTopic, audienceTopic, hookLine, hookOk, GENERIC_HOOK, numbersNotInSource,
  spokenClause, sceneOnly, nearDuplicate, listOrdinal, answerDetail,
  type BeatPlan, type PlanCheckOpts,
} from './finalWriter.ts'
import type { WriterItem } from './factsOnly.ts'
import { overlap } from './meaningOverlap.ts'

/** How each hook move (corpus_reads.hook_move / niche_playbooks hook.moves ids) is done with HER material. */
export const HOOK_MOVE_HOW: Readonly<Record<string, string>> = {
  confession: 'admit her own mistake or failure first, flatly ("I threw out a whole batch.")',
  cold_open: 'drop straight into the sharpest moment of her story, mid-action, no setup',
  reveal_verdict: 'say her verdict or the result first, then the story explains it',
  stakes_number: 'lead with her own number and what it cost or changed',
  someone_result: 'open on what happened to a customer or person in HER material, as she tells it',
  insider_credential: 'open on what she has done or seen that earns her the right to say this (her own fact only)',
  contrarian_order: 'flip what the viewer believes, using her own rule or lesson ("Stop X. Do Y first.")',
  buyer_callout: 'name exactly who this is for by their pain, in her audience\'s own words (a fact-free line)',
  question_answered: 'ask the viewer\'s exact question in their words; the next line starts answering it',
  counted_list: 'promise her own list, with the count of HER items only',
  mid_step: 'open in the middle of her doing or making it, in the present tense, from her material',
  shared_list: 'promise her own list, with the count of HER items only',
}

/** Writer goal → the corpus goal labels the playbook rows use. */
export const CORPUS_GOAL: Readonly<Record<string, string>> = { sell: 'sales', leads: 'leads', educate: 'authority', authority: 'authority', conversations: 'community', personal_brand: 'views', followers: 'views', entertain: 'views' }

/**
 * With no playbook: moves that suit the goal, best first. H1 (hook psychology, research/reel-psychology.md §5, 11 Dec): prod's
 * corpus (views vs the account's normal) says call out the buyer's pain to sell or get leads (buyer_callout 1.03 / 1.04) and that
 * a verdict-first open does badly there (reveal_verdict 0.49 / 0.61); confession leads for reach and conversation.
 */
const DEFAULT_MOVES: Readonly<Record<string, readonly string[]>> = {
  sell: ['buyer_callout', 'confession', 'stakes_number', 'cold_open'],
  leads: ['buyer_callout', 'question_answered', 'confession', 'stakes_number'],
  educate: ['buyer_callout', 'contrarian_order', 'insider_credential', 'confession'],
  authority: ['buyer_callout', 'contrarian_order', 'insider_credential', 'confession'],
  conversations: ['confession', 'question_answered', 'contrarian_order', 'cold_open'],
  personal_brand: ['confession', 'cold_open', 'stakes_number', 'reveal_verdict'],
  followers: ['confession', 'cold_open', 'stakes_number', 'reveal_verdict'],
  entertain: ['cold_open', 'confession', 'stakes_number', 'reveal_verdict'],
}
/** H1: a verdict-first open is never a first choice when the goal is to sell or get leads, whatever the playbook's share. */
const DEMOTED: Readonly<Record<string, readonly string[]>> = { sell: ['reveal_verdict'], leads: ['reveal_verdict'] }

export interface HookPlaybook { key?: string; videos?: number; playbook?: { hook?: { moves?: Array<{ id: string; share: number }> } } | null }

/** The direction card she picked (createFlowV1 kinds) → the hook moves that open that way. */
export const MOVES_OF_DIRECTION: Readonly<Record<string, readonly string[]>> = {
  feeling_story: ['cold_open', 'confession'],
  contrarian_claim: ['contrarian_order', 'reveal_verdict'],
  result_first: ['reveal_verdict', 'stakes_number'],
  problem_question: ['question_answered', 'buyer_callout'],
}

/**
 * Persona thread, 11 Dec (choices only, never prompt text): how aware her viewers already are (the audience profile's
 * `awareness`, Schwartz's levels) → the opens that fit them. Unaware viewers need a moment, not a pitch; problem-aware ones
 * stop for their pain named; solution-aware ones for a different take; product-aware ones for their exact question.
 */
export const MOVES_OF_AWARENESS: Readonly<Record<string, readonly string[]>> = {
  unaware: ['confession', 'cold_open'],
  problem_aware: ['buyer_callout', 'question_answered'],
  solution_aware: ['contrarian_order', 'insider_credential'],
  product_aware: ['question_answered', 'someone_result'],
}

/** The 4 moves to write hooks for: the picked direction's moves, then her audience's awareness moves, then the playbook's top moves (share ≥ 8%), then the goal's defaults. */
export function hookMovesFor(p: HookPlaybook | null | undefined, goal: string | null | undefined, n = 4, direction?: string | null, awareness?: string | null): string[] {
  const g = String(goal ?? '').toLowerCase()
  const fromPb = Number(p?.videos) >= 10
    ? (p?.playbook?.hook?.moves ?? []).filter((m) => HOOK_MOVE_HOW[m.id] && Number(m.share) >= 0.08).sort((a, b) => b.share - a.share).map((m) => m.id)
    : []
  const demoted = DEMOTED[g] ?? []
  const dir = MOVES_OF_DIRECTION[String(direction ?? '')] ?? []
  // C13: a direction's move that this goal demotes (result-first for sell/leads) goes after its other move.
  const dirSorted = [...dir.filter((m) => !demoted.includes(m)), ...dir.filter((m) => demoted.includes(m))]
  const aware = (MOVES_OF_AWARENESS[String(awareness ?? '')] ?? []).filter((m) => !demoted.includes(m))
  const all = [...dirSorted, ...aware, ...fromPb.filter((m) => !demoted.includes(m)), ...(DEFAULT_MOVES[g] ?? DEFAULT_MOVES.personal_brand!), ...fromPb.filter((m) => demoted.includes(m))]
  const out: string[] = []
  for (const m0 of all) { const m = m0 === 'shared_list' ? 'counted_list' : m0; if (!out.includes(m) && out.length < n) out.push(m) }
  return out
}

export interface HookCand { text: string; move: string; source: string[] }

export const HOOK_WRITER_SYSTEM = 'You write first lines (hooks) for a short talking-head video, filmed on a phone, for a creator, from her own material only. Return JSON {"hooks":[{"text":"...","move":"<move id>","source":["refs"] or []}]}.'

/** The hook writer's brief: 2 hooks per move, from her planned lines, plus fact-free lines in her audience's words. */
export function hookWriterPrompt(i: { note: string; goal: string | null; plan: BeatPlan; moves: readonly string[]; script: readonly string[]; count?: number }): string {
  const own = i.plan.beats.filter((b) => b.role !== 'cta')
  const count = i.count ?? 8
  return [
    `REQUEST: ${i.note}`,
    `GOAL: ${i.goal ?? 'story'}`,
    'HER MATERIAL (the only facts a hook may use):',
    ...own.map((b) => `[${b.ref}] (${b.role}) "${b.text}"`),
    ...(i.plan.audience?.length ? ['HER AUDIENCE, IN THEIR OWN WORDS (outside research; never a fact about her):', ...i.plan.audience.map((t) => `- ${t}`)] : []),
    'THE SCRIPT AFTER THE HOOK (the hook must set this up and must not say what it says):',
    ...i.script.slice(1).map((l, k) => `${k + 2}. ${l}`),
    `WRITE ${count} HOOKS, two for each of these moves (how the top videos in her niche open):`,
    ...i.moves.map((m) => `- ${m}: ${HOOK_MOVE_HOW[m] ?? m.replace(/_/g, ' ')}`),
    'RULES:',
    '- One full spoken sentence of 6 to 14 words. Never a fragment, a title, a setup line, "In this video", "Did you know", "Let me tell you".',
    '- A hook that states anything about her, her customers, her product, a number, a time or an event is HER planned line cut to its sharpest words, same meaning, numbers exact: put its ref in source.',
    '- Otherwise it is a fact-free line to the viewer about their situation (no number, no name, no event, no result, no claim, no I/my/we/our, nothing about other people), using the request\'s words or ONE pain word from HER AUDIENCE: source [].',
    '- It opens a loop the script\'s ending closes (see the last lines): a surprising moment, a stake, a flat admission or the viewer\'s exact question about a named topic. It never gives away the ending and never repeats a later line.',
    '- At least half of the hooks speak to the viewer: "you", or the viewer\'s own pain in their words (a fact-free line).',
    '- Every hook is different from the others and from line 2.',
  ].join('\n')
}

export const HOOK_JUDGE_SYSTEM = 'You are a blind judge of the first line of short-form talking-head videos (TikTok, Reels, Shorts). You do not know who wrote any line. Return JSON {"scores":[{"i":<number>,"score":<0-10>}]} with one entry per candidate.'

/** The blind judge's brief. Candidates are shown in the order given (shuffle before calling). */
export function hookJudgePrompt(i: { note: string; goal: string | null; candidates: readonly string[]; script: readonly string[] }): string {
  const end = i.script.slice(-2)
  return [
    `GOAL: ${i.goal ?? 'story'}`,
    `REQUEST: ${i.note}`,
    'THE REST OF THE SCRIPT (lines 2 on; the chosen first line is said before line 2):',
    ...i.script.slice(1).map((l, k) => `${k + 2}. ${l}`),
    `HOW IT ENDS (its last ${end.length} line${end.length === 1 ? '' : 's'}): ${end.join(' ')}`,
    'CANDIDATE FIRST LINES:',
    ...i.candidates.map((c, k) => `${k}. ${c}`),
    // H2 and H3 (hook psychology, research/reel-psychology.md §5): relevance, a gap the ending closes, line 2 adds instead of repeating.
    'Score each 0-10 on all of these together:',
    '- STOP: would it stop the scroll in 2 seconds (specific, concrete, tension, stakes, surprise or a flat admission)?',
    '- RELEVANCE: does the viewer feel "this is about me" (it says "you" or names the viewer\'s own pain or situation), in this line or in line 2?',
    '- GAP: does it open a question about a named topic that the script\'s ending actually answers? A gap the ending never closes scores low.',
    '- LINE 2 ADDS: does line 2 follow naturally and add stakes or the next step, instead of repeating what this line said?',
    '0 = generic, a setup line, vague, clickbait the ending does not pay off, or repeats a later line; 10 = sharp, about the viewer, and paid off by the ending.',
  ].join('\n')
}

/** Shuffle with a fixed seed (the judge never sees the writer's own line in a fixed place). */
export function seededOrder(n: number, seed: number): number[] {
  const idx = Array.from({ length: n }, (_, k) => k)
  let s = (seed >>> 0) || 1
  for (let k = n - 1; k > 0; k--) { s = (s * 1664525 + 1013904223) >>> 0; const j = s % (k + 1); [idx[k], idx[j]] = [idx[j]!, idx[k]!] }
  return idx
}

/**
 * THE FACT GATE, the same as buildHooks holds every hook to: a fact-free craft line (craftLineOk on the request's, her plan's and her
 * audience's words), or her planned line kept by checkAgainstPlan (voiced / her_words), every number in her source line, a whole
 * clause, not a scene, not "And…", not a later list place, not a bare time/place answer, never the product spec or the call to action.
 */
export function hookPasses(text: string, plan: BeatPlan, items: readonly WriterItem[], ckOpts: PlanCheckOpts = {}): string | null {
  return hookCheck(text, plan, items, ckOpts)?.text ?? null
}
/** The gate with the line's source: her item's id, or none for a fact-free craft line. */
export function hookCheck(text: string, plan: BeatPlan, items: readonly WriterItem[], ckOpts: PlanCheckOpts = {}): { text: string; sources: string[] } | null {
  const t = hookLine(text)
  if (!hookOk(t) || GENERIC_HOOK.test(t) || sceneOnly(t)) return null
  const topic = craftTopic([ckOpts.note ?? '', ...plan.beats.map((b) => b.text), ...(ckOpts.craftTopicTexts ?? []), ...audienceTopic(plan)])
  if (craftLineOk(t, topic)) return { text: t, sources: [] }
  if (/\?\s*$/.test(t)) return null
  const hk = checkAgainstPlan([{ section: 'Hook', line: t }], plan, items, { ...ckOpts, complete: false })
  const ls = hk.record.lines
  if (!ls.length || !ls.every((l) => l.kept && (l.why === 'voiced' || l.why === 'her_words'))) return null
  const src = plan.beats.find((x) => x.n === ls[0]!.plan)
  const ownBeats = plan.beats.filter((b) => b.role !== 'product' && b.role !== 'cta')
  if (!src || src.role === 'cta' || (src.role === 'product' && ownBeats.length > 0)) return null
  if (numbersNotInSource(t, [src.text, items.find((it) => it.id === src.source)?.text ?? '']).length) return null
  if (/^and\b/i.test(t) || !spokenClause(t) || (listOrdinal(t)?.k ?? 1) > 1 || answerDetail(t, [src.source])) return null
  return { text: t, sources: [src.source] }
}

/** A hook that says what a later line of the script says (the 10 Dec viewers loop's main harm: the best hook retold line 2). */
export function retellsLater(hook: string, script: readonly string[]): boolean {
  return script.slice(1).some((l) => nearDuplicate(hook, l) || overlap(hook, l) >= 0.6)
}

export interface HookPick { hook: string; ranked: string[]; changed: boolean; scores: Array<{ text: string; score: number; own: boolean }> }

/**
 * The pick. `scores[k]` is the judge's score of `cands[k]`; cands[0] is the writer's own line 1. A new hook replaces line 1
 * only when it beats line 1 by at least `margin`. The top 3 that pass are the hook options (line 1 first).
 */
export function pickHook(cands: readonly string[], scores: readonly number[], margin = 1): HookPick {
  const rows = cands.map((text, k) => ({ text, score: Number(scores[k] ?? -1), own: k === 0 })).filter((r) => r.text && Number.isFinite(r.score))
  const sorted = [...rows].sort((a, b) => b.score - a.score || Number(b.own) - Number(a.own))
  const own = rows.find((r) => r.own)
  const best = sorted[0]
  const changed = !!best && !best.own && (!own || best.score >= own.score + margin)
  const hook = changed ? best!.text : own?.text ?? best?.text ?? ''
  const ranked: string[] = [hook]
  for (const r of sorted) if (ranked.length < 3 && !ranked.some((x) => nearDuplicate(x, r.text) || overlap(x, r.text) >= 0.6)) ranked.push(r.text)
  return { hook, ranked, changed, scores: sorted }
}

/** The gate over the writer's candidates: dedupe, fact gate, no retelling of a later line. */
export function gateHooks(raw: ReadonlyArray<{ text?: unknown; move?: unknown }>, plan: BeatPlan, items: readonly WriterItem[], ckOpts: PlanCheckOpts, script: readonly string[]): Array<{ text: string; move: string; sources: string[] }> {
  const out: Array<{ text: string; move: string; sources: string[] }> = []
  for (const r of raw) {
    const c = hookCheck(String(r?.text ?? ''), plan, items, ckOpts)
    const t = c?.text
    if (!c || !t || retellsLater(t, script)) continue
    if (script[0] && (nearDuplicate(t, script[0]) || overlap(t, script[0]) >= 0.6)) continue
    if (out.some((x) => nearDuplicate(x.text, t) || overlap(x.text, t) >= 0.6)) continue
    out.push({ text: t, move: String(r?.move ?? ''), sources: c.sources })
  }
  return out
}

// ── ENDINGS (idea 6): one clear payoff, then the goal's ending, spoken, not read like a caption ──────────────
//
// Same machinery as the hooks: the ending writer offers 3 new endings for the last lines; each line of an ending
// must be her planned line (checked like any script line), a fact-free craft line, or her call to action on file
// with only fact-free words around it. A blind judge compares them with the writer's own ending, in the script.

/** How each goal ends (spec create-flow-final.md, "Product role by goal"), told to the ending writer. */
export const GOAL_END: Readonly<Record<string, string>> = {
  sell: 'the payoff (what her story means for the viewer, or her product\'s one planned fact that solves the hook\'s problem), then her call to action on file, said like she would say it to a friend. Keep the price if the replaced lines had it.',
  leads: 'the payoff (what her proof means for someone with this problem), then her next step on file, said naturally. No price push.',
  educate: 'the payoff (her rule or lesson, in one line), then ONE takeaway the viewer can act on today ("Check yours tonight.", "Save this for your next label check."). No pitch.',
  authority: 'the payoff (her rule, in one line), then ONE takeaway the viewer can act on today. No pitch.',
  personal_brand: 'the payoff: her lesson or what she does now since that moment, in her words, as the last line. No call to action.',
  followers: 'the payoff: her point in one line, then ONE question to viewers about their own experience. No promise of future videos.',
  entertain: 'the punchline or what she does now, as the last line. No call to action.',
  conversations: 'her stance in one line, then exactly ONE question to viewers about their own experience, in the request\'s words. Only one question.',
}

export const ENDING_WRITER_SYSTEM = 'You rewrite only the ending of a short talking-head video script written from a creator\'s own material. Return JSON {"endings":[{"lines":[{"text":"...","source":["refs"] or []}]}]}.'

/** How many last lines an ending replaces: the call to action and the line before it, or the last two. */
export const ENDING_TAIL = 2

/** The lines an ending replaces: only the call to action when the script ends on it (the product lines before it stay), else the last two. */
export function endingTail(script: readonly string[], ctaSpoken: readonly string[]): number {
  const last = String(script[script.length - 1] ?? '').toLowerCase()
  if (ctaSpoken.some((c) => c && last.includes(c.replace(/[.!?\s]+$/, '').toLowerCase()))) return 1
  // Two questions to the viewer at the end ("How many…? What would you have done?"): both are the ending, so one can replace them.
  const t = Math.min(ENDING_TAIL, Math.max(0, script.length - 2))
  return t < script.length - 2 && /\?\s*$/.test(String(script[script.length - t - 1] ?? '')) ? t + 1 : t
}

/** Sell/leads only: the doubt that stops her buyers (her own answer first, else her niche's top objection). Fact-free, one line, optional. */
export function doubtLine(goal: string | null | undefined, doubt: string | null | undefined): string | null {
  const d = String(doubt ?? '').replace(/\s+/g, ' ').trim()
  return /^(sell|leads)$/i.test(String(goal ?? '')) && d.length >= 8 && d.length <= 160 ? d : null
}

export function endingWriterPrompt(i: { note: string; goal: string | null; plan: BeatPlan; script: readonly string[]; count?: number; tail?: number; ctaLine?: string | null; doubt?: string | null }): string {
  const g = String(i.goal ?? '').toLowerCase()
  const cta = i.plan.beats.find((b) => b.role === 'cta')
  const tail = i.tail ?? Math.min(ENDING_TAIL, Math.max(0, i.script.length - 2))
  return [
    `REQUEST: ${i.note}`,
    `GOAL: ${i.goal ?? 'story'}`,
    'HER MATERIAL (the only facts any line may use):',
    ...i.plan.beats.filter((b) => b.role !== 'cta').map((b) => `[${b.ref}] (${b.role}) "${b.text}"`),
    cta ? `HER CALL TO ACTION, AS SPOKEN: "${i.ctaLine ?? cta.text}" Its last line says this sentence word for word, alone or after a few fact-free words ("If you want one, ..."). Never a price, a URL or a product fact inside it.` : 'THERE IS NO CALL TO ACTION ON FILE: never invent an offer, a link, a DM or a sign-up.',
    'THE SCRIPT:',
    ...i.script.map((l, k) => `${k + 1}. ${l}`),
    `Write ${i.count ?? 3} different new endings. Each REPLACES the last ${tail} line(s) (lines ${i.script.length - tail + 1}-${i.script.length}) with 1 to 3 lines: ${GOAL_END[g] ?? GOAL_END.personal_brand}`,
    'RULES:',
    '- The payoff answers what the hook (line 1) opened. One clear point from what the script already tells; never a new topic, story or detail the script has not set up.',
    '- A line that states anything about her, her customers, her product, a number or an event is her planned line, same meaning, numbers exact (source = its ref). Otherwise it carries no fact at all (no number, name, event, result, claim, feeling, no I/my/we/our, nothing about other people) and speaks to the viewer (source []).',
    '- Never repeat a line that is already said earlier in the script. Full spoken sentences, plain words, nothing read like a caption.',
    ...(doubtLine(i.goal, i.doubt) ? [`- ONE of your endings may name, just before the call to action, the doubt that stops her buyers, in a viewer's plain words ("If you're thinking it'll sting, fair."): "${doubtLine(i.goal, i.doubt)}". Answer it only with a line of her material; never promise, never add a fact. The other endings leave it out.`] : []),
  ].join('\n')
}

export const ENDING_JUDGE_SYSTEM = 'You are a blind judge of the endings of short-form talking-head video scripts. You do not know who wrote any of them. Return JSON {"scores":[{"i":<number>,"score":<0-10>}]} with one entry per candidate.'

export function endingJudgePrompt(i: { note: string; goal: string | null; head: readonly string[]; candidates: ReadonlyArray<readonly string[]> }): string {
  return [
    `GOAL: ${i.goal ?? 'story'}`,
    `REQUEST: ${i.note}`,
    'THE SCRIPT UP TO THE ENDING:',
    ...i.head.map((l, k) => `${k + 1}. ${l}`),
    'CANDIDATE ENDINGS (each follows the lines above):',
    ...i.candidates.map((c, k) => `${k}. ${c.join(' ')}`),
    'Score each 0-10: does it pay off what the first line opened, in one clear point, and end the way the goal needs (sell: what it is and one clear call to action; leads: one clear next step; teach: the rule and a takeaway; story: the lesson or what changed; conversation: exactly one question to viewers), sounding spoken, not like a caption, staying on the script\'s one topic and without repeating an earlier line? 0 = it just stops, repeats, brings in a new topic or story, or reads like a caption.',
  ].join('\n')
}

/** Her call to action on file, said with only fact-free words around it ("If you want one, Calm Cream is at the link in my bio."). */
function ctaLineOk(t: string, plan: BeatPlan, topic: ReadonlySet<string>, spoken: readonly string[]): boolean {
  for (const c of spoken) {
    const core = c.replace(/[.!?\s]+$/, '')
    if (!core) continue
    const at = t.toLowerCase().indexOf(core.toLowerCase())
    if (at < 0) continue
    const rest = `${t.slice(0, at)} ${t.slice(at + core.length)}`.replace(/[,.!?\s]+/g, ' ').trim()
    if (!rest || craftLineOk(`${rest}.`, topic) || /^(?:if you want (?:one|it|to try it)|if this is you|so|and)$/i.test(rest)) return true
  }
  return false
}

/**
 * The gate over one ending: every line passes like a script line (her planned line, a craft line, or her call to action on file),
 * no line repeats an earlier line of the script, at most one question, and a call to action only when one is on file.
 */
export function endingPasses(lines: readonly string[], head: readonly string[], plan: BeatPlan, items: readonly WriterItem[], ckOpts: PlanCheckOpts, ctaSpoken: readonly string[]): string[] | null {
  return endingCheck(lines, head, plan, items, ckOpts, ctaSpoken)?.map((x) => x.text) ?? null
}
export interface EndLine { text: string; kind: 'cta' | 'craft' | 'hers'; sources: string[] }
export function endingCheck(lines: readonly string[], head: readonly string[], plan: BeatPlan, items: readonly WriterItem[], ckOpts: PlanCheckOpts, ctaSpoken: readonly string[]): EndLine[] | null {
  const res: EndLine[] = []
  const out = lines.map((l) => String(l ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  if (!out.length || out.length > 3) return null
  const topic = craftTopic([ckOpts.note ?? '', ...plan.beats.map((b) => b.text), ...(ckOpts.craftTopicTexts ?? []), ...audienceTopic(plan)])
  if (out.filter((l) => /\?\s*$/.test(l)).length > 1) return null
  for (const l of out) {
    if (head.some((h) => nearDuplicate(h, l) || overlap(h, l) >= 0.7)) return null
    const ctaB = plan.beats.find((b) => b.role === 'cta')
    if (ctaSpoken.length && ctaLineOk(l, plan, topic, ctaSpoken)) { res.push({ text: l, kind: 'cta', sources: ctaB ? [ctaB.source] : [] }); continue }
    if (/link in (?:my )?bio|\bDM\b|sign up|\bshop\b/i.test(l) && !ctaB) return null
    if (craftLineOk(l, topic)) { res.push({ text: l, kind: 'craft', sources: [] }); continue }
    const ck = checkAgainstPlan([{ section: 'Story', line: l }], plan, items, { ...ckOpts, complete: false })
    const ls = ck.record.lines
    if (!ls.length || !ls.every((x) => x.kept && (x.why === 'voiced' || x.why === 'her_words' || x.why === 'viewer_question' || x.why === 'connecting'))) return null
    const src = plan.beats.find((x) => x.n === ls[0]!.plan)
    if (src && numbersNotInSource(l, [src.text, items.find((it) => it.id === src.source)?.text ?? '']).length) return null
    res.push({ text: l, kind: 'hers', sources: src ? [src.source] : [] })
  }
  return res
}

/** The ending pick: cands[0] is the writer's own ending; a new one replaces it only when it beats it by `margin`. */
export function pickEnding(cands: ReadonlyArray<readonly string[]>, scores: readonly number[], margin = 1): { ending: string[]; changed: boolean } {
  const own = Number(scores[0] ?? -1)
  let best = 0
  for (let k = 1; k < cands.length; k++) if (Number(scores[k] ?? -1) > Number(scores[best] ?? -1)) best = k
  const changed = best !== 0 && Number(scores[best]) >= own + margin
  return { ending: [...(changed ? cands[best]! : cands[0]!)], changed }
}

// ── THE ONE CALL SITE (edge write step, after the clean-up and before the hook options) ──────────────────────
//
// Four small model calls in two rounds: the hook writer and the ending writer together, then the two blind judges
// together. The caller passes `call` (system, user) → parsed JSON or null, with its own model, timeout and budget.
// Fail-open: any failure keeps the script as it was. Every change is recorded.

export type JsonCall = (system: string, user: string) => Promise<unknown>
interface Beatish { section?: unknown; line?: unknown; source_ids?: unknown; layer_tag?: unknown }
export interface OpenCloseRecord { hook: { moves: string[]; offered: number; passed: number; changed: boolean; was: string | null } | null; ending: { tail: number; offered: number; passed: number; changed: boolean; was: string[] | null } | null; error?: string }

const scoresOf = (j: unknown, order: readonly number[], n: number): number[] => {
  const sc = Array.from({ length: n }, () => -1)
  const arr = (j as { scores?: unknown } | null)?.scores
  if (Array.isArray(arr)) arr.forEach((e, pos) => {
    const shown = typeof e === 'number' ? pos : Number((e as { i?: unknown })?.i)
    const v = typeof e === 'number' ? e : Number((e as { score?: unknown })?.score)
    const k = order[shown]
    if (k !== undefined && Number.isFinite(v)) sc[k] = v
  })
  return sc
}

export async function openAndClose<B extends Beatish>(i: {
  beats: readonly B[]; plan: BeatPlan; items: readonly WriterItem[]; ckOpts: PlanCheckOpts; note: string; goal: string | null
  playbook?: HookPlaybook | null; direction?: string | null; ctaSpoken: readonly string[]; call: JsonCall; seed: number
  hooks?: boolean; endings?: boolean; margin?: number
  /** Persona thread: choices only (which opens to try, one optional doubt line); never extra prompt text about her audience. */
  audience?: { awareness?: string | null; doubt?: string | null } | null
}): Promise<{ beats: B[]; hookOptions: string[] | null; record: OpenCloseRecord }> {
  const beats = [...i.beats]
  const record: OpenCloseRecord = { hook: null, ending: null }
  const lineOf = (b: B) => (typeof b?.line === 'string' ? b.line.trim() : '')
  const lines = beats.map(lineOf)
  if (lines.filter(Boolean).length < 3 || lines.some((l) => !l)) return { beats, hookOptions: null, record }
  const margin = i.margin ?? 1
  try {
    const doHooks = i.hooks !== false
    const doEnds = i.endings !== false && lines.length >= 4
    const moves = hookMovesFor(i.playbook ?? null, i.goal, 4, i.direction ?? null, i.audience?.awareness ?? null)
    const tail = endingTail(lines, i.ctaSpoken)
    const [hw, ew] = await Promise.all([
      doHooks ? i.call(HOOK_WRITER_SYSTEM, hookWriterPrompt({ note: i.note, goal: i.goal, plan: i.plan, moves, script: lines })).catch(() => null) : Promise.resolve(null),
      doEnds ? i.call(ENDING_WRITER_SYSTEM, endingWriterPrompt({ note: i.note, goal: i.goal, plan: i.plan, script: lines, tail, ctaLine: i.ctaSpoken[0] ?? null, doubt: i.audience?.doubt ?? null })).catch(() => null) : Promise.resolve(null),
    ])
    const hRaw = Array.isArray((hw as { hooks?: unknown } | null)?.hooks) ? (hw as { hooks: Array<{ text?: unknown; move?: unknown }> }).hooks : []
    const gated = doHooks ? gateHooks(hRaw, i.plan, i.items, i.ckOpts, lines) : []
    const head = lines.slice(0, lines.length - tail)
    const eRaw = Array.isArray((ew as { endings?: unknown } | null)?.endings) ? (ew as { endings: Array<{ lines?: unknown }> }).endings : []
    const eOk = doEnds ? eRaw.map((e) => (Array.isArray(e?.lines) ? (e.lines as unknown[]).map((l) => String((l as { text?: unknown })?.text ?? l ?? '')) : [])).map((ls) => endingCheck(ls, head, i.plan, i.items, i.ckOpts, i.ctaSpoken)).filter((x): x is EndLine[] => !!x) : []
    const hC = [lines[0]!, ...gated.map((g) => g.text)]
    const eC: string[][] = [lines.slice(lines.length - tail), ...eOk.map((e) => e.map((x) => x.text))]
    const hOrder = seededOrder(hC.length, i.seed * 7919)
    const eOrder = seededOrder(eC.length, i.seed * 104729)
    const [hj, ej] = await Promise.all([
      gated.length ? i.call(HOOK_JUDGE_SYSTEM, hookJudgePrompt({ note: i.note, goal: i.goal, candidates: hOrder.map((k) => hC[k]!), script: lines })).catch(() => null) : Promise.resolve(null),
      eOk.length ? i.call(ENDING_JUDGE_SYSTEM, endingJudgePrompt({ note: i.note, goal: i.goal, head, candidates: eOrder.map((k) => eC[k]!) })).catch(() => null) : Promise.resolve(null),
    ])
    let hookOptions: string[] | null = null
    if (doHooks) {
      const pick = pickHook(hC, gated.length ? scoresOf(hj, hOrder, hC.length) : [0], margin)
      record.hook = { moves, offered: hRaw.length, passed: gated.length, changed: pick.changed, was: pick.changed ? lines[0]! : null }
      if (pick.changed) {
        const g = gated.find((x) => x.text === pick.hook)!
        beats[0] = { ...beats[0]!, section: 'Hook', line: pick.hook, source_ids: g.sources, layer_tag: g.sources.length ? 'fact' : 'style' } as B
      }
      if (gated.length) hookOptions = pick.ranked
    }
    if (doEnds) {
      const pe0 = pickEnding(eC, eOk.length ? scoresOf(ej, eOrder, eC.length) : [0], margin)
      // The two judges ran side by side: an ending that says the new hook again is not taken.
      const newHook = lineOf(beats[0]!)
      const pe = pe0.changed && pe0.ending.some((l) => nearDuplicate(l, newHook) || overlap(l, newHook) >= 0.6) ? { ending: eC[0]!, changed: false } : pe0
      record.ending = { tail, offered: eRaw.length, passed: eOk.length, changed: pe.changed, was: pe.changed ? eC[0]! : null }
      if (pe.changed) {
        const chosen = eOk.find((e) => e.map((x) => x.text).join('\n') === pe.ending.join('\n'))!
        const fresh = chosen.map((x) => ({ section: x.kind === 'cta' ? 'CTA' : 'Point', line: x.text, source_ids: x.sources, layer_tag: x.kind === 'craft' ? 'style' : 'fact' }) as unknown as B)
        beats.splice(beats.length - tail, tail, ...fresh)
      }
    }
    return { beats, hookOptions, record }
  } catch (e) {
    record.error = String((e as Error)?.message ?? e).slice(0, 160)
    return { beats: [...i.beats], hookOptions: null, record }
  }
}
