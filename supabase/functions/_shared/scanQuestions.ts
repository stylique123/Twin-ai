// GENERATED FROM packages/shared/src/script/scanQuestions.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// QUESTIONS AFTER THE SCAN, FROM HER OWN POSTS (owner, 10 Dec night: "the first generic questions should be before
// the scan; after that should be the realistic questions"; 12 Dec: "they should add a lot of value and not be generic
// or useless").
//
// v1 picked lines by how often they were seen and how long they were. On 10 test creators only ~11 of 30 picks were
// her own strong material; the rest were studies, other people's quotes, "like and subscribe" lines and product specs.
// v2: (1) a plain filter drops lines that can never lead a script (calls to action, studies, other people's words);
// (2) one model call picks up to 3 lines a script could LEAD with (a story she lived, a result she or a client got
// with a number, a belief she argues), scores each, names the piece the post leaves out, and asks for exactly that,
// quoting her words; (3) the same no-invented-facts check as the Create questions. Weak picks are dropped.
// There is NO bank fallback: 0 to 3 questions, never a generic one (owner, 12 Dec).
//
// Each answer is saved under the Create story-piece key of the line it is about (`mn:fo:piece:<row id>:<piece>`),
// so the writer reads it together with that story (finalGapStep's savedByStory/storyOf) instead of as a loose row.

import { checkSharpened, type SharpenCtx, type SharpenQuestion } from './questionSharpen.ts'
import { knownPieces } from './factsOnly.ts'

export interface ScanRow { id: string; kind: string; text: string; source?: string | null; times_seen?: number | null }

export type ScanSlot = 'story' | 'result' | 'view'

/** One question the onboarding step can render and save. `id` = what "already asked" keys on; `ref` = the knowledge key. */
export interface ScanQuestion {
  id: string
  ask: string
  kind: 'experience' | 'claim' | 'opinion' | 'framework'
  hint: string
  /** Her line the question is about (shown as "From your post"). */
  from: string
  slot: ScanSlot
  /** The script part the answer feeds. */
  feeds: 'story' | 'proof' | 'hook'
  /** Saved as `asked:<ref>`. Story/result answers attach to her line; a view's answer is a story of its own. */
  ref: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Lines that can never lead a script of hers. */
const CTA = /\b(like (?:the|this) video|subscribe|follow (?:me|for)|link in (?:my )?bio|comment (?:below|the word)|dm me|share (?:it|this) with|turn on notifications|for part two|get (?:this|the) video to)\b|\b[\w-]+\.(?:com|net|org|io|co)\b|@\w+\.\w+/i
const NOT_HERS = /^(?:a|one|another|the) (?:study|survey|report|poll|paper|user|viewer|commenter|follower|subscriber|listener)\b|\b(?:a|one) (?:study|survey) (?:done|of|on|by|found|shows?)\b|\baccording to\b|\b(?:research|studies|data) (?:shows?|suggests?|found)\b|\b(?:told him|told her|told them)\b/i

const SLOT_OF_KIND: Record<string, ScanSlot[]> = {
  experience: ['story', 'result'], example: ['story', 'result'],
  claim: ['result', 'view'], fact: ['result'],
  opinion: ['view'], framework: ['view'],
}

/** Rows worth showing the picker, best first, at most `cap`. */
export function scanCandidates(rows: readonly ScanRow[], cap = 30): ScanRow[] {
  const usable = rows.filter((r) => r.id && UUID.test(r.id) && typeof r.text === 'string' && r.text.trim().length >= 40
    && SLOT_OF_KIND[r.kind] && !CTA.test(r.text) && !NOT_HERS.test(r.text.trim()))
  const rank = (r: ScanRow) => (r.times_seen ?? 1) * 10 + (/transcript|speech|video/.test(String(r.source ?? '')) ? 5 : 0)
    + (/\d/.test(r.text) ? 3 : 0) + (r.kind === 'experience' || r.kind === 'example' ? 4 : 0) + Math.min(r.text.length, 240) / 60
  const seen = new Set<string>()
  return [...usable].sort((a, b) => rank(b) - rank(a)).filter((r) => {
    const k = r.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60)
    if (seen.has(k)) return false
    seen.add(k); return true
  }).slice(0, cap)
}

/** Stable id for a scan question: same post + same slot = same id, so it is never asked twice. */
export const scanQuestionId = (rowId: string, piece: string) => `scan_${rowId.replace(/[^a-f0-9]/gi, '').slice(0, 12).toLowerCase()}_${piece}`

