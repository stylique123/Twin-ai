// @vitest-environment jsdom
// WHAT TWIN KNOWS: her rows show, a hidden one says so, and running low offers the one story question.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { readHerMemory } from '@twinai/shared'

const rows = [
  { id: 'a', kind: 'experience', text: 'The first market day I sold nothing, then sold out the next Saturday.', source: 'transcript', used_count: 0, created_at: '2026-12-03T10:00:00Z' },
  { id: 'b', kind: 'experience', text: 'Throwing 40 cups in one evening for a café order.', source: 'transcript', used_count: 1, created_at: '2026-11-21T10:00:00Z' },
  { id: 'c', kind: 'opinion', text: 'Blue glaze never sells at markets.', source: 'asked', used_count: 0, created_at: '2026-12-09T10:00:00Z' },
]
const mocks = vi.hoisted(() => ({
  setHidden: vi.fn(async () => {}),
  addStory: vi.fn(async () => {}),
}))
vi.mock('@twinai/shared', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  listBrandVoices: async () => [{ id: 'v1', is_default: true }],
  loadPreScriptBrief: async () => ({ contentPillars: ['pottery markets'] }),
}))
vi.mock('../lib/creatorAnswers', () => ({ markQuestionAnswered: vi.fn(async () => true) }))
vi.mock('../lib/herMemoryScreen', async (orig) => {
  const real = await orig<typeof import('../lib/herMemoryScreen')>()
  return {
    ...real,
    loadMemoryView: async () => ({
      memory: readHerMemory({ knowledge: rows }),
      items: rows.map((r) => ({ id: r.id, kind: r.kind, text: r.text, source: r.source, sourceUrl: null, createdAt: r.created_at, used: r.used_count, hidden: false, confirmed: false })),
    }),
    setMemoryHidden: mocks.setHidden,
    addStory: mocks.addStory,
  }
})
import HerMemory from './HerMemory'

afterEach(() => { cleanup(); vi.clearAllMocks() })
const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><HerMemory /></MemoryRouter>)

describe('What Twin knows', () => {
  it('shows her stories with used / not used, and the running-low link', async () => {
    at('/brain/knows')
    expect(await screen.findByText('What Twin knows')).toBeTruthy()
    expect(screen.getByText('1 story not used yet')).toBeTruthy()
    expect(screen.getByText('Not used yet')).toBeTruthy()
    expect(screen.getByText('Used in 1 script')).toBeTruthy()
    expect(screen.getByTestId('running-low')).toBeTruthy()
  })
  it('opens one story and hides it from scripts', async () => {
    at('/brain/knows')
    fireEvent.click(await screen.findByText(/The first market day/))
    fireEvent.click(screen.getByRole('button', { name: 'Don’t use in scripts' }))
    await waitFor(() => expect(mocks.setHidden).toHaveBeenCalledWith('a', true))
  })
  it('running low asks one story question and saves the answer as a story she told', async () => {
    at('/brain/knows?ask=1')
    expect(await screen.findByTestId('story-ask')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'At my second market a woman bought six mugs for her sisters.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save to my stories' }))
    await waitFor(() => expect(mocks.addStory).toHaveBeenCalledWith('v1', expect.any(String), expect.stringMatching(/^asked:mn:fo:story:/)))
  })
})
