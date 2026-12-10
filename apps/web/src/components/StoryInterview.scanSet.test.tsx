// @vitest-environment jsdom
//
// THE QUESTIONS BUILT FROM HER SCAN ARE THE ONES ASKED, AND SAVED UNDER THEIR IDS.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { cleanup, render, screen, waitFor, fireEvent } from '@testing-library/react'
import { StoryInterview } from './StoryInterview'
import { scanQuestionsFor, bankQuestionsFor, OPENING_THREE, type CreatorQuestion } from '@twinai/shared'

const mocks = vi.hoisted(() => ({
  answerQuestion: vi.fn(async (_q: { id: string; topicKey?: string }, _a: string, _v: string | null) => ({ ok: true as const })),
  skipQuestion: vi.fn(async (_id: string) => true),
  markQuestionShown: vi.fn(async (_id: string) => {}),
  loadExtractedKnowledge: vi.fn(async () => [] as unknown[]),
  confirmExtractedRow: vi.fn(async () => true),
}))
vi.mock('../lib/creatorAnswers', () => mocks)

beforeEach(() => {
  window.localStorage.clear()
  mocks.answerQuestion.mockClear(); mocks.skipQuestion.mockClear()
})
afterEach(() => cleanup())

const plan = scanQuestionsFor({
  rows: [
    { id: 'k1', kind: 'topic', text: 'pour-over ratios', basis: 'demonstrated', source: 'caption' },
    { id: 'k2', kind: 'opinion', text: 'Believes dark roast hides bad beans', evidence: 'Dark roast is how cheap beans hide their flaws.', basis: 'stated', source: 'transcript' },
  ],
  products: [{ id: 'p1', name: 'Colombia Medium Roast' }],
  fallback: bankQuestionsFor({}),
})
const boxes = () => screen.queryAllByPlaceholderText(/A couple of sentences is plenty/)

describe('the stories step asks the scan-built set', () => {
  it('renders the given questions, not the opening three', async () => {
    expect(plan.basis).toBe('scan')
    render(<StoryInterview voiceId="v1" onDone={() => {}} questions={plan.questions} />)
    await waitFor(() => expect(boxes()).toHaveLength(3))
    const body = document.body.textContent ?? ''
    expect(body).toContain('Colombia Medium Roast')
    expect(body).toContain('pour-over ratios')
    expect(body).toContain('Dark roast is how cheap beans hide their flaws')
    for (const q of bankQuestionsFor({})) expect(body).not.toContain(q.ask)
  })

  it('saves an answer under the scan question, with its topic, and skips the rest', async () => {
    render(<StoryInterview voiceId="v1" onDone={() => {}} questions={plan.questions} />)
    await waitFor(() => expect(boxes()).toHaveLength(3))
    fireEvent.change(boxes()[1], { target: { value: 'My first pour-over was 1:12 and tasted like tea; 1:16 fixed it.' } })
    fireEvent.click(screen.getByText('Continue'))
    await waitFor(() => expect(mocks.answerQuestion).toHaveBeenCalledTimes(1))
    const [q, answer, voice] = mocks.answerQuestion.mock.calls[0] as [CreatorQuestion, string, string | null]
    expect(q.id).toBe('scan:topic:k1')
    expect(q.topicKey).toBe('scan:topic:k1')
    expect(answer).toContain('1:16')
    expect(voice).toBe('v1')
    expect(mocks.skipQuestion.mock.calls.map((c) => c[0]).sort()).toEqual(['scan:opinion:k2', 'scan:product:p1'])
  })

  it('with no set given, asks the niche-bank opening three (the one fallback)', async () => {
    render(<StoryInterview voiceId="v1" onDone={() => {}} />)
    await waitFor(() => expect(boxes()).toHaveLength(OPENING_THREE.length))
  })
})
