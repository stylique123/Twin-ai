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

describe('Start', () => {
  it('is four big buttons', () => {
    mount()
    const starts = screen.getByTestId('create-starts')
    expect(within(starts).getAllByRole('button').map((b) => b.querySelector('b')?.textContent))
      .toEqual(['My idea', 'A video I liked', 'Pick from the Gallery', 'My product'])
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
    expect(landed).toEqual({ setup: { start: 'idea', reference_note: 'Why I roast my coffee on Mondays', selected_product_id: null, goal: 'teach', target_seconds: 30 } })
  })

  it('Sell needs a product, and review-only products are never offered', async () => {
    mount()
    fireEvent.click(screen.getByTestId('start-idea'))
    fireEvent.change(screen.getByTestId('idea-box'), { target: { value: 'Why I roast my coffee on Mondays' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Sell' }))
    fireEvent.click(screen.getByRole('radio', { name: '60s' }))
    expect((screen.getByTestId('create-continue') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByTestId('still-needed').textContent).toContain('a product')
    const list = screen.getByTestId('product-list')
    await within(list).findByText('House Blend Beans')
    expect(within(list).queryByText('Borrowed Kettle')).toBeNull()
    expect(within(list).getByText('Partner Grinder')).toBeTruthy()
    expect(within(list).getByText('Small Batch Co')).toBeTruthy()
    // Grouped by what it is (owner, 13 Dec): brands (whole or product by product), yours to sell, you promote.
    expect(within(list).getByText('Brands')).toBeTruthy()
    expect(within(list).getByText('Yours to sell')).toBeTruthy()
    expect(within(list).getByText('You promote')).toBeTruthy()
    expect(screen.getByTestId('product-p2').textContent).toContain('AFFILIATE')
    expect(screen.getByTestId('product-p1').textContent).toContain('PRODUCT')
    fireEvent.click(screen.getByTestId('product-p1'))
    fireEvent.click(screen.getByTestId('create-continue'))
    await screen.findByText('flow')
    expect((landed as { setup: { selected_product_id: string; goal: string } }).setup).toMatchObject({ selected_product_id: 'p1', goal: 'sell' })
  })

  it('My product pre-selects Sell and requires the product', async () => {
    mount()
    fireEvent.click(screen.getByTestId('start-product'))
    expect(screen.getByRole('radio', { name: 'Sell' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('Which product?')).toBeTruthy()
    expect(screen.getByText('Required')).toBeTruthy()
  })

  it('a link start offers "Same as theirs" and sends the link', async () => {
    mount()
    fireEvent.click(screen.getByTestId('start-video'))
    fireEvent.change(screen.getByTestId('link-box'), { target: { value: 'https://youtube.com/shorts/abcDEF12345' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Let Twin decide' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Same as theirs' }))
    fireEvent.click(screen.getByTestId('create-continue'))
    await screen.findByText('flow')
    expect(landed).toEqual({ setup: { start: 'reference', reference_url: 'https://youtube.com/shorts/abcDEF12345', selected_product_id: null, goal: 'decide', target_seconds: 'same' } })
  })

  it('an idea start has no "Same as theirs"', () => {
    mount()
    fireEvent.click(screen.getByTestId('start-idea'))
    expect(screen.queryByRole('radio', { name: 'Same as theirs' })).toBeNull()
  })

  it('a Gallery link arrives as the gallery start', async () => {
    mount('/v2?ref=' + encodeURIComponent('https://youtube.com/shorts/abcDEF12345') + '&from=gallery')
    expect((screen.getByTestId('link-box') as HTMLInputElement).value).toBe('https://youtube.com/shorts/abcDEF12345')
    fireEvent.click(screen.getByRole('radio', { name: 'Teach' }))
    fireEvent.click(screen.getByRole('radio', { name: '90s' }))
    fireEvent.click(screen.getByTestId('create-continue'))
    await screen.findByText('flow')
    expect((landed as { setup: { start: string } }).setup.start).toBe('gallery')
  })

  it('a Library card opens My product with that product picked', () => {
    mount('/v2?product=p1')
    expect(screen.getByText('Which product?')).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Sell' }).getAttribute('aria-checked')).toBe('true')
  })
})

describe('Ideas for her on the "My idea" start', () => {
  it('lists her open ideas; a tap fills the box and the goal, and the idea is marked used on Continue', async () => {
    mount()
    fireEvent.click(screen.getByTestId('start-idea'))
    fireEvent.click(await screen.findByTestId('idea-i1'))
    expect((screen.getByTestId('idea-box') as HTMLTextAreaElement).value).toBe('The mistake every roaster makes once. A light story about a scorched first batch.')
    expect(screen.getByRole('radio', { name: 'Start a conversation' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: '60s' }))
    fireEvent.click(screen.getByTestId('create-continue'))
    await screen.findByText('flow')
    expect((landed as { setup: { goal: string } }).setup.goal).toBe('conversation')
    expect(ideaCalls).toEqual(['used:i1'])
  })

  it('a product idea picks Sell and its product', async () => {
    mount()
    fireEvent.click(screen.getByTestId('start-idea'))
    await new Promise((r) => setTimeout(r, 0))
    fireEvent.click(await screen.findByTestId('idea-i2'))
    expect(screen.getByRole('radio', { name: 'Sell' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('product-p1').getAttribute('aria-checked')).toBe('true')
  })

  it('× hides an idea for good', async () => {
    mount()
    fireEvent.click(screen.getByTestId('start-idea'))
    fireEvent.click(await screen.findByTestId('idea-hide-i1'))
    expect(screen.queryByTestId('idea-i1')).toBeNull()
    expect(ideaCalls).toEqual(['hide:i1'])
  })

  it('other starts show no ideas', async () => {
    mount()
    fireEvent.click(screen.getByTestId('start-video'))
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.queryByTestId('ideas')).toBeNull()
  })
})
