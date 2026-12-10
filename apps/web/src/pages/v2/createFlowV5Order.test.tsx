// @vitest-environment jsdom
//
// Create flow v5 (owner, 2026-12-09/10): Questions → Pick a direction → Write,
// for every account, through the server's free steps (`flow_step`,
// lib/createFlow.ts). Driven through the real screen with the API mocked.
// Fictional fixtures only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const gen = vi.fn()
const ideaRead = vi.fn()

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ profile: { id: 'u-test', credits: 9 }, refreshProfile: async () => {}, session: null }),
}))
vi.mock('../../lib/creatorAnswers', () => ({
  loadKnowledgeForPlan: async () => null,
  loadObjectiveAnswers: async () => [],
  rememberLeftOut: async () => {},
  storeTypedMaterial: async () => {},
}))
vi.mock('../../lib/creatorCtasRead', () => ({ readCreatorCtas: async () => [] }))
vi.mock('../../lib/visualProfileLoad', () => ({ waitForVisualProfile: async () => null }))
vi.mock('../../components/NameTheReference', () => ({ NameTheReference: () => null }))
vi.mock('@twinai/shared', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  readIdeaParagraph: (p: string) => ideaRead(p),
}))
vi.mock('../../lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  generateBlueprint: (input: unknown) => gen(input),
  findGenerationByKey: async () => null,
  listBrandVoices: async () => [],
  loadProductEntities: async () => [],
  loadBrands: async () => [],
  buildRecordingScript: () => ({}),
  saveRecordingScript: async () => {},
  readIdeaParagraph: (p: string) => ideaRead(p),
}))

import V2Building from './V2Building'

const ANGLES = [
  { kind: 'feeling_story', label: 'Tell the moment it happened', gist: 'The morning the first batch sold out' },
  { kind: 'contrarian_claim', label: 'Bust a myth', gist: 'Why small batches are not slower' },
  { kind: 'result_first', label: 'Show it working', gist: 'What you notice when you open the bag' },
]
const refusal = (body: Record<string, unknown>) => Object.assign(new Error(String(body.error ?? '')), { code: body.code, body })
const NEEDS = { code: 'NEEDS_STORY', can_skip: true, skip_label: 'Skip and write now', error: 'A few specific questions first. You can skip them and write now.', questions: [{ field: 'mn:fo:story:x', kind: 'story', question: 'What happened the first morning?' }] }

let n = 0
function mount() {
  n += 1
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/v2/building', state: { reference_note: 'My small-batch coffee and why it sells out', door: 'idea', idempotency_key: `k-${n}`, target_seconds: 60 } }]}>
      <Routes>
        <Route path="/v2/building" element={<V2Building />} />
        <Route path="/result/:id" element={<p>script ready</p>} />
        <Route path="/v2" element={<p>create</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  gen.mockReset(); ideaRead.mockReset()
  try { localStorage.clear(); sessionStorage.clear() } catch { /* jsdom */ }
})
afterEach(cleanup)

const STEP_QS = { ...NEEDS, flow_step: 'questions', final_writer: true }
const NO_QS = { flow_step: 'questions', questions: [], final_writer: true }
const DIRECTIONS = { flow_step: 'directions', final_writer: true, directions: ANGLES.map((x) => ({ ...x, opening: null, uses: [], needs: [] })) }

