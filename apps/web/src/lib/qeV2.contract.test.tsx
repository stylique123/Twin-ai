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
    rememberFinalWriter('u1', readFinalWriter(F.message_only.body), s)
    expect(finalWriterKnown('u1', s)).toBe(false)
  })
  it('progress climbs to the 110 s guard and never claims done', () => {
    expect(progressAt(0)).toBe(6)
    expect(progressAt(30_000)).toBeLessThan(progressAt(60_000))
    expect(progressAt(QE_DELIVER_BY_MS)).toBe(95)
    expect(progressAt(QE_DELIVER_BY_MS * 2)).toBe(95)
  })
})
