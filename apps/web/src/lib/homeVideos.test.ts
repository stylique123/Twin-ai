import { describe, it, expect } from 'vitest'
import { pipelineCounts, renewLabel, videoWord } from './homeVideos'
import type { Generation } from './types'

const gen = (id: string, o: Partial<Generation> = {}) => ({ id, ...o }) as Generation

describe('Home video words', () => {
  it('says Not recorded, Recorded, Edited or Posted from the video’s own record', () => {
    const finished = new Map([['e', { } as never]])
    const posted = new Set<string | null>(['p'])
    expect(videoWord(gen('a'), new Map(), posted, true)).toBe('Not recorded')
    expect(videoWord(gen('b', { take_path: 't.mp4' }), new Map(), posted, true)).toBe('Recorded')
    expect(videoWord(gen('e'), finished, posted, true)).toBe('Edited')
    expect(videoWord(gen('p'), new Map(), posted, true)).toBe('Posted')
  })
  it('counts Filmed over every video that has a take', () => {
    expect(pipelineCounts(['Not recorded', 'Recorded', 'Edited', 'Posted'])).toEqual({ written: 4, filmed: 3, edited: 2, posted: 1 })
  })
  it('shows a renew day only when there is a future one', () => {
    const now = new Date('2026-12-16T00:00:00Z')
    expect(renewLabel('2027-01-12T00:00:00Z', now)).toBe('Renews 12 Jan')
    expect(renewLabel('2026-12-01T00:00:00Z', now)).toBeNull()
    expect(renewLabel(null, now)).toBeNull()
  })
})
