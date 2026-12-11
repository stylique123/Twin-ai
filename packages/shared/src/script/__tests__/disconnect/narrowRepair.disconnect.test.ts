// DISCONNECT TEST, ledger row 13: narrow repair, first-person claim check, no bare-fact
// hooks, repeats by meaning (#1294). One path since 10 Dec: on for every account,
// no switch. The old hook engine is gone from the edge (it never ran on the final path). The worker half (the gate
// flags reaching runInventionGate) is worker/src/__tests__/narrow-repair-disconnect.test.ts.
// Fictional fixture only (a made-up bike-repair newsletter "Spoke Notes"). Fake judges.
import { describe, it, expect } from 'vitest'
import { dedupByStoryItem, type LedgerItem } from '../../inventionGate'
import { EDGE, evalEdge } from './edge'

const item = (o: Partial<LedgerItem> & Pick<LedgerItem, 'id' | 'origin' | 'text'>): LedgerItem => ({
  product_id: null, field: null, numbers: [], first_party: true, live: false, source_label: o.origin, ...o,
})
const SPOKE = 'p-spoke'
const STORY = 'My first commute ended with a snapped chain halfway up the bridge because I never oiled it.'
const ledger: LedgerItem[] = [
  item({ id: 'h1', origin: 'her_story', text: STORY }),
  item({ id: 'p1', origin: 'product_fact', product_id: SPOKE, field: 'description', text: 'Spoke Notes: One email every Friday with one repair walked through' }),
  item({ id: 'p2', origin: 'product_fact', product_id: SPOKE, field: 'price', text: 'Spoke Notes: Free' }),
]

/** The edge's `panel7GateExtras` arrow, evaluated with fake env (it is what the worker's gate reads). */
function gateExtras(env: Record<string, string>, trialOn = true): Record<string, unknown> {
  const start = EDGE.indexOf('const panel7GateExtras = ')
  const end = EDGE.indexOf('\n  })', start)
  const src = EDGE.slice(start + 'const panel7GateExtras = '.length, end + '\n  })'.length)
  return (evalEdge(src, { trialOn, panel7Budget: 0, relevantRefillCtx: () => null, refillArm: () => null, neverUseForGate: () => [] }, env) as () => Record<string, unknown>)()
}
describe('narrow repair / story de-dup gate flags', () => {
  it('the edge always asks the worker gate for narrow_repair and story_dedup; no switch removes them', () => {
    expect(gateExtras({})).toMatchObject({ narrow_repair: true, story_dedup: true })
    expect(gateExtras({ NARROW_REPAIR: 'false', STORY_DEDUP: 'false' })).toMatchObject({ narrow_repair: true, story_dedup: true })
  })
})

describe('repeats by meaning (STORY_DEDUP) on the edge', () => {
  const script = [
    { line: 'Halfway up the bridge my unoiled chain snapped on my first commute.' },
    { line: STORY },
    { line: 'So my chain snapped on the bridge, all because I never oiled it on that first commute.' },
    { line: 'Oil the chain every Sunday.' },
  ]
  const run = (env: Record<string, string>) => (gateExtras(env).story_dedup ? dedupByStoryItem(script, ledger).script : script).map((b) => b.line)
  it('the later paraphrase goes, the hook and the verbatim story stay (panel 9)', () => {
    expect(run({})).toEqual([script[0]!.line, STORY, 'Oil the chain every Sunday.'])
  })
  it('the edge always calls dedupByStoryItem', () => {
    expect(EDGE).not.toContain("Deno.env.get('STORY_DEDUP')")
    expect(EDGE).toContain('dedupByStoryItem(')
  })
})
