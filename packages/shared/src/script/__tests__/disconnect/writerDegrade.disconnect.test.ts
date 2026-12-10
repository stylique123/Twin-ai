// DISCONNECT TEST, ledger row 20: writer degrade at the deadline (#1290).
// Kill switches WRITER_DEADLINE=off and WRITER_DEGRADE=off. Fake clock; no model call.
import { describe, it, expect } from 'vitest'
import { deadlineTimeout, optionalPassAllowed } from '../../writerDeadline'
import { EDGE } from './edge'

const T0 = 1_000_000
/** The edge: the deadline starts at the request start and degrade is on whenever there is a deadline. */
function ladderFor(): { startedAt: number | undefined; degrade: boolean } {
  return { startedAt: T0, degrade: true }
}
/**
 * A slow request on a fake clock: attempt 0 hangs for its whole cap, the
 * fallback needs 52 s. Returns whether the writer returned, and whether an
 * optional pass may start afterwards.
 */
function runFor() {
  const { startedAt, degrade } = ladderFor()
  let now = T0 + 6_000
  const t0 = deadlineTimeout(0, 75_000, startedAt, now, { last: false, degrade })!
  now += t0 // hung: times out
  const t1 = deadlineTimeout(1, 55_000, startedAt, now, { last: true, degrade })
  const returned = t1 !== null && t1 >= 52_000
  if (returned) now += 52_000
  return { returned, optionalPass: optionalPassAllowed(T0, now, degrade), t1 }
}

describe('WRITER_DEADLINE / WRITER_DEGRADE: one path, on for every account', () => {
  it('the switches are gone', () => {
    expect(EDGE).not.toContain("Deno.env.get('WRITER_DEADLINE')")
    expect(EDGE).not.toContain("Deno.env.get('WRITER_DEGRADE')")
    expect(EDGE).toContain('writerDegradeOn = reqStartedAt != null')
  })
  it('the last attempt gets the reserve and the writer returns, optional passes skipped', () => {
    const on = runFor()
    expect(on.returned).toBe(true)
    expect(on.optionalPass).toBe(false)
  })
  it('the ladder always runs with async polish (hedged, not degraded) and optional passes ask optionalPassAllowed', () => {
    expect(EDGE).toContain('const deadlineFields = { startedAt: reqStartedAt, async: true, hedge: true, bestOfN: true, bestOfNCtx: {')
    expect(EDGE).toContain('const writerLadder: WriterLadder | undefined = deadlineFields')
    expect(EDGE).toContain('const ok = optionalPassAllowed(reqStartedAt, Date.now(), writerDegradeOn)')
    expect(EDGE).toContain("deadlineTimeout(i, a.timeoutMs, ladder?.startedAt, Date.now(), { last: i === attempts.length - 1, degrade: ladder?.degrade === true })")
  })
})
