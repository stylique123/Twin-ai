// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react'
vi.mock('@twinai/shared', async (orig) => ({
  ...(await orig<typeof import('@twinai/shared')>()),
  setGenerationFilmed: async () => {},
  loadGenerationOutcome: async () => null,
}))
import { ReviewTake, isStalled, type ReviewTakeProps } from './ReviewTake'

afterEach(() => cleanup())

const STALL_MSG = 'The upload stopped partway. Your take is still on this device — press Retry, or download it to keep it.'

const make = (over: Partial<ReviewTakeProps> = {}) => {
  const props: ReviewTakeProps = {
    reviewUrl: 'blob:take',
    title: 'The truth about launching a coffee cart',
    recError: null,
    saveState: 'saving',
    saveStage: 'uploading',
    savePct: 0.41,
    saveError: null,
    sizeBytes: 186 * 1024 * 1024,
    durationSec: 42,
    segments: [{ start: 0, end: 6, line: 'a' }, { start: 6, end: 13, line: 'b' }],
    onBack: vi.fn(), onRetry: vi.fn(), onTurnIntoVideo: vi.fn(), onReRecord: vi.fn(), onDownload: vi.fn(),
    ...over,
  }
  render(<ReviewTake {...props} />)
  return props
}

describe('ReviewTake', () => {
  it('shows real upload progress and keeps the edit path disabled', () => {
    make()
    const status = screen.getByTestId('review-status')
    expect(status.textContent).toContain('41%')
    expect(status.textContent).toContain('76 of 186 MB')
    expect((screen.getByRole('button', { name: /Turn this into a video/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Opens as soon as it’s saved')).toBeTruthy()
  })

  it('failed: names the cause and Retry calls the shared retry', () => {
    const p = make({ saveState: 'failed', saveStage: null, saveError: 'Recorded windows do not match the script.' })
    const failed = screen.getByTestId('review-failed')
    expect(within(failed).getByText('The upload didn’t finish')).toBeTruthy()
    expect(within(failed).getByText('Recorded windows do not match the script.')).toBeTruthy()
    expect(screen.queryByTestId('review-stalled')).toBeNull()
    fireEvent.click(within(failed).getByRole('button', { name: 'Retry upload' }))
    expect(p.onRetry).toHaveBeenCalledTimes(1)
    expect((screen.getByRole('button', { name: /Turn this into a video/ }) as HTMLButtonElement).disabled).toBe(true)
    // Download still works from a failed save.
    fireEvent.click(screen.getAllByRole('button').find((b) => b.textContent?.includes('Download'))!)
    expect(p.onDownload).toHaveBeenCalledTimes(1)
  })

  it('stalled: shows where it stopped and offers Retry', () => {
    const p = make({ saveState: 'failed', saveStage: null, savePct: 0.634, saveError: STALL_MSG })
    const stalled = screen.getByTestId('review-stalled')
    expect(within(stalled).getByText('The upload stopped partway, at 63%')).toBeTruthy()
    expect(screen.queryByTestId('review-failed')).toBeNull()
    fireEvent.click(within(stalled).getByRole('button', { name: 'Retry upload' }))
    expect(p.onRetry).toHaveBeenCalledTimes(1)
  })

  it('stalled never claims 100%', () => {
    make({ saveState: 'failed', saveStage: null, savePct: 1, saveError: STALL_MSG })
    expect(screen.getByTestId('review-stalled').textContent).not.toContain('100%')
  })

  it('isStalled only matches the watchdog failure', () => {
    expect(isStalled('failed', STALL_MSG)).toBe(true)
    expect(isStalled('failed', 'Something else')).toBe(false)
    expect(isStalled('saving', STALL_MSG)).toBe(false)
  })

  it('saved: enables the edit path and routes through the handler', () => {
    const p = make({ saveState: 'saved', saveStage: null, savePct: 1 })
    expect(screen.getByText('Saved to your library')).toBeTruthy()
    const go = screen.getByRole('button', { name: /Turn this into a video/ })
    expect((go as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(go)
    expect(p.onTurnIntoVideo).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Record again' }))
    expect(p.onReRecord).toHaveBeenCalledTimes(1)
  })

  it('saved, with a script: "I posted it myself" sits next to Record again', () => {
    make({ saveState: 'saved', saveStage: null, savePct: 1, generationId: 'g-1' })
    expect(screen.getByTestId('i-posted-it').textContent).toContain('I posted it myself')
  })

  it('not saved yet: no posted button', () => {
    make({ saveState: 'saving', saveStage: null, savePct: 0.4, generationId: 'g-1' })
    expect(screen.queryByTestId('i-posted-it')).toBeNull()
  })
})