const PLAN: Record<ScanSlot, { piece: string; kind: ScanQuestion['kind']; feeds: ScanQuestion['feeds']; hint: string; attach: boolean }> = {
  // A story she lived: the turn and how it ended (the payoff a script needs).
  story: { piece: 'result', kind: 'experience', feeds: 'story', hint: 'What happened, in the order it happened. A sentence or two is plenty.', attach: true },
  // A result with a number: what she actually did to get it (the proof behind the number).
  result: { piece: 'lesson', kind: 'experience', feeds: 'proof', hint: 'The real detail behind that number. A sentence or two is plenty.', attach: true },
  // A belief she argues: the moment that made her sure (a story of its own that can open a script).
  view: { piece: 'why', kind: 'experience', feeds: 'hook', hint: 'The moment or person that made you sure of this.', attach: false },
}

export const MIN_STRENGTH = 4

// NEVER RE-ASK WHAT HER POST ALREADY SAYS (real creators, 12 Dec: 6 of 12 asked how a story ended when the video told it).
// The extractor now keeps a story's outcome and number in the line (Mine, option B), so the piece asked is the first one
// the line does not already hold. A line that already tells every piece is not asked about at all.
const ROW_RESULT_TOLD = /\b(?:result(?:ed|ing)? in|led to|ended (?:up|with)|turned out|went from|dropp(?:ed|ing)|grew|reached|so now|now (?:he|she|they|i)|ever since|since then|which (?:is how|meant|got|made))\b|\bfrom \S+ (?:\S+ )?to \S*\d/i
const ASK_ORDER: Partial<Record<ScanSlot, readonly string[]>> = { story: ['result', 'lesson', 'feeling', 'who', 'when'], result: ['lesson', 'feeling', 'when'] }
const PIECE_WORDS: Record<string, string> = { result: 'how it ended', lesson: 'what you did or learned from it', feeling: 'how it felt in that moment', who: 'who was there', when: 'when it happened', why: 'the moment or person that made you sure' }
export function rowTold(text: string): Set<string> {
  const k = new Set<string>(knownPieces(text))
  if (ROW_RESULT_TOLD.test(text)) k.add('result'); else if (!/\b(?:learn|lesson|realis|realiz)/i.test(text)) k.delete('result')
  return k
}
/** The piece to ask for this line in this slot: the first the line does not already tell (null: it tells them all). */
export function pieceFor(slot: ScanSlot, text: string): string | null {
  const order = ASK_ORDER[slot]
  if (!order) return PLAN[slot]?.piece ?? null
  const told = rowTold(text)
  return order.find((p) => !told.has(p)) ?? null
}

export function scanPickPrompt(cands: readonly ScanRow[], niche: string | null): { system: string; prompt: string; schema: unknown } {
  const system = 'You are a short-video producer reading lines pulled from a creator\'s own posts. You pick the few lines a script could LEAD with because they are HER OWN first-hand material, then ask her for the one piece the post leaves out. You never state a fact she did not give: no new numbers, names, places or events.'
  const lines: string[] = []
  if (niche) lines.push(`Her niche: ${niche}.`)
  lines.push('Lines from her posts (third person "he/she/they" means the creator):')
  cands.forEach((r, i) => {
    const st = pieceFor('story', r.text), rs = pieceFor('result', r.text)
    const ask = [st ? `as story ask ${PIECE_WORDS[st]}` : 'not a story question (it already tells it all)', /\d/.test(r.text) ? (rs ? `as result ask ${PIECE_WORDS[rs]}` : 'not a result question') : null].filter(Boolean).join('; ')
    lines.push(`L${i + 1} [${r.kind}] ${r.text.replace(/\s+/g, ' ').slice(0, 260)} {${ask}}`)
  })
  lines.push('')
  lines.push('Pick up to 3 lines, at most one per slot:')
  lines.push('- story: something she (or her client/customer) actually lived, with a situation and a turn. Ask exactly what the {as story ask ...} note on that line says, nothing the line already tells.')
  lines.push('- result: a real result she or her client got, with a number (money, time, clients, weight, views...). Ask exactly what the {as result ask ...} note on that line says.')
  lines.push('- view: a belief she argues that goes against what most people think. Ask what moment or person made her sure of it.')
  lines.push('Never pick: tips or how-to steps, product or tool specs and features, news, statistics, quotes or stories of famous people or other creators, calls to action, jokes or trivia, anything that is not her own experience or her own belief.')
  lines.push('strength 1-5 = how strongly a script could open on this line with her answer (5 = vivid, specific, surprising, clearly hers). Give 3 or lower if unsure it is hers.')
  lines.push('question: 10 to 26 words, plain spoken English, one question mark. Quote 3 to 8 of her exact words from the line in double quotes (never a quote containing he, him, his, she or her; speak to her as "you"), then ask for the one missing piece. Do not ask what the line already says. Never "tell more", never "in your niche".')
  lines.push('Return [] if no line is strong.')
  const schema = { type: 'OBJECT', properties: { picks: { type: 'ARRAY', items: { type: 'OBJECT', properties: { line: { type: 'INTEGER' }, slot: { type: 'STRING', enum: ['story', 'result', 'view'] }, strength: { type: 'INTEGER' }, question: { type: 'STRING' } }, required: ['line', 'slot', 'strength', 'question'] } } }, required: ['picks'] }
  return { system, prompt: lines.join('\n'), schema }
}

