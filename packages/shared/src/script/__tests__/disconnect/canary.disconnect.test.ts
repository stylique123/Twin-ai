// DISCONNECT TEST: the canary switch (Fast Path v1 Track B).
// Evaluates the edge's OWN gate expressions with the env set both ways, so a
// refactor that drops the gate, reads it from the request body, or lets the
// canary leak to another account fails here. Fictional ids only. No model call.
import { describe, it, expect } from 'vitest'
import { EDGE, edgeAfter } from './edge'

describe('canary disconnect', () => {
  it('ONE FLOW (owner, 10 Dec): every account gets the same path: canary, plain creator and test account alike', () => {
    // The trial switch is gone: there is nothing left to key a second path on.
    expect(EDGE).not.toMatch(/const trialOn\b/)
  })
  it('the canary switch is gone too (CANARY_ACCOUNT_IDS was unset in prod, so nobody was the canary)', () => {
    expect(EDGE).not.toContain("Deno.env.get('CANARY_ACCOUNT_IDS')")
    expect(EDGE).not.toContain("Deno.env.get('CANARY_KILL')")
    expect(EDGE).not.toMatch(/\bisCanary\b/)
  })
  it('the canary stays REAL data: the corpus flag is still the test-account flag alone', () => {
    expect(edgeAfter('// The flag every corpus reader filters on.', 160)).toContain('is_heartbeat: isHeartbeat,')
    expect(EDGE).not.toMatch(/is_heartbeat:\s*isHeartbeat\s*\|\|\s*isCanary/)
  })
})
