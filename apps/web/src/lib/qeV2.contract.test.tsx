// @vitest-environment jsdom
//
// QE v2 contract (docs/notes/qe-v2-contract.md): the app renders every example
// in scripts/ops/fixtures/qe-response-shapes.json. The backend tests its own
// responses against the same file. Fictional fixtures only.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import {
  readNeedsStory, readFinalNote, readFinalWriter, echoFields, progressAt,
  rememberFinalWriter, finalWriterKnown, rememberAskedSoFar, recallAskedSoFar,
  QE_MAX_QUESTIONS, QE_DELIVER_BY_MS,
} from './qeV2'
import { FinalNoteCard } from '../components/FinalNoteCard'

const F = JSON.parse(readFileSync(resolve(__dirname, '../../../../scripts/ops/fixtures/qe-response-shapes.json'), 'utf8'))

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } } }

afterEach(cleanup)

describe('question round', () => {
  const body = F.question_round.body
  it('reads 1-3 questions, quick answers, the skip label and the count', () => {
    const n = readNeedsStory(body)
    expect(n.view).toBe('questions')
    if (n.view !== 'questions') return
    expect(n.questions.length).toBeGreaterThanOrEqual(1)
    expect(n.questions.length).toBeLessThanOrEqual(QE_MAX_QUESTIONS)
    expect(n.canSkip).toBe(true)
    expect(n.skipLabel).toBe(body.skip_label)
    expect(n.askedSoFar).toBe(body.asked_so_far)
    expect(n.maxQuestions).toBe(body.max_questions)
    expect(n.questions.find((q) => q.quick)?.quick).toEqual(['Yes', 'No'])
  })
  it('sends the count back as fo_asked, and answers keyed by the question field', () => {
    const n = readNeedsStory(body)
    if (n.view !== 'questions') throw new Error('not questions')
    expect(echoFields(n.askedSoFar ?? 0)).toEqual({ fo_asked: F.question_round.next_request_must_send.fo_asked })
    expect(Object.keys(F.question_round.next_request_must_send.readiness_answers).sort()).toEqual(n.questions.map((q) => q.field).sort())
  })
  it('keeps the count per build across a reclaimed tab', () => {
    const s = mem()
    rememberAskedSoFar('k1', body.asked_so_far, s)
    expect(recallAskedSoFar('k1', s)).toBe(body.asked_so_far)
    rememberAskedSoFar('k1', null, s)
    expect(recallAskedSoFar('k1', s)).toBe(0)
    expect(echoFields(0)).toEqual({})
  })
})

describe('skip', () => {
  it('the skip request is skip_questions plus the echoed count', () => {
    expect({ skip_questions: true, ...echoFields(F.question_round.body.asked_so_far) }).toEqual(F.skip.request)
  })
})

describe('script with a note', () => {
  const bp = F.script_with_note.body.blueprint
  it('reads final_note and shows "What was missing" with each line', () => {
    const note = readFinalNote(bp)
    expect(note?.short).toBe(true)
    render(<MemoryRouter><FinalNoteCard blueprint={bp} /></MemoryRouter>)
    expect(screen.getByText('What was missing')).toBeTruthy()
    for (const m of bp.final_note.missing) expect(screen.getByText(`· ${m}`)).toBeTruthy()
    expect(screen.getByText('Run it again')).toBeTruthy()
  })
  it('a string final_note (the worker request note) is not a note', () => {
    expect(readFinalNote({ final_note: 'her request' })).toBeNull()
    render(<MemoryRouter><FinalNoteCard blueprint={{ final_note: 'her request' }} /></MemoryRouter>)
    expect(screen.queryByTestId('final-note')).toBeNull()
  })
  it('reads final_writer from the 200 blueprint', () => {
    expect(readFinalWriter(F.script_with_note.body)).toBe(true)
  })
})

describe('message only', () => {
  it('is never a dead end: message, steps with in-app paths, and what is missing', () => {
    const n = readNeedsStory(F.message_only.body)
    expect(n.view).toBe('message')
    if (n.view !== 'message') return
    expect(n.message).toBe(F.message_only.body.error)
    expect(n.steps.length).toBeGreaterThan(0)
    for (const s of n.steps) expect(s.where.path.startsWith('/')).toBe(true)
    expect(n.missing).toEqual(F.message_only.body.missing)
  })
  it('a body with no steps still reads as a message (the screen adds the answer box)', () => {
    const n = readNeedsStory({ code: 'NEEDS_STORY', questions: [] })
    expect(n.view).toBe('message')
  })
})

