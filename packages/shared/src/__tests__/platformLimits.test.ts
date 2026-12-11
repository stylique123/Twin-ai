import { describe, it, expect } from 'vitest'
import { clipToBytes, postMediaProblem, POST_MEDIA_MAX_BYTES } from '../platformLimits'

describe('platformLimits', () => {
  it('clips by UTF-8 bytes without splitting a character', () => {
    expect(clipToBytes('abc', 5)).toBe('abc')
    expect(clipToBytes('ab😀', 5)).toBe('ab')
    expect(new TextEncoder().encode(clipToBytes('😀'.repeat(2000), 5000)).length).toBeLessThanOrEqual(5000)
  })
  it('refuses what the post-media bucket refuses, before the upload starts', () => {
    expect(postMediaProblem({ type: 'video/mp4', size: 10 })).toBeNull()
    expect(postMediaProblem({ type: 'video/x-m4v', size: 10 })).toMatch(/MP4, MOV or WebM/)
    expect(postMediaProblem({ type: 'video/mp4', size: POST_MEDIA_MAX_BYTES + 1 })).toMatch(/500 MB/)
  })
})
