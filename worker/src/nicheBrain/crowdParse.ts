// TEST VIEWERS v2 ("Crowd"), the pure parts: prompts, schemas, tallies, guards.
//
// ⚖️ OWNER 10 Dec: the viewers must make scripts better, for everyone, with a
// Reddit brain. The old loop (audience.ts, AUDIENCE_REWRITE) rewrote lines and
// swapped line 1 for the "best tested hook"; offline on the 38 that took 6.62 →
// 5.22: the swapped hook retold line 2 in every script, and its rewrites added
// claims she never made. So the viewers no longer write. They:
//   1. watch the checked script and give at most 3 notes on HOW it is said,
//   2. the writer revises its own draft from those notes, from her material only,
//   3. the revision goes through the writer's own final check (runFinalChain),
//   4. the viewers compare the two blind, both orders, and the revision is kept
//      only when they prefer it (KEEP_AT of 20 votes).
// Offline the blind pick agreed with the grader 26 of 28 times.

export const CROWD_VERSION = 1
/** Votes (of 20: 10 viewers × both orders) the revision needs to replace the script. */
export const KEEP_AT = 12
/** A revision shorter than this share of the original's spoken words is not offered to the viewers:
 *  offline, the revisions that lost the most words lost the most score (the grader's top complaint is "too short"). */
export const MIN_WORDS_SHARE = 0.85
/** At most this many notes go to the writer. */
export const MAX_NOTES = 3

export interface CrowdBrain { niche: string | null; subNiche: string | null; audience: string | null; says: string[] }

export function brainBlock(b: CrowdBrain): string {
  const says = b.says.map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 12)
  return `HER NICHE: ${b.niche ?? '?'} / ${b.subNiche ?? '?'}\nHER AUDIENCE: ${b.audience ?? '?'}\nWHAT REAL PEOPLE IN HER NICHE SAY:\n${says.map((t) => `- ${t}`).join('\n') || '- (none on file)'}`
}

const VIEWERS = 'Play 10 real viewers of her niche: loyal fans, buyers, sceptics, fast scrollers who do not know her, learners. Ground them in HER AUDIENCE and in what REAL PEOPLE IN HER NICHE SAY (their own words, from Reddit and comments).'

export const NOTES_SYSTEM = [
  'You run a test audience for a short-form talking-head video, BEFORE the creator films it.',
  VIEWERS,
  'Each viewer watches the script line by line and says where they would scroll away and why.',
  `Then give at most ${MAX_NOTES} NOTES for the creator, the ones most viewers agree on, most important first. A note names the line number and what to change in HOW it is said or ordered: a hook that does not stop anyone, a line that retells the line before it, a line that drifts off the thread, a missing bridge, an ending that does not pay off the hook or does not tell this viewer what to do or think next, a line that sounds like an ad.`,
  'NEVER ask for a new fact, number, story, result, customer, price or claim. If something is missing that only she could supply, leave it out. If the script already works, return no notes.',
  'NEVER suggest cutting one of her details, steps, numbers or story moments: a short video loses viewers. Suggest a cut only for a sentence that says again what another line already said, and then say which words to keep.',
  'Reply JSON: {"viewers":[{"who":"label","left_at":line number or 0 if watched to the end,"why":"short"}],"notes":["Line N: ..."]}.',
].join('\n')
export const NOTES_SCHEMA = {
  type: 'OBJECT',
  properties: {
    viewers: { type: 'ARRAY', items: { type: 'OBJECT', properties: { who: { type: 'STRING' }, left_at: { type: 'INTEGER' }, why: { type: 'STRING' } }, required: ['who', 'left_at', 'why'] } },
    notes: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['viewers', 'notes'],
}
export interface CrowdNotes { viewers: Array<{ who: string; left_at: number; why: string }>; notes: string[] }

export function numbered(lines: readonly string[]): string {
  return lines.map((l, i) => `${i + 1}. ${l}`).join('\n')
}

export function notesPrompt(brain: CrowdBrain, request: string, goal: string | null, lines: readonly string[]): string {
  return `${brainBlock(brain)}\nREQUEST: ${request}\nGOAL: ${goal ?? '?'}\n\nSCRIPT (numbered spoken lines):\n${numbered(lines)}`
}

export function normalizeNotes(raw: unknown): CrowdNotes | null {
  const r = (raw && typeof raw === 'object' ? raw : null) as Record<string, unknown> | null
  if (!r) return null
  const t = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, n) : null)
  const viewers = (Array.isArray(r.viewers) ? r.viewers : []).flatMap((v) => {
    const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
    const who = t(o.who, 40), why = t(o.why, 200)
    const at = Number(o.left_at)
    return who && why ? [{ who, why, left_at: Number.isFinite(at) && at > 0 ? Math.round(at) : 0 }] : []
  }).slice(0, 10)
  const notes = (Array.isArray(r.notes) ? r.notes : []).map((n) => t(n, 300)).filter((n): n is string => !!n).slice(0, MAX_NOTES)
  return { viewers, notes }
}