describe('card stop (retry_asks)', () => {
  const body = F.card_stop.body
  it('shows the question steps as questions, keyed by field, with quick answers', () => {
    const n = readNeedsStory(body)
    expect(n.view).toBe('message')
    if (n.view !== 'message') return
    expect(n.retryAsks).toBe(true)
    expect(n.retryQuestions.map((q) => q.field)).toEqual(Object.keys(F.card_stop.next_request_must_send.readiness_answers))
    expect(n.retryQuestions[0]!.question).toBe(body.next_steps[0].suggestion)
    expect(n.retryQuestions[1]!.quick).toEqual(['Yes', 'No'])
    // The other steps stay links; the questions are not repeated as links.
    expect(n.steps.map((s) => s.kind)).toEqual(['product_fact', 'video'])
    expect(n.missing).toEqual(body.missing)
  })
  it('matches the server: stop_reason no_material, retry_asks, mn:fo: keys', () => {
    expect(body.stop_reason).toBe('no_material')
    expect(body.retry_asks).toBe(true)
    const qs = body.next_steps.filter((s: { kind: string }) => s.kind === 'question')
    expect(qs.length).toBeGreaterThan(0)
    for (const s of qs) expect(String(s.field)).toMatch(/^mn:fo:/)
  })
  it('answers go to readiness_answers under their question keys', () => {
    const n = readNeedsStory(body)
    if (n.view !== 'message') throw new Error('not message')
    const given: Record<string, string> = { [n.retryQuestions[0]!.field]: '<her answer>', [n.retryQuestions[1]!.field]: 'Yes' }
    expect(given).toEqual(F.card_stop.next_request_must_send.readiness_answers)
    for (const k of Object.keys(given)) expect(k.startsWith('mn:fo:')).toBe(true)
  })
  it('without retry_asks, question steps stay plain links and nothing is asked', () => {
    const n = readNeedsStory({ ...body, retry_asks: undefined })
    if (n.view !== 'message') throw new Error('not message')
    expect(n.retryQuestions).toEqual([])
    expect(n.steps.length).toBe(body.next_steps.length)
  })
  it('a question step with no field is never asked', () => {
    const steps = body.next_steps.map((s: Record<string, unknown>) => ({ ...s, field: undefined }))
    const n = readNeedsStory({ ...body, next_steps: steps })
    if (n.view !== 'message') throw new Error('not message')
    expect(n.retryQuestions).toEqual([])
  })
})

describe('update request ("what changed?")', () => {
  it('stop_reason no_material, shown as a question, answer under its what_changed key', () => {
    expect(F.update_stop.body.stop_reason).toBe('no_material')
    const n = readNeedsStory(F.update_stop.body)
    if (n.view !== 'message') throw new Error('not message')
    expect(n.retryAsks).toBe(true)
    expect(n.retryQuestions.length).toBe(1)
    expect(n.retryQuestions[0]!.field).toMatch(/^mn:fo:request:[^:]+:what_changed$/)
    expect(n.retryQuestions[0]!.question).toMatch(/what changed/i)
    expect({ [n.retryQuestions[0]!.field]: '<her answer>' }).toEqual(F.update_stop.next_request_must_send.readiness_answers)
  })
})

describe('final_writer on every final-path 409', () => {
  it('every 409 example carries final_writer: true', () => {
    const e409 = Object.entries(F).filter(([k, v]) => !k.startsWith('_') && (v as { status?: number })?.status === 409)
    expect(e409.map(([k]) => k).sort()).toEqual(['card_stop', 'message_only', 'question_round', 'update_stop'])
    for (const [, v] of e409) expect(readFinalWriter((v as { body: unknown }).body)).toBe(true)
  })
})

describe('request_note rename', () => {
  it('only an object final_note is a note, before and after the rename', () => {
    expect(readFinalNote(F.worker_payload_rename.before)).toBeNull()
    expect(readFinalNote(F.worker_payload_rename.after)).toBeNull()
    expect(readFinalNote(F.script_with_note.body.blueprint)).not.toBeNull()
  })
})

describe('angle choice', () => {
  it('the request carries kind, gist and the offered kinds, as V2Building builds it', () => {
    const angles = F.angle_choice.angles_response.body.angles as Array<{ kind: string; gist: string }>
    const a = angles[0]!
    expect({ angle: { kind: a.kind, gist: a.gist, offered: angles.map((x) => x.kind) } }).toEqual(F.angle_choice.request)
  })
})

describe('final_writer memory (3.E-1) and loading', () => {
  it('stores true per account; a response without the field clears it', () => {
    const s = mem()
    expect(finalWriterKnown('u1', s)).toBe(false)
    rememberFinalWriter('u1', readFinalWriter(F.question_round.body), s)
    expect(finalWriterKnown('u1', s)).toBe(true)
    // An old-path response (no final_writer field) clears it.
    const { final_writer: _fw, ...oldPath } = F.message_only.body
    rememberFinalWriter('u1', readFinalWriter(oldPath), s)
    expect(finalWriterKnown('u1', s)).toBe(false)
  })
  it('progress climbs to the 110 s guard and never claims done', () => {
    expect(progressAt(0)).toBe(6)
    expect(progressAt(30_000)).toBeLessThan(progressAt(60_000))
    expect(progressAt(QE_DELIVER_BY_MS)).toBe(95)
    expect(progressAt(QE_DELIVER_BY_MS * 2)).toBe(95)
  })
})
