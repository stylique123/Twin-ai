// DISCONNECT TEST, ledger row 22: spoken de-dup (#1291). Kill switch SPOKEN_DEDUP=false.
// Fictional fixture only (a made-up potter). No model call.
import { describe, it, expect } from 'vitest'
import { dedupeSpokenLines } from '../../inventionGate'
import { EDGE } from './edge'

const HOOK = 'I burned three batches of teal glaze before the kiln behaved.'
const SCRIPT = [
  { line: HOOK, section: 'hook' },
  { line: 'Three batches of teal glaze burned before my kiln behaved.', section: 'build' },
  { line: 'The fix was a slower cool-down after the last firing.', section: 'turn' },
]

describe('SPOKEN_DEDUP: one path, on for every account', () => {
  it('the switch is gone', () => {
    expect(EDGE).not.toContain("Deno.env.get('SPOKEN_DEDUP')")
  })
  it('the line restating the hook is removed', () => {
    expect(dedupeSpokenLines(SCRIPT).script.map((b) => b.line)).toEqual([HOOK, SCRIPT[2]!.line])
  })
  it('the edge always calls it, and always asks the worker gate for spoken_dedup', () => {
    expect(EDGE).toContain('const dd = dedupeSpokenLines(bpd.script as Array<{ line?: unknown }>, protect)')
    expect(EDGE).toMatch(/const panel7GateExtras = \(\): Record<string, unknown> => \(\{\n    spoken_dedup: true,/)
  })
})
