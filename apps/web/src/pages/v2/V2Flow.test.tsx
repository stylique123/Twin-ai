// @vitest-environment jsdom
// Questions → Pick a direction → Write, through contract v1, for every account.
// One question per screen; nothing is charged before the write; a lost write is
// re-sent with the same key. Fictional fixtures only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { FlowSetup } from '../../lib/createFlowV1'

const call = vi.fn()
const ingest = vi.fn()
const job = vi.fn()
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ profile: { id: 'u' }, refreshProfile: async () => null }) }))
vi.mock('../../lib/creatorCtasRead', () => ({ readCreatorCtas: async () => [] }))
vi.mock('../../lib/createFlowV1', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  callFlow: (b: unknown) => call(b),
}))
vi.mock('../../lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  buildRecordingScript: () => ({}),
  saveRecordingScript: async () => {},
  ingestReference: (...a: unknown[]) => ingest(...a),
  getJob: (...a: unknown[]) => job(...a),
}))

import V2Flow from './V2Flow'

const ok = (reply: unknown) => ({ ok: true, reply })
const Q = (n: number) => ({ key: `mn:fo:k${n}`, ingredient: 'proof', question: `What happened the morning it sold out? (${n})`, canSkip: true,
  skipNote: { title: 'Skip title', body: 'Skip body', answer: 'Go back and answer', writeAnyway: 'Write anyway' } })
const D = [
  { kind: 'result_first', label: 'Show it working', gist: 'Lead with the sell-out.', hook: 'We sold out by nine.', uses: [], needs: [] },
  { kind: 'feeling_story', label: 'Tell the moment', gist: 'The first morning.', hook: null, uses: [], needs: [] },
  { kind: 'contrarian_claim', label: 'Bust a myth', gist: 'Small batches are not slower.', hook: null, uses: [], needs: [] },
]
const idea: FlowSetup = { start: 'idea', reference_note: 'My small-batch coffee sells out', goal: 'teach', target_seconds: 60 }

function mount(setup: FlowSetup = idea) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/v2/building', state: { setup } }]}>
      <Routes>
        <Route path="/v2/building" element={<V2Flow />} />
        <Route path="/result/:id" element={<p>script ready</p>} />
        <Route path="/v2" element={<p>create</p>} />
      </Routes>
    </MemoryRouter>,
  )
}
beforeEach(() => { call.mockReset(); ingest.mockReset(); job.mockReset() })
afterEach(cleanup)
const bodies = () => call.mock.calls.map((c) => c[0] as Record<string, unknown>)

describe('her answer', () => {
  it('keeps up to 2000 characters, the same limit as the server (was cut at 600)', async () => {
    call.mockResolvedValueOnce(ok({ step: 'questions', questions: [Q(1)], goalResolved: 'educate' }))
    mount()
    await screen.findByTestId('flow-questions')
    const long = 'a'.repeat(1500)
    fireEvent.change(screen.getByTestId('question-answer'), { target: { value: long + 'b'.repeat(900) } })
    expect((screen.getByTestId('question-answer') as HTMLTextAreaElement).value.length).toBe(2000)
  })
})

