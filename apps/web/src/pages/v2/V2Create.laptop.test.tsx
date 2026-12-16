// @vitest-environment jsdom
// LAPTOP Create (>= 1024px): one centred card, a tab row of the four starts,
// numbered required steps, a summary bar. (Phone: see V2Create.test.tsx.)
// was: The one Create for every account: Start (four tiles, each its own full screen:
// source, "Attach a product", length) → Goal (its own screen). One goal list,
// product required for Sell / Get leads, review-only hidden, lengths 30/60/90
// (+ "Same as theirs" for a link). A 5-step strip on every screen. Fictional fixtures only.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ profile: { id: 'u-test', credits: 1000 }, refreshProfile: async () => {}, session: null }),
}))
vi.mock('../../lib/entryDoors', () => ({ recordEntryDoor: async () => {} }))
const row = (id: string, name: string, relationship: string, offer: string | null = null) => ({ id, name, relationship, offer, archivedAt: null, brandId: null })
vi.mock('../../lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  listGenerations: async () => [],
  loadBrands: async () => [{ id: 'b1', name: 'Small Batch Co', confirmed: true }],
  loadProductEntities: async () => [
    row('p1', 'House Blend Beans', 'OWN_PRODUCT', '$18 a bag'),
    row('p2', 'Partner Grinder', 'AFFILIATE'),
    row('p3', 'Borrowed Kettle', 'REVIEW_ONLY'),
  ],
}))

const ideaCalls: string[] = []
vi.mock('../../lib/creatorIdeas', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  loadOpenIdeas: async () => [
    { id: 'i1', title: 'The mistake every roaster makes once', premise: 'A light story about a scorched first batch.', why: 'Everyone has burnt something.', goal: 'community', mode: 'entertain', product_id: null },
    { id: 'i2', title: 'What makes House Blend taste sweet', premise: 'A close look at the roast.', why: null, goal: 'sales', mode: 'sell', product_id: 'p1' },
  ],
  markIdeaUsed: async (id: string) => { ideaCalls.push(`used:${id}`) },
  dismissIdea: async (id: string) => { ideaCalls.push(`hide:${id}`) },
}))

import V2Create from './V2Create'

let landed: unknown = null
function Landed() { landed = useLocation().state; return <p>flow</p> }
const mount = (path = '/v2') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/v2" element={<V2Create />} />
      <Route path="/v2/building" element={<Landed />} />
      <Route path="/gallery" element={<p>gallery</p>} />
    </Routes>
  </MemoryRouter>,
)
afterEach(() => { cleanup(); landed = null; ideaCalls.length = 0 })


import { beforeEach } from 'vitest'
beforeEach(() => {
  localStorage.clear()
  window.matchMedia = ((q: string) => ({ matches: q.includes('1024'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as never
})

describe('Laptop Create', () => {
  it('is one card: four tabs, numbered steps, and "My own idea" selected', () => {
    mount()
    expect(screen.getByTestId('create-laptop')).toBeTruthy()
    const tabs = within(screen.getByTestId('create-starts')).getAllByRole('tab').map((t) => t.textContent)
    expect(tabs).toEqual(['A video I liked', 'My own idea', 'Brand or product', 'A style from my niche'])
    expect(screen.getByRole('tab', { name: 'My own idea' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('What’s it for?')).toBeTruthy()
    expect(screen.getByText('How long?')).toBeTruthy()
    expect(screen.getByTestId('still-needed').textContent).toContain('your idea')
  })

  it('an idea, a goal and a length go straight to the flow, and are remembered', async () => {
    mount()
    fireEvent.change(screen.getByTestId('idea-box'), { target: { value: 'Why I roast my coffee on Mondays' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Teach' }))
    fireEvent.click(screen.getByRole('radio', { name: '30s' }))
    fireEvent.click(screen.getByTestId('create-continue'))
    await screen.findByText('flow')
    expect(landed).toEqual({ setup: { start: 'idea', reference_note: 'Why I roast my coffee on Mondays', selected_product_id: null, goal: 'teach', target_seconds: 30 } })
    expect(JSON.parse(localStorage.getItem('twinai_create_last') ?? '{}')).toEqual({ start: 'idea', goalId: 'teach', len: 30 })
  })

  it('"Use my last choices" fills the start, the goal and the length', () => {
    localStorage.setItem('twinai_create_last', JSON.stringify({ start: 'product', goalId: 'sell', len: 60 }))
    mount()
    fireEvent.click(screen.getByTestId('use-last'))
    expect(screen.getByRole('tab', { name: 'Brand or product' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('radio', { name: 'Sell' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radio', { name: '60s' }).getAttribute('aria-checked')).toBe('true')
  })

  it('Brand or product shows the picker as step 1, and Sell needs one', async () => {
    mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Brand or product' }))
    expect(screen.getByText('What’s it about?')).toBeTruthy()
    await within(screen.getByTestId('product-list')).findByText('House Blend Beans')
    expect(screen.getByTestId('still-needed').textContent).toContain('a product')
  })
})
