// Panel-current-9 fixes. Every fixture is MADE UP (a fictional pottery creator,
// "Kiln Notes"); no model is called, nothing is paid. The attempt durations
// below are seconds only (script_attempts, panels 8 and 9): no script text.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { ASYNC_WRITER_END_MS, WRITER_HEDGE_AT_MS, asyncPolishOn, runHedged, applyPolishRewrites, polishEditorPrompt } from '../asyncPolish.js'
import {
  dedupeSpokenLines, dedupByStoryItem, holdSpokenFloor, refillToFloor, spokenLineCount, SPOKEN_LINE_FLOOR,
  withAuditPatterns, type LedgerItem, type RepairAuditEntry,
} from '../inventionGate.js'

const item = (o: Partial<LedgerItem> & Pick<LedgerItem, 'id' | 'origin' | 'text'>): LedgerItem => ({
  product_id: null, field: null, numbers: [], first_party: true, live: false, source_label: o.origin, ...o,
})
const KILN = 'p-kiln'
const STORY = 'A buyer at the spring fair turned my mug over and asked why the bottom was bare clay, so now I explain it on every label.'
const ledger: LedgerItem[] = [
  item({ id: 's1', origin: 'her_story', text: STORY }),
  item({ id: 'f1', origin: 'her_fact', text: 'I leave the foot ring unglazed so the mug never fuses to the kiln shelf.' }),
  item({ id: 'f2', origin: 'her_fact', text: 'Sand the bare foot ring with fine paper so it never scratches your table.' }),
  item({ id: 'p1', origin: 'product_fact', product_id: KILN, field: 'description', text: 'Kiln Notes: A short letter every month about one glaze test' }),
]

// ── 1. the writer end ───────────────────────────────────────────────────────

describe('1. the writer may run to 125 s; a slow writer never 500s', () => {
  afterEach(() => { vi.useRealTimers() })
  it('the end is 125 s and the hedge still starts at 30 s', () => {
    expect(ASYNC_WRITER_END_MS).toBe(125_000)
    expect(WRITER_HEDGE_AT_MS).toBe(30_000)
  })
  it('a writer that needs 100 s now returns (it was cut at 84 s on panel 9)', async () => {
    vi.useFakeTimers()
    const startedAt = Date.now() - 10_000
    const slow = (ms: number) => (t: number, signal: AbortSignal) => new Promise<string>((res, rej) => {
      const done = ms <= t
      const h = setTimeout(() => (done ? res('{}') : rej(new Error('timeout'))), done ? ms : t)
      signal.addEventListener('abort', () => { clearTimeout(h); rej(new Error('aborted')) }, { once: true })
    })
    const p = runHedged([{ base: ASYNC_WRITER_END_MS, run: slow(90_000) }, { base: ASYNC_WRITER_END_MS, run: slow(80_000) }], () => true, { startedAt })
    await vi.runAllTimersAsync()
    const r = await p
    expect(r.text).toBe('{}')
    expect(Date.now() - startedAt).toBeLessThanOrEqual(ASYNC_WRITER_END_MS)
  })
})

// ── 2. checks never empty a script ─────────────────────────────────────────

