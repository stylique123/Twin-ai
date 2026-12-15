// DISCONNECT TEST, ledger row 28: the writer timeout. Since 12 Dec (owner rules: only a real write is
// charged; never a short or no-AI script) a failed or late writing call is a clear stop: no plan-built
// or Plan B stand-in, the catch refunds and tells her the writer is unavailable. No model is called.
import { describe, it, expect } from 'vitest'
import { EDGE } from './edge'

describe('writer failure is a clear stop', () => {
  it('the writer catch throws instead of building a degraded blueprint', () => {
    expect(EDGE).toContain("event: 'writer_failed_stop'")
    expect(EDGE).toContain("throw new Error(`${WRITER_UNAVAILABLE}: ${late ? 'time_guard' : code}`)")
    expect(EDGE).not.toContain("event: 'writer_degraded'")
    expect(EDGE).not.toContain('degradedBlueprint(')
    expect(EDGE).not.toContain('const fwPlanLines = fwOn && fwPlan ? scriptFromPlan(fwPlan) : null')
  })
  it('the stop refunds and answers with the try-again sentence (503)', () => {
    expect(EDGE).toContain('const providerDown = failDetail.startsWith(WRITER_UNAVAILABLE) ||')
    expect(EDGE).toContain("\"Twin's script writer is unavailable right now. You weren't charged — please try again in a few minutes.\"")
    expect(EDGE).toContain("p_reason: 'blueprint_refund',")
  })
})
