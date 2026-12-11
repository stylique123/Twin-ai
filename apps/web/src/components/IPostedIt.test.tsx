// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'

const calls: unknown[] = []
vi.mock('../lib/api', () => ({ markPosted: async (x: unknown) => { calls.push(x); return {} } }))
import IPostedIt from './IPostedIt'

afterEach(() => { cleanup(); calls.length = 0 })

describe('I posted it', () => {
  it('saves the full link through markPosted with the script id', async () => {
    const done = vi.fn()
    render(<IPostedIt generationId="g-1" onPosted={done} />)
    fireEvent.click(screen.getByTestId('i-posted-it'))
    const save = screen.getByTestId('post-link-save') as HTMLButtonElement
    expect(save.disabled).toBe(true)
    fireEvent.change(screen.getByTestId('post-link'), { target: { value: 'https://vm.tiktok.com/ZMabc/' } })
    expect(screen.getByRole('alert').textContent).toContain('short share link')
    expect(save.disabled).toBe(true)
    fireEvent.change(screen.getByTestId('post-link'), { target: { value: 'https://www.tiktok.com/@maya/video/7301234567890123456' } })
    expect(save.disabled).toBe(false)
    fireEvent.click(save)
    await waitFor(() => expect(done).toHaveBeenCalled())
    expect(calls).toEqual([{ generationId: 'g-1', platform: 'tiktok', externalUrl: 'https://www.tiktok.com/@maya/video/7301234567890123456' }])
  })
})

import { readPostedLink } from '../lib/postedLink'
describe('the posted link', () => {
  it('takes one video on each platform', () => {
    expect(readPostedLink('instagram.com/reel/C1aBcD2eF3g/')).toMatchObject({ ok: true, platform: 'instagram' })
    expect(readPostedLink('https://youtube.com/shorts/abcDEF12345')).toMatchObject({ ok: true, platform: 'youtube' })
    expect(readPostedLink('https://youtu.be/abcDEF12345')).toMatchObject({ ok: true, platform: 'youtube' })
  })
  it('refuses short links, profiles and other sites', () => {
    for (const bad of ['https://vm.tiktok.com/ZMabc/', 'vt.tiktok.com/ZS1/', 'https://www.tiktok.com/t/ZT1/', 'https://www.tiktok.com/@maya', 'https://example.com/v/1']) {
      expect(readPostedLink(bad).ok).toBe(false)
    }
    expect(readPostedLink('  ')).toEqual({ ok: false, reason: null })
  })
})
