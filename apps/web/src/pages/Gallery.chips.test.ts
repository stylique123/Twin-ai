import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const GALLERY = readFileSync(join(import.meta.dirname, 'Gallery.tsx'), 'utf8')
const POST = readFileSync(join(import.meta.dirname, 'Post.tsx'), 'utf8')

describe('Gallery: one niche, "What the video does" chips', () => {
  it('has the chips mapped from the deep read, and no old filters', () => {
    expect(GALLERY).toMatch(/What the video does/)
    expect(GALLERY).toMatch(/educate: 'teaches', authority: 'teaches'/)
    expect(GALLERY).toMatch(/kindCounts\[k\.id\] > 0/)
    expect(GALLERY).not.toMatch(/Kind of video|formatFilter|Close niches|setTab/)
  })
})

describe('Post: two paths', () => {
  it('connected posts now or schedules, and can change or cancel', () => {
    expect(POST).toMatch(/Post now/)
    expect(POST).toMatch(/movePosts/)
    expect(POST).toMatch(/Cancel post/)
  })
  it('not connected: I posted it myself, views only from a check row', () => {
    expect(POST).toMatch(/I posted it myself/)
    expect(POST).toMatch(/listPostViewChecks/)
    expect(POST).toMatch(/c\.views !== null/)
  })
})
