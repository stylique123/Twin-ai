// QE v2 backend shape test: the final path's responses match scripts/ops/fixtures/qe-response-shapes.json
// (contract docs/notes/qe-v2-contract.md). Any change to a field name or shape is made in the contract first.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { finalStopBody, finalNextSteps } from '../finalWriter'
import { thinStopBody } from '../factsOnly'
import { gapOf } from './finalSim'
import { itemsFor } from './finalCheckCompare2.test'

const read = (p: string) => readFileSync(new URL(`../../../../../${p}`, import.meta.url), 'utf8')
const SHAPES = JSON.parse(read('scripts/ops/fixtures/qe-response-shapes.json')) as Record<string, { status?: number; body?: Record<string, unknown> }>
const EDGE = read('supabase/functions/generate-blueprint/index.ts')
const WORKER = read('worker/src/jobs/inventionRecheck.ts')
const panel = JSON.parse(read('scripts/ops/fixtures/fictional-panel.json')) as { creators: Array<{ key: string }>; requests: Array<{ creator: string; note: string; goal?: string; product?: string | null }> }

const kind = (v: unknown) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)
/** Every field of the example is present with the same type; arrays of objects carry the example's fields too. */
function sameShape(got: Record<string, unknown>, want: Record<string, unknown>, where: string) {
  for (const [k, v] of Object.entries(want)) {
    expect(kind(got[k]), `${where}.${k}`).toBe(kind(v))
    if (Array.isArray(v) && v.length && kind(v[0]) === 'object') {
      const keys = new Set((v as Array<Record<string, unknown>>).flatMap((x) => Object.keys(x)).filter((x) => x !== 'quick' && x !== 'field'))
      for (const item of got[k] as Array<Record<string, unknown>>) for (const kk of keys) expect(item, `${where}.${k}[].${kk}`).toHaveProperty(kk)
    }
  }
}

