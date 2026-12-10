// ONE SELF-EDIT PASS (owner, 11 Dec, idea 8). After the script is checked and finished, one model read may only:
//   1. cut a line, or part of a line, that says again what an earlier line already said;
//   2. tighten the first line (the hook): shorter, the most concrete words first.
// It may never add a fact. That is enforced here in code, not trusted to the model: every edited line may use only words
// that are already in the script lines it names as its sources, its numbers and negations must come from them, and the
// ending stays. The caller then runs the edited script through the SAME fact check and finish (checkAgainstPlan,
// polishFactsOnly, finishScript); if that check cuts or replaces anything, the edit is thrown away (lesson P2: a later step
// must never undo or worsen what is delivered).

export interface EditBeat { section?: unknown; line?: unknown; source_ids?: unknown; layer_tag?: unknown; [k: string]: unknown }
export interface EditedLine { text: string; from: number[] }
export type EditVerdict = { ok: true; beats: EditBeat[]; record: EditRecord } | { ok: false; why: string; record: EditRecord }
export interface EditRecord { lines_before: number; lines_after: number; words_before: number; words_after: number; hook_before: number; hook_after: number; cut_lines: number; reason?: string }

export const EDIT_SYSTEM = `You are the final editor of a short talking-head video script (one person, to camera, filmed on a phone). The script is already checked: every fact in it is true and comes from the creator. You make ONE light pass and may only do two things:
1. CUT REPEATS: if a line, or part of a line, says again what an earlier line already said (the same moment, the same number, the same point, the hook's moment retold), cut the later telling. Never cut the last line (the ending or call to action).
2. TIGHTEN THE HOOK: line 1 should stop the scroll in under 3 seconds. Make it shorter and put its most concrete words (a number, a result, a reaction, a failure) first. You may take those words from a later line of the script; then cut them from that later line so they are not said twice.
Every line stays a full, natural spoken sentence with its verb: never turn a sentence into a fragment or a headline ("Eleven double replies sent in one month." is wrong; "We sent eleven double replies in one month." is right). Most scripts need zero or one change; never cut more than one line.
You may NOT add anything: no new word that carries meaning, no new fact, number, time, name, place, feeling, result or claim, no new line. Only cut words, reorder words, and join with plain links (so, and, but, then, because). Keep every other line as written. If nothing needs cutting and the hook is already tight, return the script unchanged.
Return JSON {"lines":[{"text":"the edited line","from":[numbers of the original lines this line uses]}]}, in spoken order.`

export function editPrompt(lines: readonly string[], ctx: { goal?: string | null; request?: string | null } = {}): string {
  return `GOAL: ${ctx.goal ?? '?'}\nREQUEST: ${ctx.request ?? '?'}\n\nSCRIPT (numbered spoken lines):\n${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}`
}

// Words that carry no fact: links, pronouns, articles, light verbs. An edited line may add these and nothing else.
const FREE = new Set(('the and but then because that this these those there here its it\'s was were are has had have for with from into onto out about '
  + 'what when who how just now one ones you your yours mine our ours they them their she her him his all any can could would will '
  + 'did does doing done get got make made let lets which while also too very really still even than then thing things way '
  + 'been being not').split(/\s+/))
