// GENERATED FROM packages/shared/src/script/blueprintFinish.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
/**
 * THE FOUR BLUEPRINT CHECKS THE REVIEWER FAILED MOST, MADE DETERMINISTIC.
 *
 * ⚠️ SCRIPT BATCH part-3-product (2026-10-03), yes/no blueprint checks:
 *   - only 16% of product scripts SHOWED the product (or its screen, back
 *     camera) in one or two scenes whose lines are about it;
 *   - only 46% had the body deliver what the hook promised;
 *   - only 44% were full length;
 *   - only 56% closed with a next step fitting the goal.
 *
 * The owner's blueprint: mostly she talks to camera; in one or two scenes she
 * shows the product while talking (holds it, opens it, pours it; an app,
 * community or digital product is the back camera on its screen).
 *
 * ⚖️ EVERYTHING HERE IS PURE. No model call, no I/O. The edge function decides
 * when a repair call is worth making; these decide what is wrong and what the
 * deterministic fix is. Nothing here writes a fact: a show action names only
 * the product she attached and a screen the extractor saw; a close reuses her
 * own call to action or a line already in the script.
 *
 * Deno copy is GENERATED (scripts/ci/generate_shared_pilot_core.mjs); no imports.
 */

export interface FinishBeat {
  section?: unknown
  line?: unknown
  action_posing?: unknown
  camera?: unknown
  [k: string]: unknown
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean)

/** Sections that are her face: the opening and the ask. */
const FACE_SECTION = /\b(hook|re-?hook|cta|call to action|close|closing|outro|ask|sign[- ]?off)\b/i
const CLOSE_SECTION = /\b(cta|call to action|close|closing|outro|next step|sign[- ]?off|takeaway)\b/i

// ── 2. THE HOOK'S PROMISE IS PAID ─────────────────────────────────────────

export interface HookPromise {
  kind: 'number' | 'question' | 'claim' | 'none'
  /** The count a numbered hook promises ("3 mistakes" → 3). */
  count: number | null
  /** The hook's content words, stemmed. */
  keys: string[]
}

const NUM_WORD: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
const STOP = new Set(('the and for with that this what your you have from they them then than there their about into just when will would could should does did not but are was were been being its it\'s how why who which here this these those over only really very more most some any all one out get got make made like know need want need thing things nobody everyone people every time ever never most your you\'re i\'m')
  .split(/\s+/))

export function stemKey(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(ing|ers|er|es|ed|s)$/, '')
}