export const REVISE_SYSTEM = [
  'You write short talking-head video scripts (one person, to camera, filmed on a phone) for a creator, in her voice, from her own material and the beat plan you are given.',
  'Test viewers from her niche watched the checked script. Rewrite the draft so it fixes their notes.',
  'Every rule still holds: use only her material, with the same source_ids on every line that carries one of her facts; never invent a fact, number, time, name, place, person, feeling, result or claim; never merge two events; a craft line (hook frame, bridge, the turn, the ending the goal needs) carries no fact at all. A note that would need a new fact is skipped.',
  'Line 1 is the hook and line 2 never retells it: say each moment once. Keep what the viewers did not complain about.',
  'KEEP EVERY DETAIL, STEP AND NUMBER OF HERS that the draft says. Fix a repeat by merging the two sentences, never by dropping her content. The revision must be about as long as the draft, and never more than the word limit given with the draft.',
  'Return JSON {"script":[{"section":"Hook|Story|Point|Product|CTA","line":"...","source_ids":["item ids"],"layer_tag":"fact|opinion|style"}],"hook_options":["..."]}.',
].join('\n')

export const REVISE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    script: { type: 'ARRAY', items: { type: 'OBJECT', properties: { section: { type: 'STRING' }, line: { type: 'STRING' }, source_ids: { type: 'ARRAY', items: { type: 'STRING' } }, layer_tag: { type: 'STRING' } }, required: ['line'] } },
    hook_options: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['script'],
}

export function revisePrompt(a: { request: string; goal: string | null; voice?: string | null; material: string; plan: string; draft: ReadonlyArray<Record<string, unknown>>; checked: readonly string[]; notes: readonly string[]; maxWords?: number | null }): string {
  const draft = a.draft.map((b) => ({ section: b.section ?? null, line: b.line ?? '', source_ids: Array.isArray(b.source_ids) ? b.source_ids : [] }))
  return [
    `REQUEST: ${a.request}`,
    `GOAL: ${a.goal ?? '?'}`,
    ...(a.voice ? [`HER VOICE: ${a.voice}`] : []),
    '',
    a.material,
    '',
    a.plan,
    '',
    `THE DRAFT (JSON):\n${JSON.stringify({ script: draft })}`,
    ...(a.maxWords ? [`WORD LIMIT: about as long as the draft, never more than ${a.maxWords} spoken words.`] : []),
    '',
    `AFTER THE CHECKS, THE SCRIPT READ:\n${numbered(a.checked)}`,
    '',
    `WHAT TEST VIEWERS FROM HER NICHE SAID:\n${a.notes.map((n) => `- ${n}`).join('\n')}`,
  ].join('\n')
}

export const PICK_SYSTEM = [
  'You run a test audience for a short-form talking-head video, BEFORE the creator films it.',
  VIEWERS,
  'You see two versions of the same video, A and B. Each viewer imagines scrolling into each one and says which they would watch to the END and remember. Judge only what is said: does line 1 make you stop, does every line pull you to the next, is anything repeated, does it pay off what it opened, does it end with what this viewer wants next.',
  'Repetition, a hook that is retold by the next line, vague claims, and lines that sound like an ad all lose viewers. A real moment and a clear payoff win them.',
  'Reply JSON: {"votes":[{"who":"short label","pick":"A"|"B","why":"one short reason"}],"winner":"A"|"B"}. Exactly 10 votes.',
].join('\n')
export const PICK_SCHEMA = {
  type: 'OBJECT',
  properties: {
    votes: { type: 'ARRAY', items: { type: 'OBJECT', properties: { who: { type: 'STRING' }, pick: { type: 'STRING', enum: ['A', 'B'] }, why: { type: 'STRING' } }, required: ['who', 'pick', 'why'] } },
    winner: { type: 'STRING', enum: ['A', 'B'] },
  },
  required: ['votes', 'winner'],
}

