// @vitest-environment jsdom
// Review records whether the script was filmed (generation_outcomes.was_filmed),
// through the same setGenerationFilmed RPC the old Result page used.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'

const setGenerationFilmed = vi.fn()
const loadGenerationOutcome = vi.fn()
vi.mock('@twinai/shared', async (orig) => ({
  ...(await orig<typeof import('@twinai/shared')>()),
  setGenerationFilmed: (...a: unknown[]) => setGenerationFilmed(...a),
  loadGenerationOutcome: (...a: unknown[]) => loadGenerationOutcome(...a),
}))

import { FILMED_ASK_QUESTION, FILMED_YES, FILMED_NO } from '@twinai/shared'
import { ReviewTake, type ReviewTakeProps } from './ReviewTake'

afterEach(() => cleanup())
beforeEach(() => {
  setGenerationFilmed.mockReset().mockResolvedValue(true)
  loadGenerationOutcome.mockReset().mockResolvedValue({ was_filmed: null, filmed_answered_at: null })
})

const make = (over: Partial<ReviewTakeProps> = {}) => render(
  <ReviewTake
    reviewUrl="blob:take" title="t" recError={null} saveState="saved" saveStage={null}
    savePct={1} saveError={null} sizeBytes={1} durationSec={30} segments={[]}
    onBack={vi.fn()} onRetry={vi.fn()} onTurnIntoVideo={vi.fn()} onReRecord={vi.fn()} onDownload={vi.fn()}
    {...over}
  />,
)

describe('Review asks "did you film it"', () => {
  it('Yes calls setGenerationFilmed(generationId, true)', async () => {
    make({ generationId: 'gen-1' })
    expect(await screen.findByText(FILMED_ASK_QUESTION)).toBeTruthy()
    expect(loadGenerationOutcome).toHaveBeenCalledWith('gen-1')
    fireEvent.click(screen.getByRole('button', { name: FILMED_YES }))
    await waitFor(() => expect(setGenerationFilmed).toHaveBeenCalledWith('gen-1', true))
    expect(await screen.findByText(/You filmed this one/)).toBeTruthy()
  })

  it('"Not this one" calls setGenerationFilmed(generationId, false)', async () => {
    make({ generationId: 'gen-2' })
    fireEvent.click(await screen.findByRole('button', { name: FILMED_NO }))
    await waitFor(() => expect(setGenerationFilmed).toHaveBeenCalledWith('gen-2', false))
  })

  it('a failed write is not shown as saved', async () => {
    setGenerationFilmed.mockResolvedValue(false)
    make({ generationId: 'gen-3' })
    fireEvent.click(await screen.findByRole('button', { name: FILMED_YES }))
    expect(await screen.findByText(/Couldn’t save that/)).toBeTruthy()
    expect(screen.queryByText(/You filmed this one/)).toBeNull()
  })

  it('asks nothing without a generation id', () => {
    make()
    expect(loadGenerationOutcome).not.toHaveBeenCalled()
    expect(screen.queryByText(FILMED_ASK_QUESTION)).toBeNull()
  })
})