const NEG = /\b(?:not|never|no|none|nothing|nobody|without|n't|cannot|can't|won't|don't|didn't|doesn't|isn't|wasn't|weren't|aren't|haven't|hasn't|hadn't)\b/gi
const tok = (t: string) => String(t ?? '').toLowerCase().replace(/[’]/g, "'").match(/[a-z][a-z']{2,}/g) ?? []
const stem = (w: string) => { const x = w.replace(/'s$/, '').replace(/'/g, ''); return x.length > 4 ? x.replace(/(?:ing|ed|es|ly|s)$/, '') : x.length > 3 ? x.replace(/s$/, '') : x }
const content = (t: string) => tok(t).filter((w) => !FREE.has(w) && !FREE.has(w.replace(/'s$/, ''))).map(stem)
const nums = (t: string) => (String(t ?? '').toLowerCase().match(/\d[\d,.]*%?|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|thousand|million|half|double|twice)\b/g) ?? []).map((x) => x.replace(/,/g, ''))
const negs = (t: string) => (String(t ?? '').toLowerCase().replace(/[’]/g, "'").match(NEG) ?? []).length
const wc = (t: string) => String(t ?? '').split(/\s+/).filter(Boolean).length
const norm = (t: string) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Parses the model's answer into edited lines; null when it is not the shape asked for. */
export function readEdit(answer: unknown): EditedLine[] | null {
  let j: unknown = answer
  try { if (typeof answer === 'string') j = JSON.parse(answer) } catch { return null }
  // The model sometimes answers in the writer's own shape ({"script":[{"line"…}]}) or as a bare list: all read the same.
  const o = j as { lines?: unknown; script?: unknown }
  const arr = Array.isArray(j) ? j : Array.isArray(o?.lines) ? o.lines : Array.isArray(o?.script) ? o.script : null
  if (!Array.isArray(arr) || !arr.length) return null
  const out: EditedLine[] = []
  for (const x of arr) {
    const r = x as { text?: unknown; line?: unknown; from?: unknown; source_ids?: unknown }
    const text = String(r?.text ?? r?.line ?? '').trim()
    const f = Array.isArray(r?.from) ? r.from : Array.isArray(r?.source_ids) ? r.source_ids : []
    const from = (f as unknown[]).map((n) => Number(n)).filter((n) => Number.isInteger(n))
    if (!text) continue
    out.push({ text, from })
  }
  return out.length ? out : null
}

/** THE CODE GUARD. Every edited line is built only from the words of the lines it names; nothing is added. */
export function guardEdit(beats: readonly EditBeat[], edited: readonly EditedLine[], opts: { minKeep?: number } = {}): EditVerdict {
  const lines = beats.map((b) => String(b.line ?? '').trim())
  const spoken = lines.map((l, i) => ({ l, i })).filter((x) => x.l)
  const wb = spoken.reduce((s, x) => s + wc(x.l), 0)
  const rec: EditRecord = { lines_before: spoken.length, lines_after: edited.length, words_before: wb, words_after: edited.reduce((s, e) => s + wc(e.text), 0), hook_before: wc(spoken[0]?.l ?? ''), hook_after: wc(edited[0]?.text ?? ''), cut_lines: Math.max(0, spoken.length - edited.length) }
  const fail = (why: string): EditVerdict => ({ ok: false, why, record: { ...rec, reason: why } })
  if (!spoken.length) return fail('empty_script')
  // Line numbers are 1-based over the spoken lines.
  const src = (n: number) => spoken[n - 1]
  if (edited.length > spoken.length) return fail('added_line')
  if (rec.words_after > rec.words_before) return fail('longer')
  if (rec.words_after < Math.ceil(rec.words_before * (opts.minKeep ?? 0.7))) return fail('cut_too_much')
  if (rec.hook_after > rec.hook_before && rec.hook_after > 14) return fail('hook_longer')
  const used = new Set<number>()
  for (const e of edited) {
    if (!e.from.length || e.from.some((n) => !src(n))) return fail('bad_from')
    const from = e.from.map((n) => src(n)!.l).join(' ')
    const allowed = new Set(content(from))
    const extra = content(e.text).filter((w) => !allowed.has(w))
    if (extra.length) return fail(`new_words:${extra.slice(0, 3).join(',')}`)
    const have = nums(from)
    if (nums(e.text).some((n) => !have.includes(n))) return fail('new_number')
    if (negs(e.text) < Math.min(negs(from), 1) && negs(from) > 0 && e.from.length === 1) return fail('dropped_negation')
    // No fragments: an edited line is never shorter than 5 words unless a line it came from already was.
    if (wc(e.text) < Math.min(5, ...e.from.map((n) => wc(src(n)!.l)))) return fail('fragment')
    for (const n of e.from) used.add(n)
  }
  // The ending stays last: the original last spoken line feeds the last edited line.
  if (!edited[edited.length - 1]!.from.includes(spoken.length)) return fail('ending_moved')
  // Every original line is either used or cut as a repeat of something kept (it may not vanish with its own fact unless
  // its words are said elsewhere): a cut line must have at least 60% of its content words in the edited script.
  const keptWords = new Set(edited.flatMap((e) => content(e.text)))
  for (let n = 1; n <= spoken.length; n++) {
    if (used.has(n) && edited.some((e) => e.from.length === 1 && e.from[0] === n)) continue
    const cw = content(src(n)!.l)
    if (!cw.length) continue
    const said = cw.filter((w) => keptWords.has(w)).length / cw.length
    if (!used.has(n) && said < 0.6) return fail('cut_not_a_repeat')
  }
  // Rebuild beats: each edited line takes the section, layer and source ids of the lines it came from (first one leads).
  const out: EditBeat[] = edited.map((e) => {
    const first = beats[spoken[e.from[0]! - 1]!.i]!
    const ids = [...new Set(e.from.flatMap((n) => { const b = beats[spoken[n - 1]!.i]!; return Array.isArray(b.source_ids) ? b.source_ids.map(String) : [] }))]
    return { ...first, line: e.text, source_ids: ids }
  })
  return { ok: true, beats: out, record: rec }
}

/** True when the edit changed nothing worth a re-check (same lines, same order). */
export function unchanged(beats: readonly EditBeat[], edited: readonly EditedLine[]): boolean {
  const a = beats.map((b) => norm(String(b.line ?? ''))).filter(Boolean)
  return a.length === edited.length && a.every((x, i) => x === norm(edited[i]!.text))
}

/** After the re-check: the edit stands only if the fact check kept every edited line as it was (no cut, no replace). */
export function recheckHeld(editedLines: readonly string[], afterCheck: readonly string[]): boolean {
  const a = editedLines.map(norm).filter(Boolean)
  const b = afterCheck.map(norm).filter(Boolean)
  return a.length === b.length && a.every((x, i) => x === b[i])
}
