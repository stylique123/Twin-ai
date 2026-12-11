// GENERATED FROM packages/shared/src/script/questionSharpen.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// SPECIFIC QUESTIONS (owner, 10 Dec night): "the questions are really generic, they should be very specific."
//
// Measured on prod (7 days, 256 Create questions): every question was one of six fixed sentences with her
// story's first words or her request pasted in ("In your story "X…", when did it happen?", "For "<request>":
// tell one time this really happened in your own work…"). The sentence was the same for every niche.
//
// This step keeps WHICH question is asked (its key, kind and ingredient, so saving and "never ask twice" are
// unchanged) and rewrites only the WORDS from her own material: the story it is about, her product, her idea,
// and, for choice only, what the top videos in her niche lead with and what her audience struggles with.
//
// No invented facts: the rewrite is refused (and the old sentence kept) when it names a number or a proper
// name her material does not hold, when it does not name at least two details of hers, or when it reads like
// the old template. A failed or slow model call keeps the old sentence. A question is never lost here.

export interface SharpenQuestion { key: string; kind: string; question: string; quick?: readonly string[] }

export interface SharpenCtx {
  /** Her request: the idea she typed, or the reference note. */
  note: string
  /** The product this video is about, when there is one. */
  product?: { name: string; facts?: readonly string[] } | null
  /** Her own stories and facts on file (id and text), newest or best first. */
  stories: ReadonlyArray<{ id: string; text: string }>
  /** Her niche in her scan's words ("fragrance-free skincare for sensitive skin"). */
  niche?: string | null
  /** What the top videos in her niche do (playbook moves), for choosing what to ask. Never her facts. */
  nicheMoves?: readonly string[]
  /** What her audience struggles with (Reddit pains), for choosing what to ask. Never her facts. */
  pains?: readonly string[]
  /** Her goal for this video (sell, leads, educate, personal_brand, conversations). */
  goal?: string | null
  /** What buyers of products like hers ask, complain about or miss (product_research), for choosing which detail of HER product to ask about. Never her facts. */
  buyers?: readonly string[]
}

/** product_research items → short buyer lines: only what buyers ask, complain about or miss (never competitors or news), at most 4. */
export function buyerLines(items: unknown): string[] {
  if (!Array.isArray(items)) return []
  const out: string[] = []
  for (const it of items as Array<{ kind?: unknown; name?: unknown; detail?: unknown }>) {
    const kind = String(it?.kind ?? '')
    if (kind !== 'complaint' && kind !== 'question' && kind !== 'gap') continue
    const text = String(it?.detail ?? it?.name ?? '').replace(/\s+/g, ' ').trim()
    if (text.length < 12) continue
    out.push(`${kind === 'complaint' ? 'buyers complain' : kind === 'question' ? 'buyers ask' : 'missing in the market'}: ${text.slice(0, 160)}`)
    if (out.length >= 4) break
  }
  return out
}

/** What the top videos in her niche lead with, as short plain lines (structure only, never anyone's facts). */
export function playbookMoves(row: { videos?: number; playbook?: { hook?: { moves?: Array<{ id: string; share: number }> }; opening?: Array<{ id: string; share: number }> } | null } | null | undefined): string[] {
  const pb = row?.playbook
  if (!pb) return []
  const say = (id: string) => id.replace(/_/g, ' ')
  const pct = (n: number) => `${Math.round((n > 1 ? n : n * 100))}%`
  const out: string[] = []
  for (const m of (pb.hook?.moves ?? []).slice(0, 3)) out.push(`hook: ${say(m.id)} (${pct(m.share)} of top videos)`)
  for (const o of (pb.opening ?? []).slice(0, 2)) out.push(`opening: ${say(o.id)} (${pct(o.share)})`)
  return out
}

export interface Anchor { label: string; text: string }

const STOPS = new Set('about after again also because been before being could does doing done each even every from have here into just like made make many more most much must need only other over really same should some such than that their them then there these they thing things this those through very want were what when where which while with would your yours youre will tell said says story time times work works'.split(' '))

