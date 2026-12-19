import { describe, expect, it, vi } from 'vitest'
vi.mock('../env.js', () => ({ env: { apifyProxyPassword: '' } }))

describe('YouTube captions retry through the proxy only on an IP block', () => {
  it('recognises the blocks seen on prod, not a missing-captions answer', async () => {
    const { ipBlocked } = await import('../media.js')
    expect(ipBlocked('python3 exited 1: RequestBlocked: Could not retrieve a transcript')).toBe(true)
    expect(ipBlocked('python3 exited 1: IpBlocked: ')).toBe(true)
    expect(ipBlocked("yt-dlp exited 1: Sign in to confirm you’re not a bot")).toBe(true)
    expect(ipBlocked('python3 exited 2: NO_CAPTIONS')).toBe(false)
    expect(ipBlocked('python3 exited 1: TranscriptsDisabled: ')).toBe(false)
  })
})
