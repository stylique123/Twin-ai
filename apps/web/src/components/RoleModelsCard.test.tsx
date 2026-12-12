// @vitest-environment jsdom
//
// "CREATORS YOU WANT TO BE LIKE" (Idol, owner pick 3a). Three ways it could lie:
//   1. A name she saved shows nothing because the worker table isn't on prod yet.
//   2. Remove leaves [] in the brief (spec: delete the key, never []).
//   3. Add shows when she already has 2.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  loadPreScriptBrief: vi.fn(async (_id: string) => ({}) as Record<string, unknown>),
  loadRoleModelReads: vi.fn(async (_id: string) => [] as unknown[]),
  saveRoleModels: vi.fn(async (_id: string, list: string[]) => list),
}))
vi.mock('@twinai/shared', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  loadPreScriptBrief: mocks.loadPreScriptBrief,
  loadRoleModelReads: mocks.loadRoleModelReads,
  saveRoleModels: mocks.saveRoleModels,
}))
import { RoleModelsCard } from './RoleModelsCard'

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('RoleModelsCard', () => {
  it('shows a saved name as "Reading…" when no worker row exists', async () => {
    mocks.loadPreScriptBrief.mockResolvedValueOnce({ roleModels: ['@samroasts'] })
    render(<RoleModelsCard voiceId="v1" />)
    expect(await screen.findByText("Reading @samroasts's best videos… (a few minutes)")).toBeTruthy()
  })

  it('shows "Learning from @x" with the far-niche note when ready', async () => {
    mocks.loadPreScriptBrief.mockResolvedValueOnce({ roleModels: ['@samroasts'] })
    mocks.loadRoleModelReads.mockResolvedValueOnce([{ raw: '@samroasts', handle: 'samroasts', status: 'ready', match: 'far', summary: 'fast hooks, story first' }])
    render(<RoleModelsCard voiceId="v1" />)
    expect(await screen.findByText('Learning from @samroasts')).toBeTruthy()
    expect(screen.getByText('fast hooks, story first')).toBeTruthy()
    expect(screen.getByText('Different niche, so Twin only copies their pace and look.')).toBeTruthy()
  })

  it('remove saves the list without it (an empty list deletes the key server-side)', async () => {
    mocks.loadPreScriptBrief.mockResolvedValueOnce({ roleModels: ['@samroasts'] })
    render(<RoleModelsCard voiceId="v1" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove @samroasts' }))
    await waitFor(() => expect(mocks.saveRoleModels).toHaveBeenCalledWith('v1', []))
    expect(await screen.findByText('Add a creator')).toBeTruthy()
  })

  it('adds through the shared field, and hides Add at 2', async () => {
    mocks.loadPreScriptBrief.mockResolvedValueOnce({ roleModels: ['@a'] })
    render(<RoleModelsCard voiceId="v1" />)
    fireEvent.change(await screen.findByLabelText('Creator you want to be like 2'), { target: { value: '@b' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(mocks.saveRoleModels).toHaveBeenCalledWith('v1', ['@a', '@b']))
    await waitFor(() => expect(screen.queryByLabelText(/Creator you want to be like/)).toBeNull())
  })
})