describe('QE v2 contract: the backend matches qe-response-shapes.json', () => {
  const stop = () => {
    const req = { note: 'what I thought weaving would be like', goal: 'personal_brand', product: null }
    // Nothing on file for this request (the card stop): no line of hers, so nothing is written.
    const items = itemsFor(panel.creators.find((c) => c.key === 'quiet-loom') as never, null, req.note).filter((it) => it.id === 'note')
    const g = gapOf(req, items, { askedHere: 3 })
    expect(g.plan.action).toBe('stop')
    return { req, items, g }
  }

  it('card stop: retry_asks with real mn:fo: question keys first in next_steps, final_writer, and the example shape', () => {
    const { req, items, g } = stop()
    const p = g.plan as { action: 'stop'; reason?: string; missing?: string[]; retry?: Array<{ key: string; question: string }> }
    expect(p.retry?.length).toBeGreaterThan(0)
    expect(p.retry!.length).toBeLessThanOrEqual(3)
    const body = finalStopBody(finalNextSteps(req, null, items, 0), { reason: p.reason ?? 'no_material', missing: p.missing?.length ? p.missing : ['x'], retry: p.retry as never })
    sameShape(body, SHAPES.card_stop!.body!, 'card_stop')
    expect(body.final_writer).toBe(true)
    expect(body.retry_asks).toBe(true)
    const steps = body.next_steps as Array<{ kind: string; field?: string; suggestion: string; where: { path: string; label: string } }>
    const qs = steps.filter((s) => s.kind === 'question')
    expect(qs.length).toBe(p.retry!.length)
    expect(steps.slice(0, qs.length)).toEqual(qs)
    for (const s of qs) {
      expect(s.field).toMatch(/^mn:fo:/)
      expect(s.suggestion.trim().length).toBeGreaterThan(10)
      expect(s.where).toEqual({ path: '/v2', label: 'Answer and try again' })
    }
    // Her answer goes back under its key: the server reads mn:fo: keys from readiness_answers and saves them as source 'asked'.
    expect(EDGE).toContain("Object.entries((body.readiness_answers ?? {}) as Record<string, unknown>).filter(([k]) => /^mn:fo:/.test(k))")
    expect(EDGE).toContain("kind: slot.type === 'moment' ? 'experience' : 'claim', source: 'asked'")
    expect((body.remedies as string[]).length).toBe(steps.length)
  })

  it('message only: a stop with no question left is the plain stop with final_writer, and no retry_asks', () => {
    const { req, items } = stop()
    const body = finalStopBody(finalNextSteps(req, null, items, 0), { reason: 'no_material', missing: ['x'] })
    sameShape(body, SHAPES.message_only!.body!, 'message_only')
    expect(body.final_writer).toBe(true)
    expect(body).not.toHaveProperty('retry_asks')
    expect((body.next_steps as Array<{ kind: string }>).some((s) => s.kind === 'question')).toBe(false)
  })

  it('the old path is unchanged: its stop has no final_writer, retry_asks or stop_reason', () => {
    const body = thinStopBody([], false)
    for (const k of ['final_writer', 'retry_asks', 'stop_reason']) expect(body).not.toHaveProperty(k)
    expect(EDGE).toContain('return json(stopLog ? withV1Stop(finalStopBody(steps, { reason: stopLog.reason, missing: stopMissing, retry: retryQs }), false) : thinStopBody(steps, false), 409)')
    expect(EDGE).toContain(': finalNow() ? withV1Stop(finalStopBody(fwThinSteps, { thin: true, reason: fwThinReason }), true) : thinStopBody(thinNextSteps(foReqT), true), 409)')
  })

  it('every final-path 409 carries final_writer: true (question round, thin question, message-only stop, card stop)', () => {
    expect(EDGE).toContain('asked_so_far: fwAskedHere + d.questions.length, max_questions: 3, final_writer: true')
    expect(EDGE).toContain('asked_so_far: fwAskedHere + 1, max_questions: 3, final_writer: true')
    for (const name of ['question_round', 'message_only', 'card_stop']) expect(SHAPES[name]!.body!.final_writer, name).toBe(true)
  })

  it('question round: the server sends every field of the example', () => {
    const want = SHAPES.question_round!.body!
    const at = EDGE.indexOf("return json({ code: 'NEEDS_STORY', check_status: 'needs_answers', facts_only: true, ask_first: true, tier: d.tier")
    expect(at).toBeGreaterThan(0)
    const line = EDGE.slice(at, EDGE.indexOf('\n', at))
    for (const k of Object.keys(want)) expect(line, k).toContain(k === 'questions' ? 'questions: d.questions.map((q) => ({ field: q.key, key: q.key, ingredient: ingredientOf({ key: q.key, kind: q.kind }), can_skip: true, kind: q.kind, question: q.question' : `${k}:`)
    expect(EDGE).toContain('Number((body as { fo_asked?: unknown }).fo_asked)')
  })

  it('script with a note: blueprint.final_note is the object; the worker payload carries request_note', () => {
    const want = (SHAPES.script_with_note!.body!.blueprint as Record<string, unknown>).final_note as Record<string, unknown>
    expect(EDGE).toContain('bpo.final_note = { short: true, under_bar: thin.thin, missing: fwMissing,')
    for (const k of Object.keys(want)) expect(EDGE).toContain(`${k}:`)
    expect(EDGE).toContain("request_note: String(reference_note ?? '')")
    expect(EDGE).not.toContain("final_note: String(reference_note ?? '')")
    expect(WORKER).toContain('extra.request_note')
  })

  it('update request with nothing new said: the stop asks "what changed?" under this request\'s own key, in the update_stop shape', () => {
    const req = { note: 'the latest Starter Lessons update', goal: 'educate', product: null }
    const c = panel.creators[0]!
    const items = itemsFor(c as never, null, req.note).filter((it) => it.id === 'note')
    const p = gapOf(req, items, { askedHere: 3 }).plan as { action: string; reason?: string; missing?: string[]; retry?: Array<{ key: string; question: string }> }
    expect(p.action).toBe('stop')
    expect(p.reason).toBe('no_material')
    expect(p.retry?.map((q) => q.key)).toEqual([expect.stringMatching(/^mn:fo:request:[^:]+:what_changed$/)])
    const body = finalStopBody([{ kind: 'video', suggestion: 'Make a video where you tell it, then try again.', where: { path: '/v2', label: 'Create' } }], { reason: p.reason!, missing: p.missing, retry: p.retry as never })
    sameShape(body, SHAPES.update_stop!.body!, 'update_stop')
    expect(body.retry_asks).toBe(true)
    expect(body.final_writer).toBe(true)
    // stop_reason stays "no_material" (owner, 2026-12-05); the contract is being updated to match.
    expect(body.stop_reason).toBe('no_material')
  })
  it('across every fixture request: a final-path stop with questions sends at most 3 real mn:fo: keys, never one twice', () => {
    let stops = 0
    for (const r of panel.requests) {
      const c = panel.creators.find((x) => x.key === r.creator)
      if (!c) continue
      const req = { note: r.note, goal: r.goal ?? 'educate', product: null }
      const all = itemsFor(c as never, null, r.note)
      for (const [items, o] of [[all, { skip: true }], [all.filter((it) => it.id === 'note'), { askedHere: 3 }], [all.filter((it) => it.id === 'note'), { skip: true }]] as const) {
        const p = gapOf(req, items, o).plan
        if (p.action !== 'stop') continue
        stops++
        const keys = (p.retry ?? []).map((q) => q.key)
        expect(keys.length, r.note).toBeLessThanOrEqual(3)
        expect(new Set(keys).size, r.note).toBe(keys.length)
        for (const k of keys) expect(k, r.note).toMatch(/^mn:fo:/)
      }
    }
    expect(stops).toBeGreaterThan(0)
  })
})
