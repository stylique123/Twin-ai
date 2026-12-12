// Security (follow-up to audit #8 / X1): the shape sweep read creator-typed product
// links with plain fetch and followed redirects anywhere, skipping safeFetch.
import { describe, it, expect, vi, afterEach } from 'vitest'

vi.mock('../db.js', () => ({ db: {} }))
vi.mock('../gemini.js', () => ({ geminiJson: vi.fn() }))

const { photoUrl, download } = await import('../nicheBrain/shapeSweep.js')

afterEach(() => { vi.unstubAllGlobals() })

describe('shape sweep reads only public https hosts', () => {
  it('never fetches an internal address the creator typed', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    expect(await photoUrl('https://169.254.169.254/latest/meta-data')).toBeNull()
    expect(await download('https://10.0.0.5/img.png')).toBeNull()
    expect(await photoUrl('http://93.184.216.34/p')).toBeNull()
    expect(f).not.toHaveBeenCalled()
  })

  it('does not follow a redirect to an internal address', async () => {
    const f = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/admin' } }))
    vi.stubGlobal('fetch', f)
    expect(await download('https://93.184.216.34/img.png')).toBeNull()
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('stops reading an image past 5 MB', async () => {
    const big = new Uint8Array(6 * 1024 * 1024)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(big, { status: 200, headers: { 'content-type': 'image/png' } })))
    expect(await download('https://93.184.216.34/big.png')).toBeNull()
  })

  it('still reads a normal public image', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/png' } })))
    expect(await download('https://93.184.216.34/ok.png')).toEqual({ mimeType: 'image/png', data: 'AQID' })
  })
})
