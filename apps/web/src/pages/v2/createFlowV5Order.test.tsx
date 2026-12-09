// @vitest-environment jsdom
//
// Create flow v5 (owner, 2026-12-09): Questions, Pick a direction and Write are
// separate screens, and their order is one switch (lib/createFlow.ts).
//   today:     Pick a direction → Write → (NEEDS_STORY) Questions → Write
//   two-step:  Write (no angle) → Questions → (PICK_ANGLE) Pick a direction → Write
// Both orders are driven here through the real screen with the API mocked.
// Fictional fixtures only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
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

describe("today's order: Pick a direction → Write → Questions → Write", () => {
  it('shows the directions first, sends the pick, then asks, then writes', async () => {
    ideaRead.mockResolvedValue({ questions: [], purpose: null, angles: ANGLES })
    gen.mockRejectedValueOnce(refusal(NEEDS)).mockResolvedValueOnce({ id: 'g1', blueprint: {} })
    mount()
    // 1. Pick a direction, its own screen, nothing pre-selected, no request yet.
    await screen.findByText('Pick a direction')
    expect(gen).not.toHaveBeenCalled()
    expect((screen.getByTestId('direction-write') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByText('Why small batches are not slower'))
    fireEvent.click(screen.getByTestId('direction-write'))
    // 2. Write: the request carries the angle.
    await waitFor(() => expect(gen).toHaveBeenCalledTimes(1))
    expect(gen.mock.calls[0][0].angle).toEqual({ kind: 'contrarian_claim', gist: 'Why small batches are not slower', offered: ANGLES.map((a) => a.kind) })
    expect(gen.mock.calls[0][0].angle_after_answers).toBeUndefined()
    // 3. Questions, its own screen.
    await screen.findByTestId('qe-questions')
    expect(screen.queryByText('Pick a direction')).toBeNull()
    expect(screen.getByTestId('qe-lead').textContent).toBe('One specific question first. You can skip it and write now.')
    expect(screen.getByTestId('skip-and-write').textContent).toBe('Skip')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'We sold out by nine.' } })
    fireEvent.click(screen.getByTestId('qe-write'))
    // 4. Write again, same angle, with the answer; no second direction screen.
    await screen.findByText('script ready')
    expect(gen).toHaveBeenCalledTimes(2)
    expect(gen.mock.calls[1][0].angle.kind).toBe('contrarian_claim')
    expect(gen.mock.calls[1][0].readiness_answers).toEqual({ 'mn:fo:story:x': 'We sold out by nine.' })
  })
})

describe('two-step order (server said angle_after_answers): Questions → Pick a direction → Write', () => {
  it('first request has no angle, the directions come after the answers', async () => {
    localStorage.setItem('twin.twoStep.u-test', '1')
    ideaRead.mockResolvedValue({ questions: [], purpose: null, angles: ANGLES })
    gen
      .mockRejectedValueOnce(refusal({ ...NEEDS, angle_after_answers: true }))
      .mockRejectedValueOnce(refusal({ code: 'PICK_ANGLE', angle_after_answers: true, angles: ANGLES }))
      .mockResolvedValueOnce({ id: 'g2', blueprint: {} })
    mount()
    // 1. Questions first: the client shows no directions before the request.
    await screen.findByTestId('qe-questions')
    expect(screen.queryByText('Pick a direction')).toBeNull()
    expect(gen.mock.calls[0][0].angle).toBeUndefined()
    expect(gen.mock.calls[0][0].angle_after_answers).toBe(true)
    fireEvent.click(screen.getByTestId('skip-and-write'))
    // 2. Pick a direction, from the server's angles.
    await screen.findByText('Pick a direction')
    expect(gen).toHaveBeenCalledTimes(2)
    expect(gen.mock.calls[1][0].skip_questions).toBe(true)
    fireEvent.click(screen.getByTestId('let-twin-pick'))
    // 3. Write with the pick.
    await screen.findByText('script ready')
    expect(gen.mock.calls[2][0].angle.kind).toBe('feeling_story')
    expect(gen.mock.calls[2][0].skip_questions).toBe(true)
  })

  it('a PICK_ANGLE with nothing to pick writes without a direction, never stuck', async () => {
    localStorage.setItem('twin.twoStep.u-test', '1')
    ideaRead.mockResolvedValue({ questions: [], purpose: null, angles: [] })
    gen.mockRejectedValueOnce(refusal({ code: 'PICK_ANGLE', angle_after_answers: true, angles: [] })).mockResolvedValueOnce({ id: 'g3', blueprint: {} })
    mount()
    await screen.findByText('script ready')
    expect(gen.mock.calls[1][0].angle_after_answers).toBe(false)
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