export interface ScanLog { candidates: number; picked: number; shown: number; reasons: Record<string, number>; failed: boolean }

/** Read the model's picks and keep only safe, strong, specific ones (0 to 3, one per slot, one per line). */
export function keepScanPicks(raw: string, cands: readonly ScanRow[], niche: string | null, alreadyAsked: ReadonlySet<string>): { questions: ScanQuestion[]; reasons: Record<string, number>; picked: number } {
  const reasons: Record<string, number> = {}
  const no = (r: string) => { reasons[r] = (reasons[r] ?? 0) + 1 }
  let picks: Array<{ line?: unknown; slot?: unknown; strength?: unknown; question?: unknown }> = []
  try { picks = (JSON.parse(raw) as { picks?: typeof picks }).picks ?? [] } catch { no('bad_json') }
  const out: ScanQuestion[] = []
  const slots = new Set<string>()
  const rowsUsed = new Set<string>()
  for (const p of picks.slice(0, 6)) {
    const row = cands[Number(p.line) - 1]
    const slot = String(p.slot) as ScanSlot
    if (!row || !PLAN[slot]) { no('bad_line'); continue }
    if (!SLOT_OF_KIND[row.kind]?.includes(slot)) { no('slot_kind'); continue }
    if (slot === 'result' && !/\d/.test(row.text)) { no('no_number'); continue }
    if (Number(p.strength) < MIN_STRENGTH) { no('weak'); continue }
    if (slots.has(slot) || rowsUsed.has(row.id)) { no('duplicate'); continue }
    const base = PLAN[slot]
    const piece = pieceFor(slot, row.text)
    if (!piece) { no('already_told'); continue }
    const plan = { ...base, piece }
    const id = scanQuestionId(row.id, plan.piece)
    if (alreadyAsked.has(id)) { no('asked'); continue }
    const text = String(p.question ?? '').replace(/\s+/g, ' ').trim()
    const q: SharpenQuestion = { key: `mn:fo:piece:${row.id}:${plan.piece}`, kind: plan.kind, question: `In your post "${row.text.slice(0, 60)}…", what happened?` }
    const ctx: SharpenCtx = { note: '', niche, stories: [{ id: row.id, text: row.text }] }
    if (/["“][^"”]*\b(?:he|him|his|she|her|hers)\b[^"”]*["”]/i.test(text)) { no('third_person'); continue }
    // The extractor's summary verb quoted back at her ("Why do you \"prefers using an awl\"", real creators 12 Dec): not her words.
    if (/["“](?:also |often |strongly )?(?:believes|prefers|claims|argues|thinks|says|states|notes|explains|recommends|suggests|advises|warns|criticizes|criticises|emphasizes|emphasises|considers|feels|describes|shares|admits|mentions|insists|reveals|advocates)\b/i.test(text)) { no('third_person'); continue }
    const c = checkSharpened(text, q, [{ label: 'Her post', text: row.text }], ctx)
    if (!c.ok) { no(c.reason); continue }
    slots.add(slot); rowsUsed.add(row.id)
    out.push({
      id, ask: text, kind: plan.kind, hint: plan.hint, from: row.text.slice(0, 160), slot, feeds: plan.feeds,
      ref: plan.attach ? `mn:fo:piece:${row.id}:${plan.piece}` : id,
    })
  }
  const order: ScanSlot[] = ['story', 'result', 'view']
  out.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot))
  return { questions: out.slice(0, 3), reasons, picked: picks.length }
}

/** Build the post-scan questions: 0 to 3, each from one strong line of hers. Never a bank question. */
export async function scanQuestions(
  rows: readonly ScanRow[],
  ctx: { niche?: string | null },
  call: (system: string, prompt: string, schema: unknown) => Promise<string>,
  opts: { timeoutMs?: number; alreadyAsked?: readonly string[] } = {},
): Promise<{ questions: ScanQuestion[]; log: ScanLog }> {
  const asked = new Set(opts.alreadyAsked ?? [])
  const cands = scanCandidates(rows)
  const log: ScanLog = { candidates: cands.length, picked: 0, shown: 0, reasons: {}, failed: false }
  if (!cands.length) return { questions: [], log }
  const niche = ctx.niche ?? null
  let raw = ''
  try {
    const p = scanPickPrompt(cands, niche)
    raw = await Promise.race([
      call(p.system, p.prompt, p.schema),
      new Promise<string>((_, rej) => setTimeout(() => rej(new Error('timeout')), opts.timeoutMs ?? 12000)),
    ])
  } catch { log.failed = true; return { questions: [], log } }
  const k = keepScanPicks(raw, cands, niche, asked)
  log.picked = k.picked; log.reasons = k.reasons; log.shown = k.questions.length
  return { questions: k.questions, log }
}
