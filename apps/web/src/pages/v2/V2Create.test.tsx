// @vitest-environment jsdom
// The one Create for every account (owner, 10 Dec): Start → What should it do?
// One goal list, product required for Sell / Get leads, review-only hidden,
// lengths 30/60/90 (+ "Same as theirs" for a link). Fictional fixtures only.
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
afterEach(() => { cleanup(); landed = null })

describe('Start', () => {
  it('is four big buttons', () => {
    mount()
    const starts = screen.getByTestId('create-starts')
    expect(within(starts).getAllByRole('button').map((b) => b.querySelector('b')?.textContent))
      .toEqual(['My idea', 'A video I liked', 'Gallery', 'My product'])
  })
  it('Gallery opens the Gallery', () => {
    mount()
    fireEvent.click(screen.getByTestId('start-gallery'))
    expect(screen.getByText('gallery')).toBeTruthy()
  })
})

describe('What should it do?', () => {
  it('one list of six for every start', () => {
    mount()
    fireEvent.click(screen.getByTestId('start-idea'))
    const goals = within(screen.getByTestId('goal-list')).getAllByRole('radio').map((b) => b.textContent)
    expect(goals).toEqual(['Sell', 'Get leads', 'Teach', 'Tell my story', 'Start a conversation', 'Let Twin decide'])
  })

  it('an idea with Teach and 30s goes on, with no product', async () => {
    mount()
    fireEvent.click(screen.getByTestId('start-idea'))
    fireEvent.change(screen.getByTestId('idea-box'), { target: { value: 'Why I roast my coffee on Mondays' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Teach' }))
    fireEvent.click(screen.getByRole('radio', { name: '30s' }))
    fireEvent.click(screen.getByTestId('create-continue'))
    await screen.findByText('flow')
    expect(landed).toMatchObject({ setup: { start: 'idea', reference_note: 'Why I roast my coffee on Mondays', selected_product_id: null, goal: 'teach', target_seconds: 30 } })
  })

  it('Sell needs a product, and review-only products are never offered', async () => {
    mount()
    fireEvent.click(screen.getByTestId('start-idea'))
    fireEvent.change(screen.getByTestId('idea-box'), { target: { value: 'Why I roast my coffee on Mondays' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Sell' }))
    fireEvent.click(screen.getByRole('radio', { name: '60s' }))
    expect((screen.getByTestId('create-continue') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByTestId('still-needed').textContent).toContain('a product')
    expect(screen.getByTestId('product-need').textContent).toBe('Needed for Sell')
    fireEvent.click(screen.getByTestId('product-row'))
    const list = screen.getByTestId('product-list')
    await within(list).findByText('House Blend Beans')
    expect(within(list).queryByText('Borrowed Kettle')).toBeNull()
    expect(within(list).getByText('Partner Grinder')).toBeTruthy()
    expect(within(list).getByText('Small Batch Co')).toBeTruthy()
    fireEvent.click(screen.getByTestId('product-p1'))
    fireEvent.click(screen.getByTestId('create-continue'))
    await screen.findByText('flow')
    expect((landed as { setup: { selected_product_id: string; goal: string } }).setup).toMatchObject({ selected_product_id: 'p1', goal: 'sell' })
  })

  it('My product pre-selects Sell and requires the product', async () => {
    mount()
    fireEvent.click(screen.getByTestId('start-product'))
    expect(screen.getByRole('radio', { name: 'Sell' }).getAttribute('aria-checked')).toBe('true')
    // Nothing picked yet: the product sheet opens straight away.
    expect(screen.getByRole('dialog', { name: 'Which product?' })).toBeTruthy()
    expect(screen.getByTestId('product-need').textContent).toBe('Needed')
  })

  it('a link start offers "Same as theirs" and sends the link', async () => {
    mount()
    fireEvent.click(screen.getByTestId('start-video'))
    fireEvent.change(screen.getByTestId('link-box'), { target: { value: 'https://youtube.com/shorts/abcDEF12345' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Let Twin decide' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Same as theirs' }))
    fireEvent.click(screen.getByTestId('create-continue'))
    await screen.findByText('flow')
    expect(landed).toMatchObject({ setup: { start: 'reference', reference_url: 'https://youtube.com/shorts/abcDEF12345', selected_product_id: null, goal: 'decide', target_seconds: 'same' } })
  })

  it('an idea start has no "Same as theirs"', () => {
    mount()
    fireEvent.click(screen.getByTestId('start-idea'))
    expect(screen.queryByRole('radio', { name: 'Same as theirs' })).toBeNull()
  })

  it('a Gallery link arrives as the gallery start', async () => {
    mount('/v2?ref=' + encodeURIComponent('https://youtube.com/shorts/abcDEF12345') + '&from=gallery')
    expect(screen.getByTestId('start-summary').textContent).toContain('https://youtube.com/shorts/abcDEF12345')
    fireEvent.click(screen.getByRole('radio', { name: 'Teach' }))
    fireEvent.click(screen.getByRole('radio', { name: '90s' }))
    fireEvent.click(screen.getByTestId('create-continue'))
    await screen.findByText('flow')
    expect((landed as { setup: { start: string } }).setup.start).toBe('gallery')
  })

  it('a Library card opens My product with that product picked', async () => {
    mount('/v2?product=p1')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('radio', { name: 'Sell' }).getAttribute('aria-checked')).toBe('true')
    await within(screen.getByTestId('product-row')).findByText('House Blend Beans')
  })

  it('an idea start opens the idea sheet first, and Edit opens it again', () => {
    mount()
    fireEvent.click(screen.getByTestId('start-idea'))
    expect(screen.getByRole('dialog', { name: 'Your idea' })).toBeTruthy()
    fireEvent.change(screen.getByTestId('idea-box'), { target: { value: 'Why I roast my coffee on Mondays' } })
    fireEvent.click(screen.getByTestId('text-done'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('start-summary').textContent).toContain('Why I roast my coffee on Mondays')
    fireEvent.click(screen.getByTestId('edit-start'))
    expect(screen.getByRole('dialog', { name: 'Your idea' })).toBeTruthy()
  })
})
