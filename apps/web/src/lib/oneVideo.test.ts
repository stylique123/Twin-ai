import { describe, it, expect, vi } from 'vitest'
vi.mock('./api', () => ({ editProducedVideo: (p: { status: string; output_asset_id: string | null } | null) => !!p && p.status === 'completed' && !!p.output_asset_id }))
import { editReplacesTake } from './oneVideo'

describe('editReplacesTake', () => {
  const done = { status: 'completed', output_asset_id: 'a1' } as never
  it('replaces the take only when the edit has a playable video', () => {
    expect(editReplacesTake(done, { videoUrl: 'https://x/v.mp4' })).toBe(true)
    expect(editReplacesTake(done, null)).toBe(false) // still signing: keep showing the take
    expect(editReplacesTake({ status: 'running', output_asset_id: null } as never, { videoUrl: 'u' })).toBe(false)
    expect(editReplacesTake(null, { videoUrl: 'u' })).toBe(false)
  })
})
