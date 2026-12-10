// @vitest-environment jsdom
// The real comment text (Instagram / LinkedIn) must stay visible after the
// PostInsights modal was replaced by this screen — and only when it exists.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const posted = '2026-12-01T19:30:00Z'
const none = { views: 10, likes: 2, comments: 1, shares: null, saves: null, impressions: null }
const { insights } = vi.hoisted(() => ({ insights: { current: null as unknown } }))
vi.mock('../lib/api', () => ({
  listPosts: vi.fn(async () => [{ id: 'p1', generation_id: null, platform: 'instagram', status: 'posted', posted_at: posted, created_at: posted }]),
  getGeneration: vi.fn(async () => null),
  postInsights: vi.fn(async () => insights.current),
}))
import Results from './Results'

const renderIt = () => render(<MemoryRouter initialEntries={['/results/p1']}><Routes><Route path="/results/:postId" element={<Results />} /></Routes></MemoryRouter>)
afterEach(cleanup)

describe('Results comments', () => {
  it('shows the comments the server returns', async () => {
    insights.current = { platform: 'instagram', chart: 'timeseries', commentsReadable: true, latest: none, history: [], comments: [{ id: 'c1', username: 'sam', text: 'Which popper do you use?', at: null }] }
    renderIt()
    await waitFor(() => expect(screen.getByTestId('res-comments')).toBeTruthy())
    expect(screen.getByText('Comments', { selector: 'h2' })).toBeTruthy()
    expect(screen.getByText('“Which popper do you use?”')).toBeTruthy()
    expect(screen.getByText('sam')).toBeTruthy()
    expect(screen.queryByText(/Write this next/)).toBeNull()
  })

  it('hides the column when there are none, or the platform does not allow reading them', async () => {
    for (const cur of [
      { platform: 'instagram', chart: 'timeseries', commentsReadable: true, latest: none, history: [], comments: [] },
      { platform: 'tiktok', chart: 'lifetime', commentsReadable: false, latest: none, history: [], comments: null },
    ]) {
      insights.current = cur
      renderIt()
      await waitFor(() => expect(screen.getByTestId('res-stats')).toBeTruthy())
      expect(screen.queryByTestId('res-comments')).toBeNull()
      cleanup()
    }
  })
})
