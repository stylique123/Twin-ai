import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkPostLink } from './postLink'

describe('checkPostLink', () => {
  it('an empty box is fine and saves no link', () => {
    expect(checkPostLink('', 'tiktok')).toEqual({ ok: true, url: null })
    expect(checkPostLink('   ', 'youtube')).toEqual({ ok: true, url: null })
  })

  it('accepts one post on the platform she marked', () => {
    expect(checkPostLink('https://www.tiktok.com/@maria.k/video/7301234567890123456', 'tiktok'))
      .toEqual({ ok: true, url: 'https://www.tiktok.com/@maria.k/video/7301234567890123456' })
    // A short share link names no video, so the view checks could never match it (one rule with I posted it).
    expect(checkPostLink('https://vm.tiktok.com/ZMabc123/', 'tiktok').ok).toBe(false)
    expect(checkPostLink('https://www.instagram.com/reel/C1a2B3c4D5e/?igsh=xyz', 'instagram').ok).toBe(true)
    expect(checkPostLink('https://youtube.com/shorts/abcDEF12345', 'youtube').ok).toBe(true)
    expect(checkPostLink('https://www.youtube.com/watch?v=abcDEF12345', 'youtube').ok).toBe(true)
    expect(checkPostLink('https://youtu.be/abcDEF12345', 'youtube').ok).toBe(true)
    expect(checkPostLink('https://www.linkedin.com/feed/update/urn:li:activity:7123/', 'linkedin').ok).toBe(true)
  })

  it('adds https to a pasted link without it, and drops the #fragment', () => {
    expect(checkPostLink('youtube.com/shorts/abcDEF12345#t=3', 'youtube'))
      .toEqual({ ok: true, url: 'https://youtube.com/shorts/abcDEF12345' })
  })

  it('refuses a link from another platform', () => {
    const r = checkPostLink('https://youtube.com/shorts/abcDEF12345', 'tiktok')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('YouTube link')
  })

  it('refuses a profile or home page, which names no single post', () => {
    expect(checkPostLink('https://www.tiktok.com/@maria.k', 'tiktok').ok).toBe(false)
    expect(checkPostLink('https://www.instagram.com/maria.k/', 'instagram').ok).toBe(false)
    expect(checkPostLink('https://www.youtube.com/', 'youtube').ok).toBe(false)
  })

  it('refuses look-alike hosts and non-links', () => {
    expect(checkPostLink('https://nottiktok.com/@a/video/123', 'tiktok').ok).toBe(false)
    expect(checkPostLink('https://evil.example.com/?u=tiktok.com/@a/video/123', 'tiktok').ok).toBe(false)
    expect(checkPostLink('not a link at all', 'tiktok').ok).toBe(false)
    expect(checkPostLink('javascript:alert(1)', 'tiktok').ok).toBe(false)
  })
})

describe('the Post screen saves the link', () => {
  const POST = readFileSync(join(import.meta.dirname, '..', 'pages', 'Post.tsx'), 'utf8')
  it('checks the link before marking posted, and passes it as externalUrl', () => {
    expect(POST).toMatch(/const link = checkPostLink\(postLink, manPlat\)/)
    expect(POST).toMatch(/if \(!link\.ok\) \{ setLinkErr\(link\.reason\); return \}/)
    expect(POST).toMatch(/markPosted\(\{ generationId: id, platform: manPlat, caption: captionValue, externalUrl: link\.url \?\? undefined \}\)/)
  })
})