function keysOf(line: string): string[] {
  return [...new Set(words(line.replace(/[^A-Za-z0-9'\s]/g, ' ')).map((w) => w.toLowerCase())
    .filter((w) => w.length >= 4 && !STOP.has(w)).map(stemKey).filter((w) => w.length >= 3))]
}

/** What the hook sets up: a count, a question, or a claim ("the reason…", "here's how…"). */
export function hookPromise(hook: string): HookPromise {
  const h = hook.trim()
  const keys = keysOf(h)
  const m = h.match(/\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+(?:\w+\s+)?(?:things|ways|mistakes|reasons|tips|steps|signs|rules|lessons|secrets|habits|questions|myths|ingredients|tricks|hacks|ideas|facts)\b/i)
  if (m) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : NUM_WORD[m[1].toLowerCase()] ?? null
    return { kind: 'number', count: n, keys }
  }
  if (/\?\s*$/.test(h) || /^(why|how|what|which|who|when|is|are|do|does|can|should)\b/i.test(h)) return { kind: 'question', count: null, keys }
  if (/\b(the (?:reason|secret|truth|trick|one thing|real)|here'?s (?:how|why|what)|what nobody|no one tells|stop doing|the mistake|i (?:found|figured|learned))\b/i.test(h)) {
    return { kind: 'claim', count: null, keys }
  }
  return { kind: 'none', count: null, keys }
}

const ORDINAL = /\b(?:first|second|third|fourth|fifth|one|two|three|four|five|number (?:one|two|three|\d)|\d[.)]|next|another|last|finally)\b/gi

export interface PayoffCheck {
  promise: HookPromise
  paid: boolean
  /** The beat a repair should rewrite to deliver the promise, when unpaid. */
  payoffIndex: number | null
}

/**
 * Is the hook's promise answered by a later beat? A count is paid when the
 * body has at least that many beats or enumerated items; a question or claim
 * when a body beat (not the close) takes up at least two of the hook's own
 * content words (one when the hook has fewer than three).
 */
export function hookPayoff(script: ReadonlyArray<FinishBeat>): PayoffCheck {
  const spoken = script.map((b, i) => (text(b?.line).trim() ? i : -1)).filter((i) => i >= 0)
  const none = { promise: { kind: 'none' as const, count: null, keys: [] }, paid: true, payoffIndex: null }
  if (spoken.length < 3) return none
  const hookIdx = spoken[0]
  const promise = hookPromise(text(script[hookIdx].line))
  if (promise.kind === 'none') return { ...none, promise }
  const closeIdx = spoken[spoken.length - 1]
  const body = spoken.slice(1).filter((i) => i !== closeIdx || !CLOSE_SECTION.test(text(script[i].section)))
  if (!body.length) return { promise, paid: false, payoffIndex: null }
  const overlap = (i: number) => {
    const k = new Set(keysOf(text(script[i].line)))
    return promise.keys.filter((w) => k.has(w)).length
  }
  const scores = body.map((i) => ({ i, s: overlap(i) }))
  const best = scores.reduce((a, b) => (b.s > a.s ? b : a), scores[0])
  if (promise.kind === 'number' && promise.count) {
    const items = body.reduce((n, i) => n + (text(script[i].line).match(ORDINAL)?.length ?? 0), 0)
    const paid = body.length >= promise.count || items >= promise.count
    return { promise, paid, payoffIndex: paid ? null : best.i }
  }
  const need = promise.keys.length >= 3 ? 2 : 1
  const paid = promise.keys.length === 0 || best.s >= need
  return { promise, paid, payoffIndex: paid ? null : best.s > 0 ? best.i : body[0] }
}

/** The repair instruction: rewrite ONE beat so it delivers the hook's promise from supplied facts. */
export function payoffRepairPrompt(script: ReadonlyArray<FinishBeat>, check: PayoffCheck, facts: string): string {
  const hook = text(script.find((b) => text(b?.line).trim())?.line)
  const what = check.promise.kind === 'number'
    ? `the hook promises ${check.promise.count ?? 'a number of'} items; the beat must deliver the ones the body is missing, each named plainly`
    : check.promise.kind === 'question'
      ? 'the hook asks a question; the beat must answer it directly in its first sentence'
      : 'the hook makes a claim; the beat must say exactly what it is (the reason, the trick, the thing)'
  return `HOOK: "${hook}"\nThe body never delivers what this hook sets up: ${what}.\n`
    + 'Rewrite ONLY the beat listed so it delivers it, using ONLY the SUPPLIED FACTS. Keep its voice and about its length.'
    + ' NEVER add a number, name, product, result or experience that is not in the SUPPLIED FACTS.\n\n'
    + `SUPPLIED FACTS:\n${facts.slice(0, 6000)}\n\nFULL SCRIPT (context):\n`
    + script.map((b, i) => `[${i}] ${text(b?.section)}: ${text(b?.line)}`).join('\n')
    + `\n\nREWRITE ONLY: ${check.payoffIndex}\nReturn {"rewrites":[{"index":"<n>","line":"<new line>"}]}`
}

/** Numbers in `line` that are in neither `original` nor `facts` — a payoff that brings one is rejected. */
export function newNumbers(line: string, original: string, facts: string): string[] {
  const nums = (t: string) => (t.match(/\d+(?:[.,]\d+)?/g) ?? [])
  const had = new Set([...nums(original), ...nums(facts)])
  return nums(line).filter((n) => !had.has(n))
}

// ── 4. THE CLOSE FITS THE GOAL ────────────────────────────────────────────

export type CloseGoal = 'question' | 'follow_save' | 'takeaway' | null

/** Which close a goal wants. Selling goals have their own rule (her own CTA). */
export function closeGoalOf(goal: unknown): CloseGoal {
  const g = String(goal ?? '')
  if (g === 'conversations') return 'question'
  if (g === 'followers' || g === 'entertain' || g === 'personal_brand') return 'follow_save'
  if (g === 'educate' || g === 'authority') return 'takeaway'
  return null
}

const FOLLOW_SAVE = /\b(follow|save (?:this|it)|saved|bookmark|part (?:two|2)|next one|subscribe|share (?:this|it))\b/i
const TAKEAWAY = /\b(remember|takeaway|take away|bottom line|the lesson|so next time|in short|that'?s (?:the|it)|the one thing|start with)\b/i

export function closeFits(close: string, want: CloseGoal): boolean {
  const c = close.trim()
  if (!want || !c) return want === null
  if (want === 'question') return /\?\s*["')\]]*\s*$/.test(c)
  // ⚠️ BATCH PART-13 (2026-10-04): a story or entertain video that ended on a
  // real question to the viewer got "Save this so you have it next time."
  // glued after it, and the reviewer marked it every time ("nobody saves a
  // story about dumped beans"). A question back to the viewer already does a
  // reach video's job.
  if (want === 'follow_save') return FOLLOW_SAVE.test(c) || /\?\s*["')\]]*\s*$/.test(c) || ASKS_VIEWER.test(c) || HAS_CTA.test(c)
  return TAKEAWAY.test(c)
}

// A question followed by "Tell me below." still asks the viewer something.
const ASKS_VIEWER = /\?[^?]*\b(tell me|let me know|drop it|in the comments|below)\b[^?]*$/i

// Any real call to action already closes a reach video (owner: no "Save this" after a CTA).
const HAS_CTA = /\b(link in (my )?bio|stick around|follow (along|me)|check out|grab (a|your)|order|book|dm me|message me|send me|head (over )?to|tell me|let me know|in the comments)\b/i

const FOLLOW_ASK_LIKE = /\b(follow (for|me|my|along)|give (me|us) a follow|hit (the )?follow)\b/i

/**
 * The close sentence for this goal, written only from what is supplied: her
 * own call to action when it already fits, else a line with no fact in it
 * (a question back to the viewer, a save line), or a takeaway that restates
 * the payoff beat's own first sentence. Null when nothing fitting is safe.
 */
export function goalCloseSentence(
  want: CloseGoal,
  opts: { herCta?: string; payoffLine?: string; followAllowed?: boolean; topic?: string },
): string | null {
  if (!want) return null
  const cta = (opts.herCta ?? '').trim()
  if (cta && words(cta).length >= 3 && closeFits(cta, want) && (opts.followAllowed || !FOLLOW_ASK_LIKE.test(cta))) {
    return /[.!?]$/.test(cta) ? cta : `${cta}.`
  }
  if (want === 'question') return 'What would you do — tell me in the comments?'
  // ⚠️ OWNER 2026-10-04: "Save this so you have it next time" adds nothing and
  // was glued after real CTAs. No generic save line: follow when allowed, else none.
  if (want === 'follow_save') return opts.followAllowed ? 'Follow along for the next one.' : null
  // ⚠️ BATCH PART-14: "So remember: and this is the part people miss." The
  // takeaway is the payoff's first sentence that SAYS something, never a
  // bridge line ("And this is the part…", "Here is the thing").
  const BRIDGE = /^(?:and|but|so|now|here(?:'s| is)|this is|that'?s|okay|ok)\b.{0,40}(?:part|thing|secret|catch|where|why|miss|wrong)\b[^.!?]*[.!?]?$/i
  const first = (opts.payoffLine ?? '').split(/(?<=[.!?])\s+/).map((x) => x.trim()).find((x) => x && !BRIDGE.test(x)) ?? ''
  if (first && words(first).length >= 4 && words(first).length <= 16) {
    return `So remember: ${first.charAt(0).toLowerCase()}${first.slice(1).replace(/[.!?]*$/, '.')}`
  }
  return null
}

/**
 * Give the script a goal-fitting close. The last spoken beat is checked; if it
 * already fits, nothing changes. If it is a close section that does not fit,
 * the sentence is appended to it; otherwise a CTA beat is added at the end.
 */
export function ensureGoalClose<T extends FinishBeat>(
  script: readonly T[],
  goal: unknown,
  opts: { herCta?: string; payoffLine?: string; followAllowed?: boolean },
): { script: T[]; changed: 'none' | 'appended' | 'added'; want: CloseGoal } {
  const want = closeGoalOf(goal)
  const out = script.map((b) => b)
  const spoken = out.map((b, i) => (text(b?.line).trim() ? i : -1)).filter((i) => i >= 0)
  if (!want || spoken.length < 2) return { script: out, changed: 'none', want }
  const last = spoken[spoken.length - 1]
  if (closeFits(text(out[last].line), want)) return { script: out, changed: 'none', want }
  const sentence = goalCloseSentence(want, opts)
  if (!sentence) return { script: out, changed: 'none', want }
  if (CLOSE_SECTION.test(text(out[last].section))) {
    const line = text(out[last].line).trim()
    out[last] = { ...out[last], line: `${/[.!?]$/.test(line) ? line : `${line}.`} ${sentence}` }
    return { script: out, changed: 'appended', want }
  }
  out.push({ section: 'CTA', line: sentence, camera: 'front', action_posing: 'Looks into the lens for the last line.' } as unknown as T)
  return { script: out, changed: 'added', want }
}
