// @vitest-environment jsdom
//
// Owner, 2026-12-09: "Hide review-only products from the picker, since the
// server rejects them." A REVIEW_ONLY product is never offered as a subject;
// a normal product and a brand still are. Fictional fixtures only.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ profile: { id: 'u-test', credits: 9 }, refreshProfile: async () => {}, session: null }),
}))
vi.mock('../../lib/supabase', () => ({ supabase: {
  auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
} }))
const row = (id: string, name: string, relationship: string) => ({ id, name, relationship, archivedAt: null, brandId: null })
vi.mock('../../lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  listGenerations: async () => [],
  listGalleryItems: async () => [],
  loadBrands: async () => [{ id: 'b1', name: 'Small Batch Co', confirmed: true }],
  loadProductEntities: async () => [
    row('p1', 'House Blend Beans', 'OWN_PRODUCT'),
    row('p2', 'Partner Grinder', 'AFFILIATE'),
    row('p3', 'Borrowed Kettle', 'REVIEW_ONLY'),
  ],
}))

import V2Create from './V2Create'

afterEach(() => cleanup())

describe('the product picker', () => {
  it('does not offer a REVIEW_ONLY product, and still offers normal ones and the brand', async () => {
    render(<MemoryRouter><V2Create /></MemoryRouter>)
    const doors = await screen.findByRole('radiogroup', { name: 'What are you starting from?' })
    fireEvent.click(within(doors).getByRole('radio', { name: 'I need to talk about something I sell' }))
    const picker = await screen.findByRole('radiogroup', { name: 'Which one is this video about?' })
    await within(picker).findByText('House Blend Beans')
    expect(within(picker).getByText('Partner Grinder')).toBeTruthy()
    expect(within(picker).getByText('Small Batch Co')).toBeTruthy()
    expect(within(picker).queryByText('Borrowed Kettle')).toBeNull()
  })
})