describe('2. a de-dup never takes a script under the floor; a short script is refilled', () => {
  // The shape of all 3 panel-9 rescues: 3 beats from the writer, the de-dup removes 1.
  const three = [
    { section: 'hook', line: 'The bottom of a handmade mug is bare clay on purpose.' },
    { section: 'body', line: 'The bottom of a handmade mug is bare clay, on purpose.' },
    { section: 'cta', line: 'Turn your mug over and tell me what you see on the bottom.' },
  ]
  it('the de-dup alone would leave 2 lines', () => {
    expect(spokenLineCount(dedupeSpokenLines(three).script)).toBe(2)
  })
  it('holdSpokenFloor keeps the 3 lines (the repeat stays for review)', () => {
    const d = dedupeSpokenLines(three)
    const h = holdSpokenFloor(three, d.script)
    expect(h.held).toBe(true)
    expect(h.script).toEqual(three)
  })
  it('a de-dup that keeps the floor still applies', () => {
    const four = [...three.slice(0, 2), { section: 'body', line: 'I leave the foot ring unglazed so it never fuses to the shelf.' }, three[2]!]
    const h = holdSpokenFloor(four, dedupeSpokenLines(four).script)
    expect(h.held).toBe(false)
    expect(spokenLineCount(h.script)).toBe(3)
  })
  it('refillToFloor adds her own unused items before the close', () => {
    const two = [three[0]!, three[2]!]
    const r = refillToFloor(two, ledger, KILN)
    expect(r.added).toBeGreaterThanOrEqual(1)
    expect(spokenLineCount(r.script as Array<{ line?: unknown }>)).toBeGreaterThanOrEqual(SPOKEN_LINE_FLOOR)
    expect((r.script[r.script.length - 1] as { line: string }).line).toBe(three[2]!.line)
    expect((r.script[0] as { line: string }).line).toBe(three[0]!.line)
  })
})

// ── 3. line 1 stays the recorded pick ──────────────────────────────────────

describe('3. the hook is never dropped by story de-dup, never touched by polish', () => {
  it('a story_open hook that paraphrases her story survives the story de-dup (5 of 5 panel-9 cases)', () => {
    const hook = 'A spring fair buyer asked why my mug bottom was bare clay.'
    const script = [{ line: hook }, { line: STORY }, { line: 'Tell me what you find.' }]
    const r = dedupByStoryItem(script, ledger)
    expect(r.script[0]!.line).toBe(hook)
    expect(r.record.beats_dropped).toBe(0)
  })
  it('a later paraphrase is still dropped', () => {
    const script = [{ line: 'Your mug bottom is bare clay for a reason.' }, { line: STORY }, { line: 'A buyer at the spring fair asked why my mug bottom was bare clay.' }, { line: 'Turn your mug over.' }]
    const r = dedupByStoryItem(script, ledger)
    expect(r.record.dropped).toBe(1)
    expect(r.script[0]!.line).toBe(script[0]!.line)
  })
  it('polish rejects a rewrite of line 1, even with an empty beat before it', () => {
    const beats = [{ section: 'x', line: '' }, { section: 'hook', line: 'The hook line stays exactly as picked.' }, { section: 'body', line: 'A middle line.' }, { section: 'cta', line: 'The close.' }]
    const a = applyPolishRewrites(beats, JSON.stringify({ rewrites: [{ index: '0', line: 'A brand new opening line here.' }, { index: '1', line: 'Another brand new opening line.' }] }), '')
    expect(a.kept).toBe(0)
    expect(a.next[1]!.line).toBe(beats[1]!.line)
  })
  it('the editor prompt tells it never to rewrite the hook', () => {
    expect(polishEditorPrompt([{ section: 'hook', line: 'x' }], '')).toMatch(/NEVER rewrite the hook/)
    expect(polishEditorPrompt([{ section: 'hook', line: 'x' }], '')).not.toMatch(/rewrite line 1 or 2/)
  })
})

// ── 4. the audit row records the pattern type ──────────────────────────────

describe('4. narrow-repair audit rows carry the pattern type', () => {
  const base: Omit<RepairAuditEntry, 'text' | 'pattern'> = { round: 1, i: 1, surface: 'script', action: 'asked', class: 'I', reason: 'invented_frequency', item_ids: [] }
  it('an invented frequency is recorded as frequency; a plain line as null', () => {
    const rows = withAuditPatterns([
      { ...base, text: 'I glaze a new test tile every single morning.', pattern: null },
      { ...base, text: 'Turn your mug over.', pattern: null },
    ], ledger)
    expect(rows[0]!.pattern).toBe('frequency')
    expect(rows[1]!.pattern).toBeNull()
  })
})
