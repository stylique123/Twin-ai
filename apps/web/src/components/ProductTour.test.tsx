// @vitest-environment jsdom
// The welcome tour: shows once, Skip and Done both mark it seen, Esc closes it,
// and a failing "seen" write never breaks the page.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const auth = vi.hoisted(() => ({ profile: { onboarded: true, tour_seen_at: null as string | null, display_name: 'Maya Lin' } }))
const api = vi.hoisted(() => ({ markTourSeen: vi.fn(async () => {}), listGenerations: vi.fn(async () => [{ id: 'g1' }]) }))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ session: { user: { id: 'u1' } }, profile: auth.profile }),
}))
vi.mock('../lib/api', () => api)

import { ProductTour } from './ProductTour'

async function mount(path = '/dashboard') {
  const r = render(<MemoryRouter initialEntries={[path]}><button>before</button><ProductTour /></MemoryRouter>)
  await act(async () => { await Promise.resolve() })
  return r
}

beforeEach(() => {
  auth.profile = { onboarded: true, tour_seen_at: null, display_name: 'Maya Lin' }
  api.markTourSeen.mockReset().mockImplementation(async () => {})
})
afterEach(() => cleanup())

describe('welcome tour', () => {
  it('shows once on first arrival at Home, with the board words', async () => {
    await mount()
    expect(screen.getByRole('dialog', { name: 'Welcome, Maya' })).toBeTruthy()
    expect(screen.getByText('Show me around')).toBeTruthy()
  })

  it('does not show once seen, before onboarding, or off Home', async () => {
    auth.profile = { onboarded: true, tour_seen_at: '2026-01-01', display_name: null as unknown as string }
    await mount(); expect(screen.queryByRole('dialog')).toBeNull(); cleanup()
    auth.profile = { onboarded: false, tour_seen_at: null, display_name: 'x' }
    await mount(); expect(screen.queryByRole('dialog')).toBeNull(); cleanup()
    auth.profile = { onboarded: true, tour_seen_at: null, display_name: 'x' }
    await mount('/settings'); expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('walks five stops; Next, Finish, then Done marks it seen and closes', async () => {
    await mount()
    fireEvent.click(screen.getByText('Show me around'))
    for (let i = 1; i <= 5; i++) {
      expect(screen.getByText(`${i} of 5`)).toBeTruthy()
      expect(screen.getByText('Skip tour')).toBeTruthy()
      fireEvent.click(screen.getByText(i === 5 ? 'Finish' : 'Next'))
    }
    expect(screen.getByText('You’re set')).toBeTruthy()
    expect(screen.getByText('Open my first script').getAttribute('href')).toBe('/result/g1')
    fireEvent.click(screen.getByText('Done'))
    expect(api.markTourSeen).toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Skip marks it seen from any stop', async () => {
    await mount()
    fireEvent.click(screen.getByText('Show me around'))
    fireEvent.click(screen.getByText('Next'))
    fireEvent.click(screen.getByText('Skip tour'))
    expect(api.markTourSeen).toHaveBeenCalledTimes(1)
    expect(screen.getByText('You’re set')).toBeTruthy()
  })

  it('Skip on the welcome card marks it seen too', async () => {
    await mount()
    fireEvent.click(screen.getByText('Skip, I’ll explore'))
    expect(api.markTourSeen).toHaveBeenCalledTimes(1)
  })

  it('Esc closes it, marks it seen, and returns focus', async () => {
    const before = document.createElement('button'); document.body.appendChild(before); before.focus()
    await mount()
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.markTourSeen).toHaveBeenCalled()
    expect(document.activeElement).toBe(before)
    before.remove()
  })

  it('traps Tab inside the card', async () => {
    await mount()
    const btns = screen.getByRole('dialog').querySelectorAll('button')
    ;(btns[btns.length - 1] as HTMLElement).focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(btns[0])
  })

  it('a storage failure (throw or reject) does not break the page', async () => {
    api.markTourSeen.mockImplementation(() => { throw new Error('storage off') })
    await mount()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByText('before')).toBeTruthy()
    cleanup()
    api.markTourSeen.mockImplementation(async () => { throw new Error('db down') })
    await mount()
    fireEvent.click(screen.getByText('Skip, I’ll explore'))
    fireEvent.click(screen.getByText('Done'))
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('before')).toBeTruthy()
  })

  it('leaves out the first-script stop when the creator has no script', async () => {
    api.listGenerations.mockImplementationOnce(async () => [])
    await mount()
    fireEvent.click(screen.getByText('Show me around'))
    expect(screen.getByText('1 of 4')).toBeTruthy()
    expect(screen.queryByText('Your first script is ready')).toBeNull()
  })
})
