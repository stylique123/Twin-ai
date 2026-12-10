// Billing rule (owner, 2026-12-06): one charge per request, at delivery; nothing
// under the thin bar; asking is free. Offline: a ledger and a generations table
// in memory, driven in the same order as generate-blueprint, plus checks that
// the edge holds that order.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  requestFingerprint, isRegenerate, sameRequestPrior, overlapWinner, deliveryCharge, SAME_REQUEST_WINDOW_MS,
  REFUND_UNDER_BAR, REFUND_THIN_STOP, lookupFailure,
} from '../blueprintCharge'
import { finalScriptThin } from '../finalWriter'

const EDGE = readFileSync(new URL('../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url), 'utf8')
const COST = 10

type Outcome =
  | { kind: 'question' } // 409 at the question step
  | { kind: 'card_stop' } // 409 stop at the question step
  | { kind: 'thin_stop' } // nothing usable after the check
  | { kind: 'deliver'; script: string; via?: 'note' | 'time_guard' }
  | { kind: 'write_error' }
  | { kind: 'disclosure_missing' }

interface Row { id: string; key: string | null; request_fp: string; credits_spent: number; created_at: string; script: string }

/** The edge's order: key replay → same-request replay → (question step) → spend → outcome → refunds → insert. */
function world() {
  const ledger: Array<{ amount: number; reason: string }> = []
  const rows: Row[] = []
  let now = Date.parse('2026-12-06T10:00:00Z')
  let n = 0
  const balance = () => ledger.reduce((s, e) => s + e.amount, 0)
  const send = (req: { note: string; answers?: Record<string, string>; key?: string; angle?: string; target_seconds?: number; regenerate?: boolean }, outcome: Outcome, opts: { raceWith?: Row } = {}) => {
    const body: Record<string, unknown> = { reference_note: req.note, readiness_answers: req.answers, angle: req.angle, target_seconds: req.target_seconds, idempotency_key: req.key, regenerate: req.regenerate }
    const fp = requestFingerprint(body)
    if (req.key) { const p = rows.find((r) => r.key === req.key); if (p) return { status: 200, row: p, replay: 'key' } }
    const same = isRegenerate(body) ? null : sameRequestPrior(rows.slice().reverse(), fp, now)
    if (same) return { status: 200, row: same, replay: 'same_request' }
    if (outcome.kind === 'question' || outcome.kind === 'card_stop') return { status: 409 }
    ledger.push({ amount: -COST, reason: 'blueprint' })
    let refunded = false
    const refundOnce = (reason: string) => { if (refunded) return; refunded = true; ledger.push({ amount: COST, reason }) }
    if (outcome.kind === 'thin_stop') { refundOnce(REFUND_THIN_STOP); return { status: 409 } }
    if (outcome.kind === 'write_error') { refundOnce('blueprint_refund'); return { status: 500 } }
    if (outcome.kind === 'disclosure_missing') { refundOnce('disclosure_missing'); return { status: 422 } }
    const thin = finalScriptThin(outcome.script.split('\n').map((line) => ({ line })))
    const dc = deliveryCharge({ thin })
    if (dc.refund) refundOnce(dc.refund)
    if (opts.raceWith) { refundOnce('blueprint_refund_duplicate'); return { status: 200, row: opts.raceWith, replay: 'race' } }
    const row: Row = { id: `g${++n}`, key: req.key ?? null, request_fp: fp, credits_spent: refunded ? 0 : COST, created_at: new Date(now).toISOString(), script: outcome.script }
    rows.push(row)
    return { status: 200, row }
  }
  return { ledger, rows, balance, send, tick: (ms: number) => { now += ms } }
}

const LONG = [
  'I started baking sourdough when the bakery near me closed down for good.',
  'The first loaf came out flat and sour, and I almost gave up on it that week.',
  'Then I fed the starter twice a day and kept it warm beside the oven.',
  'Now every Sunday I bake four loaves and give two of them to my neighbours.',
].join('\n')
const SHORT_NOTE = 'I bake sourdough every Sunday.\nMy neighbours get two loaves.'

describe('the thin bar', () => {
  it('the fixtures sit where the tests need them', () => {
    expect(finalScriptThin(LONG.split('\n').map((line) => ({ line }))).thin).toBe(false)
    expect(finalScriptThin(SHORT_NOTE.split('\n').map((line) => ({ line }))).thin).toBe(true)
  })
  it('deliveryCharge keeps above the bar and refunds under it through the quality reason', () => {
    expect(deliveryCharge({ thin: { thin: false, words: 60 } })).toEqual({ keep: true, refund: null, why: 'delivered' })
    expect(deliveryCharge({ thin: { thin: true, words: 12 } })).toEqual({ keep: false, refund: 'blueprint_refund_quality', why: 'under_thin_bar' })
    expect(REFUND_UNDER_BAR).toBe('blueprint_refund_quality')
  })
})

describe('one row per outcome', () => {
  const cases: Array<[string, Outcome, number, string[]]> = [
    ['a question (409 ask) is free', { kind: 'question' }, 0, []],
    ['a card stop is free', { kind: 'card_stop' }, 0, []],
    ['a thin stop after the check is refunded through facts_only_thin', { kind: 'thin_stop' }, 0, ['blueprint', 'facts_only_thin']],
    ['a short script with a note under the bar is refunded', { kind: 'deliver', script: SHORT_NOTE, via: 'note' }, 0, ['blueprint', 'blueprint_refund_quality']],
    ['a short script with a note above the bar is charged', { kind: 'deliver', script: LONG, via: 'note' }, -10, ['blueprint']],
    ['a time-guard fallback under the bar is refunded', { kind: 'deliver', script: SHORT_NOTE, via: 'time_guard' }, 0, ['blueprint', 'blueprint_refund_quality']],
    ['a time-guard fallback above the bar is charged', { kind: 'deliver', script: LONG, via: 'time_guard' }, -10, ['blueprint']],
    ['a full script is charged once', { kind: 'deliver', script: LONG }, -10, ['blueprint']],
    ['a write error is refunded', { kind: 'write_error' }, 0, ['blueprint', 'blueprint_refund']],
    ['a missing disclosure is refunded', { kind: 'disclosure_missing' }, 0, ['blueprint', 'disclosure_missing']],
  ]
  for (const [name, outcome, net, reasons] of cases) {
    it(name, () => {
      const w = world()
      w.send({ note: 'my sourdough story' }, outcome)
      expect(w.balance()).toBe(net)
      expect(w.ledger.map((e) => e.reason)).toEqual(reasons)
      for (const r of w.rows) expect(r.credits_spent).toBe(net === 0 ? 0 : COST)
    })
  }
})

describe('one request is charged at most once', () => {
  it('double submit (a new client key each click) returns the delivered script and charges nothing more', () => {
    const w = world()
    const a = w.send({ note: 'my sourdough story', key: 'k1' }, { kind: 'deliver', script: LONG })
    w.tick(5_000)
    const b = w.send({ note: '  My sourdough   STORY ', key: 'k2' }, { kind: 'deliver', script: LONG })
    expect(b.replay).toBe('same_request')
    expect(b.row?.id).toBe(a.row?.id)
    expect(w.balance()).toBe(-10)
    expect(w.rows).toHaveLength(1)
  })
  it('double-click race on the same key: the loser is refunded as a duplicate, one charge stands', () => {
    const w = world()
    const first = w.send({ note: 'race', key: 'k' }, { kind: 'deliver', script: LONG })
    // The second request passed both lookups before the first inserted.
    const w2 = world()
    w2.ledger.push(...w.ledger)
    const loser = w2.send({ note: 'race-b', key: 'k-other' }, { kind: 'deliver', script: LONG }, { raceWith: first.row as Row })
    expect(loser.replay).toBe('race')
    expect(w2.balance()).toBe(-10)
    expect(w2.ledger.map((e) => e.reason)).toEqual(['blueprint', 'blueprint', 'blueprint_refund_duplicate'])
  })
  it('a retry after an error is a fresh charge and works, even with the old key', () => {
    const w = world()
    expect(w.send({ note: 'retry me', key: 'k1' }, { kind: 'write_error' }).status).toBe(500)
    const r = w.send({ note: 'retry me', key: 'k1' }, { kind: 'deliver', script: LONG })
    expect(r.status).toBe(200)
    expect(r.replay).toBeUndefined()
    expect(w.balance()).toBe(-10)
  })
  it('a retry after a refunded thin stop is a fresh charge and works', () => {
    const w = world()
    w.send({ note: 'thin', key: 'k1' }, { kind: 'thin_stop' })
    const r = w.send({ note: 'thin', key: 'k2' }, { kind: 'deliver', script: LONG })
    expect(r.replay).toBeUndefined()
    expect(w.balance()).toBe(-10)
  })
  it('a retry after an under-bar (refunded) script is not blocked by it', () => {
    const w = world()
    w.send({ note: 'short', key: 'k1' }, { kind: 'deliver', script: SHORT_NOTE })
    const r = w.send({ note: 'short', key: 'k2' }, { kind: 'deliver', script: LONG })
    expect(r.replay).toBeUndefined()
    expect(w.balance()).toBe(-10)
  })
  it('an answer round is a different request: free while it asks, charged once when it writes', () => {
    const w = world()
    w.send({ note: 'answer rounds' }, { kind: 'question' })
    w.send({ note: 'answer rounds', answers: { 'mn:fo:imp:x:result': 'sold 40 jars' } }, { kind: 'question' })
    w.send({ note: 'answer rounds', answers: { 'mn:fo:imp:x:result': 'sold 40 jars', 'mn:fo:imp:x:detail': 'at the fair' } }, { kind: 'deliver', script: LONG })
    expect(w.balance()).toBe(-10)
  })
  it('a different request (other answers or angle) is charged on its own', () => {
    const w = world()
    w.send({ note: 'n', answers: { a: '1' } }, { kind: 'deliver', script: LONG })
    w.send({ note: 'n', answers: { a: '2' } }, { kind: 'deliver', script: LONG })
    w.send({ note: 'n', answers: { a: '1' }, angle: 'myth' }, { kind: 'deliver', script: LONG })
    expect(w.balance()).toBe(-30)
  })
  it('after the window the same request is a new request', () => {
    const w = world()
    w.send({ note: 'later' }, { kind: 'deliver', script: LONG })
    w.tick(SAME_REQUEST_WINDOW_MS + 1)
    expect(w.send({ note: 'later' }, { kind: 'deliver', script: LONG }).replay).toBeUndefined()
    expect(w.balance()).toBe(-20)
  })
})

describe('regenerate ("Make a new version")', () => {
  it('within the window: a new script and a new charge, never the old script back', () => {
    const w = world()
    const a = w.send({ note: 'same link', key: 'k1' }, { kind: 'deliver', script: LONG })
    w.tick(60_000)
    const b = w.send({ note: 'same link', key: 'k2', regenerate: true }, { kind: 'deliver', script: LONG })
    expect(b.replay).toBeUndefined()
    expect(b.row?.id).not.toBe(a.row?.id)
    expect(w.rows).toHaveLength(2)
    expect(w.balance()).toBe(-20)
  })
  it('the same request without regenerate is replayed and not charged', () => {
    const w = world()
    w.send({ note: 'same link', key: 'k1' }, { kind: 'deliver', script: LONG })
    w.tick(60_000)
    expect(w.send({ note: 'same link', key: 'k2' }, { kind: 'deliver', script: LONG }).replay).toBe('same_request')
    expect(w.balance()).toBe(-10)
  })
  it('regenerate after a refunded first script: a new script, charged once in all', () => {
    const w = world()
    w.send({ note: 'same link', key: 'k1' }, { kind: 'deliver', script: SHORT_NOTE })
    expect(w.balance()).toBe(0)
    const b = w.send({ note: 'same link', key: 'k2', regenerate: true }, { kind: 'deliver', script: LONG })
    expect(b.replay).toBeUndefined()
    expect(w.balance()).toBe(-10)
  })
  it('after a regenerate, a plain repeat replays the NEWEST script', () => {
    const w = world()
    w.send({ note: 'same link', key: 'k1' }, { kind: 'deliver', script: LONG })
    const b = w.send({ note: 'same link', key: 'k2', regenerate: true }, { kind: 'deliver', script: LONG })
    const c = w.send({ note: 'same link', key: 'k3' }, { kind: 'deliver', script: LONG })
    expect(c.row?.id).toBe(b.row?.id)
    expect(w.balance()).toBe(-20)
  })
  it('isRegenerate is true only for regenerate: true', () => {
    expect(isRegenerate({ regenerate: true })).toBe(true)
    for (const v of [false, 'true', 1, undefined, null]) expect(isRegenerate({ regenerate: v })).toBe(false)
    expect(isRegenerate(null)).toBe(false)
  })
})

describe('requestFingerprint', () => {
  it('ignores case, spacing, key order, empty fields, the per-click key and the regenerate flag', () => {
    const base = { reference_note: 'A b', readiness_answers: { x: '1', y: '2' }, angle: { kind: 'myth', gist: 'g' }, goal: 'sell' }
    const fp = requestFingerprint(base)
    expect(requestFingerprint({ goal: 'SELL', readiness_answers: { y: '2', x: '1' }, angle: { gist: 'g', kind: 'myth' }, reference_note: ' a  B ', door: '', idempotency_key: 'k9', regenerate: true })).toBe(fp)
    expect(fp).toMatch(/^rq3:[0-9a-f]{16}$/)
  })
  it('every other field makes a different request (length, knowledge picks, door, link, answers, skip, product …)', () => {
    const base: Record<string, unknown> = { reference_note: 'n', readiness_answers: { x: '1' } }
    const fp = requestFingerprint(base)
    const changes: Array<Record<string, unknown>> = [
      { reference_note: 'm' }, { readiness_answers: { x: '2' } }, { target_seconds: 60 }, { exclude_knowledge_ids: ['a'] },
      { use_knowledge_ids: ['b'] }, { door: 'idea' }, { reference_url: 'https://x' }, { skip_questions: true },
      { selected_product_id: 'p' }, { mn_answers: { q: 'a' } }, { angle: { kind: 'myth' } }, { tone: 'bold' }, { fidelity: 'loose' },
    ]
    for (const c of changes) expect(requestFingerprint({ ...base, ...c }), JSON.stringify(c)).not.toBe(fp)
  })
  it('a longer length within the window is a new request, not the old script', () => {
    const w = world()
    w.send({ note: 'n', target_seconds: 30 }, { kind: 'deliver', script: LONG })
    expect(w.send({ note: 'n', target_seconds: 60 }, { kind: 'deliver', script: LONG }).replay).toBeUndefined()
    expect(w.balance()).toBe(-20)
  })
  it('sameRequestPrior wants a charged row, the same key, inside the window', () => {
    const now = Date.parse('2026-12-06T10:00:00Z')
    const at = (ms: number) => new Date(now - ms).toISOString()
    expect(sameRequestPrior([{ request_fp: 'f', credits_spent: 10, created_at: at(1000) }], 'f', now)).not.toBeNull()
    expect(sameRequestPrior([{ request_fp: 'f', credits_spent: 0, created_at: at(1000) }], 'f', now)).toBeNull()
    expect(sameRequestPrior([{ request_fp: 'g', credits_spent: 10, created_at: at(1000) }], 'f', now)).toBeNull()
    expect(sameRequestPrior([{ request_fp: 'f', credits_spent: 10, created_at: at(SAME_REQUEST_WINDOW_MS + 1) }], 'f', now)).toBeNull()
  })
})

describe('the edge follows the same order', () => {
  const at = (s: string) => { const i = EDGE.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i }
  it('key replay, then same-request replay, then the spend', () => {
    const key = at(".eq('idempotency_key', idempotency_key)\n      .maybeSingle()\n    // v1: the same generation, marked as a replay, and nothing charged this time.\n    if (prior) return json({ ...prior, flow_step: 'write', replayed: true, charged: 0 })")
    const same = at("event: 'same_request_replay'")
    const spend = at("p_reason: 'blueprint',")
    expect(key).toBeLessThan(same)
    expect(same).toBeLessThan(spend)
  })
  it('the same-request check is final-writer only, skips panel and shadow runs, and wants a charged row', () => {
    expect(EDGE).toContain('const requestFp = finalNow() ? requestFingerprint(body as Record<string, unknown>) : null')
    expect(EDGE).toContain('if (requestFp && !regenerateAsked && !isPanel) {')
    // Scoped to the creator: another creator's script can never come back.
    const q = EDGE.slice(at("const { data: recent, error: lookupErr } = await admin"), at("event: 'same_request_replay'"))
    expect(q).toContain(".eq('user_id', user.id)")
    expect(EDGE).toContain(".gt('credits_spent', 0)")
    expect(EDGE).toContain("...(requestFp ? { request_fp: requestFp } : {}),")
  })
  it('a delivered short script under the bar refunds through the quality reason, and the row says 0', () => {
    const short = at("event: 'final_under_bar_refund', words: thin.words")
    expect(EDGE.slice(short - 400, short)).toContain("if (deliveryCharge({ thin }).refund) {\n            await refundOnce('blueprint_refund_quality')")
    expect(EDGE).toContain('credits_spent: unbillable || fwUnderBarRefunded ? 0 : BLUEPRINT_COST,')
    expect(EDGE).toContain("event: 'final_under_bar_refund', words: rThin.words, rescued: true")
  })
  it('the web page sends regenerate only from "Make a new version", and the build screen forwards it', () => {
    const CREATE = readFileSync(new URL('../../../../../apps/web/src/pages/v2/V2Create.tsx', import.meta.url), 'utf8')
    const BUILD = readFileSync(new URL('../../../../../apps/web/src/pages/v2/V2Building.tsx', import.meta.url), 'utf8')
    expect(CREATE).toContain('>Make a new version</button>')
    expect(CREATE).toContain('{ setDup(null); proceed({ regenerate: true }) }')
    expect(CREATE.match(/proceed\(\{ regenerate: true \}\)/g)).toHaveLength(1)
    expect(BUILD).toContain('...(state.regenerate ? { regenerate: true } : {}),')
  })
  it('the existing refunds stay', () => {
    for (const r of ["refundOnce('facts_only_thin')", "p_reason: 'blueprint_refund_duplicate'", "refundOnce('disclosure_missing')", "p_reason: 'blueprint_refund',"]) expect(EDGE, r).toContain(r)
  })
})

// Two requests that overlap in time: both pass the replay lookups (nothing is
// saved yet) and both spend. The overlap check runs just before each saves.
function overlapWorld() {
  const ledger: Array<{ amount: number; reason: string; who: string }> = []
  const rows: Array<{ id: string; key: string; request_fp: string; credits_spent: number; created_at: string }> = []
  const keys = new Set<string>()
  const start = (who: string, body: Record<string, unknown>, at: number) => {
    const fp = requestFingerprint(body)
    let refunded = false
    ledger.push({ amount: -COST, reason: 'blueprint', who })
    const refundOnce = (reason: string) => { if (refunded) return; refunded = true; ledger.push({ amount: COST, reason, who }) }
    return {
      save: (now: number) => {
        const won = isRegenerate(body) ? null : overlapWinner(rows, fp, at)
        if (won) { refundOnce('blueprint_refund_duplicate'); return { who, returned: won.id } }
        const key = String(body.idempotency_key)
        if (keys.has(key)) { refundOnce('blueprint_refund_duplicate'); return { who, returned: rows.find((r) => r.key === key)!.id } } // unique index (23505)
        keys.add(key)
        const id = `${who}-row`
        rows.push({ id, key, request_fp: fp, credits_spent: COST, created_at: new Date(now).toISOString() })
        return { who, returned: id }
      },
    }
  }
  return { ledger, rows, start, net: () => ledger.reduce((s, e) => s + e.amount, 0) }
}

describe('overlapping requests (a second submit while the first is still writing)', () => {
  const T = Date.parse('2026-12-06T12:00:00Z')
  const body = (key: string, extra: Record<string, unknown> = {}) => ({ reference_note: 'overlap', idempotency_key: key, ...extra })
  it('two overlapping requests with different keys: one charge, both get the same script', () => {
    const w = overlapWorld()
    const a = w.start('A', body('k1'), T)
    const b = w.start('B', body('k2'), T + 2_000)
    const ra = a.save(T + 40_000)
    const rb = b.save(T + 42_000)
    expect(rb.returned).toBe(ra.returned)
    expect(w.rows).toHaveLength(1)
    expect(w.net()).toBe(-10)
    expect(w.ledger.filter((e) => e.reason === 'blueprint_refund_duplicate').map((e) => e.who)).toEqual(['B'])
  })
  it('the request that finishes first is never the one refunded, even if it started second', () => {
    const w = overlapWorld()
    const a = w.start('A', body('k1'), T)
    const b = w.start('B', body('k2'), T + 2_000)
    const rb = b.save(T + 30_000) // B finishes first
    const ra = a.save(T + 45_000)
    expect(ra.returned).toBe(rb.returned)
    expect(w.ledger.filter((e) => e.reason === 'blueprint_refund_duplicate').map((e) => e.who)).toEqual(['A'])
    expect(w.net()).toBe(-10)
  })
  it('overlapping with the same key stays as today (the unique index decides; the loser is refunded)', () => {
    const w = overlapWorld()
    const a = w.start('A', body('same'), T)
    const b = w.start('B', body('same'), T + 1_000)
    a.save(T + 40_000)
    expect(b.save(T + 41_000).returned).toBe('A-row')
    expect(w.net()).toBe(-10)
  })
  it('a row saved BEFORE this request started is not an overlap (that is the replay\'s job)', () => {
    expect(overlapWinner([{ request_fp: 'f', credits_spent: 10, created_at: new Date(T - 1).toISOString() }], 'f', T)).toBeNull()
    expect(overlapWinner([{ request_fp: 'f', credits_spent: 0, created_at: new Date(T + 1).toISOString() }], 'f', T)).toBeNull()
    expect(overlapWinner([{ request_fp: 'g', credits_spent: 10, created_at: new Date(T + 1).toISOString() }], 'f', T)).toBeNull()
  })
  it('the earliest of several later rows wins', () => {
    const rows = [
      { id: 'late', request_fp: 'f', credits_spent: 10, created_at: new Date(T + 9_000).toISOString() },
      { id: 'early', request_fp: 'f', credits_spent: 10, created_at: new Date(T + 3_000).toISOString() },
    ]
    expect(overlapWinner(rows, 'f', T)?.id).toBe('early')
  })
  it('a regenerate that overlaps is still its own script and charge', () => {
    const w = overlapWorld()
    const a = w.start('A', body('k1'), T)
    const b = w.start('B', body('k2', { regenerate: true }), T + 1_000)
    a.save(T + 40_000)
    expect(b.save(T + 41_000).returned).toBe('B-row')
    expect(w.net()).toBe(-20)
  })
  it('the edge checks just before both saves, refunds through the latch, and does not save', () => {
    const main = EDGE.indexOf('    const { data: gen, error: insErr } = await admin')
    const rescue = EDGE.indexOf('        const { data: saved, error: rescueInsErr } = await admin')
    for (const at of [main, rescue]) {
      const before = EDGE.slice(at - 420, at)
      expect(before).toContain('const won = await overlapRow()')
      expect(before).toContain("await refundOnce('blueprint_refund_duplicate')")
      expect(before).toContain('return json(won)')
    }
    expect(EDGE).toContain("if (!requestFp || regenerateAsked || isPanel) return null")
    expect(EDGE).toContain(".gte('created_at', new Date(reqStartedAt).toISOString())")
    const q = EDGE.slice(EDGE.indexOf('const overlapRow = async'), EDGE.indexOf('const won = overlapWinner('))
    expect(q).toContain(".eq('user_id', user.id)")
  })
})

// A body as the build screen sends it (V2Building generateBlueprint call), the
// second time with everything that differs between two clicks of the SAME request.
describe('a realistic captured body', () => {
  const first = {
    mentioned_product_id: undefined,
    reference_url: 'https://www.tiktok.com/@maker/video/7400000000000000000',
    reference_note: 'Why I switched to sourdough\nWhat happened: I sold 40 jars at the fair',
    fidelity: 'balanced', tone: 'balanced', target_seconds: 45,
    goal: 'sell', focus: 'product', outcome: 'buy', reference_use: 'structure', door: 'link',
    angle: { kind: 'result', gist: 'sold out at the fair', offered: ['result', 'myth', 'how_to'] },
    readiness_answers: { story: 'I sold 40 jars at the fair', 'mn:fo:imp:jar:result': 'sold out by noon' },
    mn_answers: { 'mn:fo:imp:jar:detail': 'rye and honey' },
    idempotency_key: '7f0b6c1e-0000-4000-8000-000000000001',
    use_knowledge_ids: ['k3', 'k1', 'k2'],
    excluded_by_her_ids: ['k9'],
    transcript_id: 'aaaaaaaa-0000-4000-8000-000000000001',
    selected_product_id: 'p1',
  }
  it('every field the page sends that changes per click (key, transcript copy, angles offered, id order) is not in the key', () => {
    const second = {
      ...first,
      idempotency_key: '7f0b6c1e-0000-4000-8000-000000000002', // minted per click (V2Create)
      transcript_id: 'aaaaaaaa-0000-4000-8000-000000000002', // ingest clones the cached transcript per build
      angle: { kind: 'result', gist: 'sold out at the fair', offered: ['myth', 'result'] }, // rebuilt per visit
      use_knowledge_ids: ['k1', 'k2', 'k3'], // gathered in another order
    }
    expect(requestFingerprint(second)).toBe(requestFingerprint(first))
  })
  it('a real change in that body is a new request', () => {
    const fp = requestFingerprint(first)
    expect(requestFingerprint({ ...first, target_seconds: 60 })).not.toBe(fp)
    expect(requestFingerprint({ ...first, use_knowledge_ids: ['k1', 'k2'] })).not.toBe(fp)
    expect(requestFingerprint({ ...first, angle: { kind: 'myth', gist: 'sold out at the fair' } })).not.toBe(fp)
    expect(requestFingerprint({ ...first, reference_url: 'https://www.tiktok.com/@maker/video/7400000000000000001' })).not.toBe(fp)
  })
  it('the page sends no timestamp, counter or other per-click field besides those', () => {
    const BUILD = readFileSync(new URL('../../../../../apps/web/src/pages/v2/V2Building.tsx', import.meta.url), 'utf8')
    const from = BUILD.indexOf('const gen = await generateBlueprint({')
    const call = BUILD.slice(from, BUILD.indexOf('\n        })\n', from)).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')
    expect(call).toContain('idempotency_key: key,')
    const sent = [...call.matchAll(/(?:^|[\s{(,])([a-z_]+):/gm)].map((m) => m[1])
    const known = ['mentioned_product_id', 'reference_url', 'reference_note', 'fidelity', 'tone', 'target_seconds', 'goal', 'focus', 'outcome', 'reference_use', 'door', 'angle', 'kind', 'gist', 'offered', 'readiness_answers', 'skip_questions', 'mn_answers', 'idempotency_key', 'regenerate', 'exclude_knowledge_ids', 'use_knowledge_ids', 'excluded_by_her_ids', 'on_by_her_ids', 'transcript_id', 'selected_product_id',
      // Create flow v5: fixed per build by the server's switch, not per click.
      'angle_after_answers',
      // Arguments to angleRequestFields (apps/web/src/lib/createFlow.ts), which
      // emits only `angle` or `angle_after_answers`; none of them is per click.
      'angles', 'picked', 'declined']
    for (const f of new Set(sent)) expect(known, `new field "${f}": check whether it changes per click`).toContain(f)
    expect(call).not.toMatch(/Date\.now|new Date|randomUUID|Math\.random|performance\.now/)
  })
})

describe('a same-request lookup that errors is logged, not silent (behaviour unchanged)', () => {
  it('builds the log line and the ops_events warn row, and the edge writes both for either lookup', () => {
    const f = lookupFailure('overlap', { message: 'statement timeout' }, 'user-1')
    expect(f.log).toEqual({ event: 'same_request_lookup_failed', lookup: 'overlap', error: 'statement timeout' })
    expect(f.ops).toMatchObject({ kind: 'same_request_lookup_failed', severity: 'warn', user_id: 'user-1',
      detail: { fn: 'generate-blueprint', lookup: 'overlap', error: 'statement timeout' } })
    expect(lookupFailure('replay', null, 'u').log.error).toBe('unknown')
    // Both lookups: a returned error is thrown into the catch, which logs and goes on.
    expect(EDGE.match(/if \(lookupErr\) throw lookupErr/g)?.length).toBe(2)
    expect(EDGE).toMatch(/lookupFailure\('replay', e, user\.id\)[\s\S]{0,200}ops_events'\)\.insert\(f\.ops\)/)
    expect(EDGE).toMatch(/lookupFailure\('overlap', e, user\.id\)[\s\S]{0,200}ops_events'\)\.insert\(f\.ops\)[\s\S]{0,80}return null/)
  })
})