export function pickPrompt(brain: CrowdBrain, request: string, goal: string | null, a: readonly string[], b: readonly string[]): string {
  return `${brainBlock(brain)}\nREQUEST: ${request}\nGOAL: ${goal ?? '?'}\n\nVERSION A:\n${numbered(a)}\n\nVERSION B:\n${numbered(b)}`
}

/** Votes for the original and the revision over both orders: in the first
 *  call the original is A, in the second it is B, so position bias cancels. */
export function tallyPick(originalFirst: unknown, revisionFirst: unknown): { original: number; revision: number; why: string[] } {
  const votes = (r: unknown) => ((r && typeof r === 'object' && Array.isArray((r as { votes?: unknown }).votes)) ? (r as { votes: Array<{ pick?: unknown; why?: unknown }> }).votes : []).slice(0, 10)
  const v1 = votes(originalFirst), v2 = votes(revisionFirst)
  const original = v1.filter((v) => v.pick === 'A').length + v2.filter((v) => v.pick === 'B').length
  const revision = v1.filter((v) => v.pick === 'B').length + v2.filter((v) => v.pick === 'A').length
  const why = [...v1, ...v2].map((v) => (typeof v.why === 'string' ? v.why.slice(0, 160) : '')).filter(Boolean).slice(0, 6)
  return { original, revision, why }
}

const longWords = (s: string) => String(s).toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter((w) => w.length > 3)
/** "a~b" when line b mostly repeats line a (70%+ of its long words appear in
 *  an earlier line), else null. A retold hook is the old loop's main failure. */
export function repeatedLine(lines: readonly string[]): string | null {
  for (let i = 1; i < lines.length; i++) {
    const w = new Set(longWords(lines[i]))
    if (w.size < 4) continue
    for (let j = 0; j < i; j++) {
      const o = new Set(longWords(lines[j]))
      if ([...w].filter((x) => o.has(x)).length / w.size >= 0.7) return `${j + 1}~${i + 1}`
    }
  }
  return null
}

/** Real audience words for the viewers: the audience lines the plan already
 *  chose for this request, the outside items the writer was shown, then her
 *  niche's Reddit items closest to the request. Never a test viewer's own
 *  question (those are not real people). Deduped, at most 12. */
export function brainSays(a: { planAudience?: unknown; outside?: unknown; reddit?: unknown; request: string }): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const add = (t: unknown) => {
    if (typeof t !== 'string') return
    const x = t.replace(/\s+/g, ' ').trim().slice(0, 220)
    const k = x.toLowerCase()
    if (x.length < 8 || seen.has(k) || /asked by a test viewer/i.test(x)) return
    seen.add(k); out.push(x)
  }
  for (const t of Array.isArray(a.planAudience) ? a.planAudience : []) add(typeof t === 'string' ? t : (t as { text?: unknown })?.text)
  for (const o of Array.isArray(a.outside) ? a.outside : []) {
    const kind = String((o as { kind?: unknown })?.kind ?? '')
    if (/reddit|objection|question|pain|audience/i.test(kind)) add((o as { text?: unknown })?.text)
  }
  const req = new Set(longWords(a.request))
  const reddit = (Array.isArray(a.reddit) ? a.reddit : [])
    .map((r) => ({ text: String((r as { text?: unknown })?.text ?? ''), weight: Number((r as { weight?: unknown })?.weight ?? 0) }))
    .map((r) => ({ ...r, hit: longWords(r.text).filter((w) => req.has(w)).length }))
    .sort((x, y) => y.hit - x.hit || y.weight - x.weight)
  for (const r of reddit) { if (out.length >= 12) break; add(r.text) }
  return out.slice(0, 12)
}

export function spokenWords(lines: readonly string[]): number {
  return lines.join(' ').split(/\s+/).filter(Boolean).length
}