describe('the order', () => {
  it('asks one question per screen, then shows three directions, then writes once', async () => {
    call
      .mockResolvedValueOnce(ok({ step: 'questions', questions: [Q(1), Q(2)], goalResolved: 'educate' }))
      .mockResolvedValueOnce(ok({ step: 'questions', questions: [], goalResolved: 'educate' }))
      .mockResolvedValueOnce(ok({ step: 'directions', directions: D, goalResolved: 'educate' }))
      .mockResolvedValueOnce(ok({ step: 'write', id: 'g1', body: { id: 'g1', blueprint: {} } }))
    mount()
    await screen.findByTestId('flow-questions')
    expect(screen.getByTestId('question-count').textContent).toBe('Question 1 of 2')
    expect(screen.getAllByTestId('question-text')).toHaveLength(1)
    fireEvent.change(screen.getByTestId('question-answer'), { target: { value: 'Gone by nine.' } })
    fireEvent.click(screen.getByTestId('question-next'))
    expect(screen.getByTestId('question-count').textContent).toBe('Question 2 of 2')
    fireEvent.change(screen.getByTestId('question-answer'), { target: { value: 'Every Saturday.' } })
    fireEvent.click(screen.getByTestId('question-next'))
    await screen.findByTestId('flow-directions')
    expect(screen.getAllByRole('radio')).toHaveLength(3)
    expect(screen.getByText('Opens with: “We sold out by nine.”')).toBeTruthy()
    expect((screen.getByTestId('direction-write') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('direction-feeling_story'))
    fireEvent.click(screen.getByTestId('direction-write'))
    await screen.findByText('script ready')
    expect(bodies().map((b) => b.flow_step)).toEqual(['questions', 'questions', 'directions', 'write'])
    expect(bodies()[1].readiness_answers).toEqual({ 'mn:fo:k1': 'Gone by nine.', 'mn:fo:k2': 'Every Saturday.' })
    expect(bodies()[3].direction).toEqual({ kind: 'feeling_story', gist: 'The first morning.' })
    expect(typeof bodies()[3].idempotency_key).toBe('string')
    // Only the write carries a key: nothing before it can be charged.
    expect(bodies().slice(0, 3).every((b) => !('idempotency_key' in b))).toBe(true)
  })

  it('Skip opens the skip pop-up: Go back keeps the question, Write anyway goes on with skip_questions', async () => {
    const note = { title: 'This is the part only you can tell', body: 'Without it, your script will be more general.', answer: 'Go back and answer', writeAnyway: 'Write anyway' }
    call
      .mockResolvedValueOnce(ok({ step: 'questions', questions: [{ ...Q(1), skipNote: note }], goalResolved: null }))
      .mockResolvedValueOnce(ok({ step: 'directions', directions: D, goalResolved: null }))
      .mockResolvedValueOnce(ok({ step: 'write', id: 'g2', body: { id: 'g2', blueprint: {} } }))
    mount()
    await screen.findByTestId('flow-questions')
    fireEvent.click(screen.getByTestId('skip-and-write'))
    expect(screen.getByTestId('skip-warning')).toBeTruthy()
    expect(screen.getByText(note.title)).toBeTruthy()
    expect(screen.getByText(note.body)).toBeTruthy()
    expect(bodies()).toHaveLength(1)
    fireEvent.click(screen.getByTestId('skip-answer'))
    expect(screen.queryByTestId('skip-warning')).toBeNull()
    expect(screen.getByTestId('question-text')).toBeTruthy()
    // Write anyway works with nothing answered (owner, 15 Dec).
    fireEvent.click(screen.getByTestId('skip-and-write'))
    fireEvent.click(screen.getByTestId('skip-write-anyway'))
    await screen.findByTestId('flow-directions')
    expect(bodies()[1]).toMatchObject({ flow_step: 'directions', skip_questions: true })
    fireEvent.click(screen.getByTestId('let-twin-pick'))
    await screen.findByText('script ready')
    expect(bodies()[2].direction).toEqual({ kind: 'result_first', gist: 'Lead with the sell-out.' })
  })

  it('Write anyway keeps an answer typed before the skip', async () => {
    call
      .mockResolvedValueOnce(ok({ step: 'questions', questions: [Q(1), Q(2)], goalResolved: null }))
      .mockResolvedValueOnce(ok({ step: 'directions', directions: D, goalResolved: null }))
    mount()
    await screen.findByTestId('flow-questions')
    fireEvent.change(screen.getByTestId('question-answer'), { target: { value: 'Gone by nine.' } })
    fireEvent.click(screen.getByTestId('skip-and-write'))
    fireEvent.click(screen.getByTestId('skip-write-anyway'))
    await screen.findByTestId('flow-directions')
    expect(bodies()[1].readiness_answers).toMatchObject({ 'mn:fo:k1': 'Gone by nine.' })
  })

  it('a lost write is re-sent once with the same key', async () => {
    call
      .mockResolvedValueOnce(ok({ step: 'questions', questions: [], goalResolved: null }))
      .mockResolvedValueOnce(ok({ step: 'directions', directions: D, goalResolved: null }))
      .mockResolvedValueOnce({ ok: false, status: 0, text: 'Lost connection.' })
      .mockResolvedValueOnce(ok({ step: 'write', id: 'g3', body: { id: 'g3', replayed: true } }))
    mount()
    await screen.findByTestId('flow-directions')
    fireEvent.click(screen.getByTestId('let-twin-pick'))
    await screen.findByText('script ready')
    expect(bodies()[2].idempotency_key).toBe(bodies()[3].idempotency_key)
  })

  it('a stop says what is missing, and nothing was charged', async () => {
    call.mockResolvedValueOnce(ok({ step: 'stop', reason: 'no_material', missing: ['one real story of yours'], questions: [], refunded: false }))
    mount()
    await screen.findByTestId('flow-stop')
    expect(screen.getByTestId('stop-missing').textContent).toContain('one real story of yours')
  })

  it('a setup the server would refuse never calls it', async () => {
    mount({ ...idea, goal: 'sell' })
    await screen.findByTestId('flow-problem')
    expect(call).not.toHaveBeenCalled()
  })
})

describe('a video she liked', () => {
  it('is read first, and its transcript rides every step', async () => {
    ingest.mockResolvedValue({ jobId: 'j1', transcriptId: 't-1' })
    call.mockResolvedValueOnce(ok({ step: 'questions', questions: [], goalResolved: null })).mockResolvedValueOnce(ok({ step: 'directions', directions: D, goalResolved: null }))
    mount({ start: 'reference', reference_url: 'https://youtube.com/shorts/abcDEF12345', goal: 'decide', target_seconds: 'same' })
    await screen.findByTestId('flow-directions')
    expect(ingest).toHaveBeenCalledWith('https://youtube.com/shorts/abcDEF12345', 'youtube')
    expect(bodies().every((b) => b.transcript_id === 't-1')).toBe(true)
  })

  it('a reference the server could not read is a clear stop, not a snag', async () => {
    ingest.mockResolvedValue({ jobId: 'j1', transcriptId: 't-1' })
    call.mockResolvedValueOnce(ok({ step: 'stop', reason: 'reference_unread', missing: ['a video we can read'], questions: [], refunded: false }))
    mount({ start: 'gallery', reference_url: 'https://youtube.com/shorts/abcDEF12345', goal: 'teach', target_seconds: 60 })
    await screen.findByTestId('flow-refused')
    await waitFor(() => expect(call).toHaveBeenCalledTimes(1))
  })

  // ── The reference gate (owner, 12 Dec): refused, with no "use it anyway". ──
  it('a video over 90 seconds is refused with its own screen and nothing is charged', async () => {
    ingest.mockResolvedValue({ jobId: 'j2' })
    job.mockResolvedValue({ id: 'j2', status: 'done', result: { refused: 'too_long', duration_sec: 134 }, error: null })
    mount({ start: 'reference', reference_url: 'https://www.tiktok.com/@maya/video/7312345678901234567', goal: 'teach', target_seconds: 60 })
    const box = await screen.findByTestId('reference-refused', {}, { timeout: 4000 })
    expect(box.getAttribute('data-reason')).toBe('too_long')
    expect(screen.getByTestId('reference-refused-chip').textContent).toBe('Over 90 seconds · 2:14')
    expect(screen.queryByText(/use it anyway/i)).toBeNull()
    expect(call).not.toHaveBeenCalled()
  })

  it('a cached video that is not a talking head is refused before any job runs', async () => {
    ingest.mockResolvedValue({ jobId: '', refused: 'not_talking_head' })
    mount({ start: 'reference', reference_url: 'https://www.instagram.com/reel/C9qABCDEFG/', goal: 'teach', target_seconds: 60 })
    const box = await screen.findByTestId('reference-refused')
    expect(box.getAttribute('data-reason')).toBe('not_talking_head')
    expect(job).not.toHaveBeenCalled()
  })

  it('a profile link is refused before anything is read', async () => {
    mount({ start: 'reference', reference_url: 'https://www.tiktok.com/@maya', goal: 'teach', target_seconds: 60 })
    const box = await screen.findByTestId('reference-refused')
    expect(box.getAttribute('data-reason')).toBe('not_one_video')
    expect(ingest).not.toHaveBeenCalled()
  })
})
