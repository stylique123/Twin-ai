// @vitest-environment jsdom
// 12 Dec (#1555 browser test): at 390x844 the phone tab bar covered Create's
// Continue. A focused step now hides the tab bar while it is open.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ profile: { id: 'u', credits: 10 }, signOut: async () => {} }) }))
vi.mock('../lib/api', () => ({ logEvent: async () => {}, logSessionEvent: async () => {}, listBrandVoices: async () => [] }))
vi.mock('./BrandSwitcher', () => ({ BrandSwitcher: () => null }))
vi.mock('./BrandReminder', () => ({ BrandReminder: () => null }))
vi.mock('./NotificationBell', () => ({ NotificationBell: () => null }))

import { AppShell } from './AppShell'
import { useHideTabBar } from './tabBar'

function Step({ focused }: { focused: boolean }) { useHideTabBar(focused); return <p>step</p> }
const mount = (focused: boolean) => render(<MemoryRouter initialEntries={['/v2']}><AppShell><Step focused={focused} /></AppShell></MemoryRouter>)
afterEach(cleanup)

describe('the phone tab bar never covers a step’s own button', () => {
  it('shows on an ordinary page', () => {
    mount(false)
    expect(screen.getAllByRole('navigation', { name: 'Main' }).length).toBeGreaterThan(0)
  })
  it('hides while a focused step is open', () => {
    mount(true)
    expect(screen.queryAllByRole('navigation', { name: 'Main' }).filter((n) => n.className.includes('bottom-0'))).toHaveLength(0)
  })
  it('Create hides it once a start is picked', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const src = readFileSync(join(__dirname, '..', 'pages', 'v2', 'V2Create.tsx'), 'utf8')
    expect(src).toMatch(/useHideTabBar\(start !== null && !laptop\)/)
  })
})