describe('every account: Questions → Pick a direction → Write (server flow_step)', () => {
  it('asks first, then shows the directions, then writes with the pick', async () => {
    ideaRead.mockResolvedValue({ questions: [], purpose: null, angles: ANGLES })
    gen
      .mockResolvedValueOnce(STEP_QS)
      .mockResolvedValueOnce(NO_QS)
      .mockResolvedValueOnce(DIRECTIONS)
      .mockResolvedValueOnce({ id: 'g1', blueprint: {} })
    mount()
    // 1. Questions first; no direction is shown before the server is asked.
    await screen.findByTestId('qe-questions')
    expect(screen.queryByText('Pick a direction')).toBeNull()
    expect(gen.mock.calls[0][0].flow_step).toBe('questions')
    expect(gen.mock.calls[0][0].angle).toBeUndefined()
    expect(screen.getByTestId('qe-lead').textContent).toBe('One specific question first. You can skip it and write now.')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'We sold out by nine.' } })
    fireEvent.click(screen.getByTestId('qe-write'))
    // 2. The answer goes back on the questions step; nothing left, so the directions are asked for.
    await screen.findByText('Pick a direction')
    expect(gen.mock.calls[1][0].flow_step).toBe('questions')
    expect(gen.mock.calls[1][0].readiness_answers).toEqual({ 'mn:fo:story:x': 'We sold out by nine.' })
    expect(gen.mock.calls[2][0].flow_step).toBe('directions')
    expect((screen.getByTestId('direction-write') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByText('Why small batches are not slower'))
    fireEvent.click(screen.getByTestId('direction-write'))
    // 3. Write: the pick rides the request, and no step is asked.
    await screen.findByText('script ready')
    expect(gen).toHaveBeenCalledTimes(4)
    expect(gen.mock.calls[3][0].angle).toEqual({ kind: 'contrarian_claim', gist: 'Why small batches are not slower', offered: ANGLES.map((a) => a.kind) })
    expect(gen.mock.calls[3][0].flow_step).toBeUndefined()
    expect(gen.mock.calls[3][0].readiness_answers).toEqual({ 'mn:fo:story:x': 'We sold out by nine.' })
    // The client never reads its own directions any more: the server's are the only ones.
    expect(ideaRead).not.toHaveBeenCalledWith(expect.stringContaining('angle:'))
  })

  it('Skip goes straight to the directions, then Let Twin pick writes', async () => {
    ideaRead.mockResolvedValue({ questions: [], purpose: null, angles: [] })
    gen.mockResolvedValueOnce(STEP_QS).mockResolvedValueOnce(DIRECTIONS).mockResolvedValueOnce({ id: 'g2', blueprint: {} })
    mount()
    await screen.findByTestId('qe-questions')
    fireEvent.click(screen.getByTestId('skip-and-write'))
    await screen.findByText('Pick a direction')
    expect(gen.mock.calls[1][0].flow_step).toBe('directions')
    expect(gen.mock.calls[1][0].skip_questions).toBe(true)
    fireEvent.click(screen.getByTestId('let-twin-pick'))
    await screen.findByText('script ready')
    expect(gen.mock.calls[2][0].angle.kind).toBe('feeling_story')
    expect(gen.mock.calls[2][0].flow_step).toBeUndefined()
  })

  it('no directions offered: writes without one, never stuck', async () => {
    ideaRead.mockResolvedValue({ questions: [], purpose: null, angles: [] })
    gen.mockResolvedValueOnce(NO_QS).mockResolvedValueOnce({ ...DIRECTIONS, directions: [] }).mockResolvedValueOnce({ id: 'g3', blueprint: {} })
    mount()
    await screen.findByText('script ready')
    expect(gen.mock.calls.map((c) => c[0].flow_step)).toEqual(['questions', 'directions', undefined])
    expect(gen.mock.calls[2][0].angle).toBeUndefined()
  })

  it('an older 409 NEEDS_STORY still shows the questions', async () => {
    ideaRead.mockResolvedValue({ questions: [], purpose: null, angles: [] })
    gen.mockRejectedValueOnce(refusal(NEEDS))
    mount()
    await screen.findByTestId('qe-questions')
  })
})

describe('a yes/no question', () => {
  it('is two buttons and no text box', async () => {
    ideaRead.mockResolvedValue({ questions: [], purpose: null, angles: [] })
    gen.mockRejectedValueOnce(refusal({ ...NEEDS, questions: [{ field: 'mn:fo:request:x', kind: 'opinion', question: 'Is it really roasted the same week?', quick: ['Yes', 'No'] }] }))
    mount()
    await screen.findByTestId('qe-yes-no')
    expect(screen.getByRole('radio', { name: 'Yes' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'No' })).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})

describe('a server-sent "which of the two" question', () => {
  it('renders like any other question, with its quick options', async () => {
    ideaRead.mockResolvedValue({ questions: [], purpose: null, angles: [] })
    gen.mockRejectedValueOnce(refusal({ ...NEEDS, questions: [{ field: 'mn:subject:which', kind: 'subject', question: 'Which of the two do you want to talk about?', quick: ['The coffee', 'The bakery'] }] }))
    mount()
    await screen.findByTestId('qe-questions')
    expect(screen.getByText('Which of the two do you want to talk about?')).toBeTruthy()
    expect(screen.getByText('The coffee')).toBeTruthy()
    expect(screen.getByText('The bakery')).toBeTruthy()
  })
})