const norm = (s: string) => String(s ?? '').toLowerCase().replace(/[’']/g, "'")
const stem = (w: string) => w.replace(/'s$/, '').replace(/(ing|ed|es|s)$/, '')
/** Content words (4+ letters, not a filler word), stemmed. */
export function contentWords(s: string): Set<string> {
  const out = new Set<string>()
  for (const w of norm(s).match(/[a-z][a-z']{3,}/g) ?? []) {
    const t = w.replace(/'+$/, '')
    if (STOPS.has(t)) continue
    out.add(stem(t))
  }
  return out
}

/** What one piece of a story asks for, in plain words (the key's last part). */
const PIECE_INTENT: Record<string, string> = {
  more: 'the rest of this story: what led up to it, what she did, and how it ended',
  when: 'the moment this happened, placed in time the way she remembers it',
  who: 'the other person in this story and what they did or said',
  number: 'the exact number in this story (how many, how long, or how much)',
  lesson: 'what this story taught her, in one line she would say out loud',
  result: 'what changed because of this, ideally something you could see or count',
  feeling: 'what she felt or thought right at that moment',
  why: 'the moment or person that made her believe this, told as what happened',
}

const IMP_INTENT: Record<string, string> = {
  doubter: 'what she would say to someone who doubts it, from what she has seen',
  feeling: 'one moment with it she still remembers clearly',
  who_for: 'the exact kind of person it is for, from someone she actually made it for or sold it to',
}

/** The intent of a question, read from its key. Never changes what is asked, only how it is said. */
export function intentOf(q: SharpenQuestion): string {
  const parts = q.key.split(':')
  const fam = parts[2] ?? ''
  if (fam === 'piece') return PIECE_INTENT[parts[4] ?? ''] ?? 'one more true detail of this story'
  if (fam === 'imp') return IMP_INTENT[parts[4] ?? ''] ?? 'one true detail about it from her own experience'
  if (fam === 'product') return 'one real moment with the product: making it, testing it, or someone using it'
  if (fam === 'request' && /:moment:/.test(q.key)) return 'the real moment her idea names, when it happened and what she did'
  if (fam === 'request') return 'the one fact her idea depends on that she has not given yet'
  if (fam === 'opinion') return 'her own view on this, and what made her think it'
  if (fam === 'steps') return 'how she actually does it, two or three steps in order'
  if (fam === 'proof' || fam === 'number') return 'a result or number from her own work that shows it'
  return 'one real time this happened to her, with when, what happened, and what she did'
}

/** The material a question is about: the story its key names, her product, or her idea plus the closest story. */
export function anchorsFor(q: SharpenQuestion, ctx: SharpenCtx): Anchor[] {
  const parts = q.key.split(':')
  const fam = parts[2] ?? ''
  const out: Anchor[] = []
  if (fam === 'piece') {
    const s = ctx.stories.find((x) => x.id === parts[3])
    if (s) out.push({ label: 'her story', text: s.text })
  }
  if ((fam === 'product' || fam === 'imp') && ctx.product?.name) {
    out.push({ label: 'her product', text: [ctx.product.name, ...(ctx.product.facts ?? []).slice(0, 4)].join('. ') })
  }
  if (ctx.note.trim()) out.push({ label: 'her idea for this video', text: ctx.note.trim() })
  if (fam !== 'piece') {
    const want = contentWords(`${ctx.note} ${ctx.product?.name ?? ''}`)
    const scored = ctx.stories.map((s) => ({ s, n: [...contentWords(s.text)].filter((w) => want.has(w)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)
    for (const x of scored.slice(0, 2)) out.push({ label: 'a related story of hers', text: x.s.text })
  }
  return out.map((a) => ({ ...a, text: a.text.replace(/\s+/g, ' ').trim().slice(0, 400) })).filter((a) => a.text)
}

/** The old template sentences (and the phrases that made them read generic). A rewrite that keeps them is refused. */
export const GENERIC_PHRASES = /\b(tell one time this really happened|in your own work|your niche|in your industry|what is your own view|tell more of it|who else was part of it|when did it happen\?|the one that shows)\b/i

export type SharpenReject = 'empty' | 'not_a_question' | 'too_long' | 'too_short' | 'generic' | 'not_hers' | 'new_number' | 'new_name' | 'same_as_before' | 'new_event'

/** A question that opens on an event ("When you tested it in the microwave, …") says that event happened.
 *  That opening must come from her material: at least half of its content words are hers. */
const EVENT_OPENING = /^(?:when(?!\s+(?:did|do|does|was|were|is|are|have|has|had|would|will|can|could)\b)|after|before|while|since|the (?:night|day|morning|week|time|moment)|that (?:night|day|time|moment))\b([^,;?]*)[,;]/i

/** Questions that are already specific by construction: the request-fact ask quotes her request and wants one fact. */
export function keepAsIs(q: SharpenQuestion): boolean {
  return /^mn:fo:request:/.test(q.key) && !/:moment:/.test(q.key)
}

/** Whether a rewritten question is safe to show: hers, specific, no new facts. */
export function checkSharpened(text: string, q: SharpenQuestion, anchors: readonly Anchor[], ctx: SharpenCtx): { ok: true } | { ok: false; reason: SharpenReject } {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!t) return { ok: false, reason: 'empty' }
  if (!t.endsWith('?') || (t.match(/\?/g) ?? []).length > 2) return { ok: false, reason: 'not_a_question' }
  const words = t.split(' ').length
  if (words > 34) return { ok: false, reason: 'too_long' }
  if (words < 6) return { ok: false, reason: 'too_short' }
  if (GENERIC_PHRASES.test(t)) return { ok: false, reason: 'generic' }
  if (norm(t) === norm(q.question)) return { ok: false, reason: 'same_as_before' }
  const pool = norm([...anchors.map((a) => a.text), ctx.note, ctx.product?.name ?? '', ...(ctx.product?.facts ?? []), ctx.niche ?? ''].join(' '))
  // Two or more details of HERS (from the story, product or idea it is about), not only niche words.
  const mine = contentWords(anchors.map((a) => a.text).join(' '))
  const shared = [...contentWords(t)].filter((w) => mine.has(w))
  if (shared.length < 2) return { ok: false, reason: 'not_hers' }
  // No event she did not tell: an opening clause that states something happened must be hers.
  const ev = EVENT_OPENING.exec(t)
  if (ev) {
    const cw = [...contentWords(ev[1] ?? '')]
    const poolWords = contentWords(pool)
    const in_ = cw.filter((w) => poolWords.has(w)).length
    if (cw.length && in_ / cw.length < 0.5) return { ok: false, reason: 'new_event' }
  }
  // No number she did not give (a question that states "3 weeks" asserts a fact).
  for (const n of t.match(/\d[\d,.]*/g) ?? []) if (!pool.includes(n.replace(/[.,]$/, ''))) return { ok: false, reason: 'new_number' }
  // No proper name she did not give: a capitalised word that is not the first word of a sentence.
  const tokens = t.split(/\s+/)
  for (let i = 1; i < tokens.length; i++) {
    const raw = tokens[i]!.replace(/^["“‘(]+|["”’),.?!:;]+$/g, '')
    if (!/^[A-Z][a-zA-Z'’-]+$/.test(raw) || raw === 'I' || /^I['’]/.test(raw)) continue
    if (/[.?!:]["”’]?$/.test(tokens[i - 1]!)) continue
    if (!pool.includes(norm(raw).replace(/['’]s$/, ''))) return { ok: false, reason: 'new_name' }
  }
  return { ok: true }
}

const INGREDIENT_LINE: Record<string, string> = {
  hook: 'the opening: a surprising moment or claim from her own life that makes someone stop scrolling',
  problem: 'the problem or moment: the real situation she was in',
  proof: 'the proof: a result, number or example from her own life',
  payoff: 'the payoff: the lesson, tip, or what the product did',
}

/** One prompt for all questions of this step (one model call). */
export function sharpenPrompt(qs: ReadonlyArray<{ q: SharpenQuestion; ingredient: string; anchors: readonly Anchor[] }>, ctx: SharpenCtx): { system: string; prompt: string; schema: unknown } {
  const system = 'You rewrite interview questions for a short-video creator. Each question must sound like a sharp producer who has read her material: it names a concrete detail of hers and asks for exactly one thing she can answer from memory in one or two sentences. You never state a fact she did not give: no new numbers, names, places or claims. You never ask what her material already answers.'
  const lines: string[] = []
  if (ctx.niche) lines.push(`Her niche: ${ctx.niche}.`)
  if (ctx.goal) lines.push(`This video's goal: ${ctx.goal}.`)
  if (ctx.nicheMoves?.length) lines.push(`What the top videos in her niche do (use only to choose what to ask for, never as her facts): ${ctx.nicheMoves.slice(0, 5).join('; ')}.`)
  if (ctx.pains?.length) lines.push(`What her audience struggles with (use only to choose which detail matters most, never as her facts, never quote them): ${ctx.pains.slice(0, 5).join('; ')}.`)
  if (ctx.buyers?.length && ctx.product?.name) lines.push(`What buyers of products like ${ctx.product.name} ask, complain about or miss (use only to choose which detail of HER product to ask about; never name another brand, never state these as facts): ${ctx.buyers.slice(0, 4).join('; ')}.`)
  qs.forEach((x, i) => {
    lines.push('')
    lines.push(`QUESTION ${i + 1} (key ${x.q.key})`)
    lines.push(`It must get ${INGREDIENT_LINE[x.ingredient] ?? INGREDIENT_LINE.problem}.`)
    lines.push(`It asks for: ${intentOf(x.q)}.`)
    for (const a of x.anchors) lines.push(`${a.label}: "${a.text}"`)
    lines.push(`Old wording (too generic, do not reuse its phrasing): "${x.q.question}"`)
  })
  lines.push('')
  lines.push('Rules for every question: 8 to 28 words, plain spoken English, one question mark, start from a specific detail in her material above (quote or name it), ask for the one missing thing. Only mention events her material describes; if her material holds no such event, ask whether it happened ("Have you ever…?") instead of saying it did. Never "in your own work", never "your niche", never "tell one time". Return the same keys.')
  const schema = { type: 'OBJECT', properties: { questions: { type: 'ARRAY', items: { type: 'OBJECT', properties: { key: { type: 'STRING' }, question: { type: 'STRING' } }, required: ['key', 'question'] } } }, required: ['questions'] }
  return { system, prompt: lines.join('\n'), schema }
}

export interface SharpenLog { asked: number; sharpened: number; kept: number; reasons: Record<string, number>; ms: number; failed: boolean }

/**
 * Rewrite the step's questions from her material, one model call, with a time limit.
 * Keys, kinds and quick answers are unchanged; a refused or missing rewrite keeps the old sentence.
 */
export async function sharpenQuestions<Q extends SharpenQuestion>(
  qs: readonly Q[],
  ctx: SharpenCtx,
  ingredientOf: (q: Q) => string,
  call: (system: string, prompt: string, schema: unknown) => Promise<string>,
  opts: { timeoutMs?: number; now?: () => number } = {},
): Promise<{ questions: Q[]; log: SharpenLog }> {
  const now = opts.now ?? (() => Date.now())
  const t0 = now()
  const log: SharpenLog = { asked: qs.length, sharpened: 0, kept: 0, reasons: {}, ms: 0, failed: false }
  if (!qs.length) return { questions: [], log }
  // A request-fact question already quotes her exact words and asks for the one fact (often yes or no): kept as it is.
  const items = qs.filter((q) => !keepAsIs(q)).map((q) => ({ q, ingredient: ingredientOf(q), anchors: anchorsFor(q, ctx) }))
  if (!items.length) return { questions: [...qs], log }
  let got = new Map<string, string>()
  try {
    const p = sharpenPrompt(items, ctx)
    const raw = await Promise.race([
      call(p.system, p.prompt, p.schema),
      new Promise<string>((_, rej) => setTimeout(() => rej(new Error('timeout')), opts.timeoutMs ?? 9000)),
    ])
    const parsed = JSON.parse(raw) as { questions?: Array<{ key?: unknown; question?: unknown }> }
    got = new Map((parsed.questions ?? []).filter((x) => typeof x.key === 'string' && typeof x.question === 'string').map((x) => [String(x.key), String(x.question)]))
  } catch { log.failed = true }
  const seen = new Set<string>()
  const byKey = new Map(items.map((x) => [x.q.key, x]))
  const out = qs.map((q0) => {
    const it = byKey.get(q0.key)
    if (!it) return q0
    const { q, anchors } = it
    const text = got.get(q.key)
    if (text === undefined) { log.kept++; log.reasons.missing = (log.reasons.missing ?? 0) + 1; return q }
    const c = checkSharpened(text, q, anchors, ctx)
    const clean = text.replace(/\s+/g, ' ').trim()
    if (!c.ok || seen.has(norm(clean))) { log.kept++; const r = c.ok ? 'duplicate' : c.reason; log.reasons[r] = (log.reasons[r] ?? 0) + 1; return q }
    seen.add(norm(clean))
    log.sharpened++
    return { ...q, question: clean }
  })
  log.ms = now() - t0
  return { questions: out, log }
}
