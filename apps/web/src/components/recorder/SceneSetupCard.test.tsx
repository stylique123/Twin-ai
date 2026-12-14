// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import type { SceneSetup } from '@twinai/shared'
import { FullSetup, SetupChanges, setupRows } from './SceneSetupCard'

afterEach(() => cleanup())
const base: SceneSetup = {
  place: 'Sit at a table near a window', behind_you: 'A plain wall about 1 m behind you', light: 'Face the window',
  phone: 'Eye level, an arm’s length away', in_frame: null, wear: 'One solid colour', camera: 'front',
  same_as_last: false, changes: [], why: 'Most top videos in your niche are filmed seated.',
}

describe('Set up this scene', () => {
  it('scene 1 shows the whole set-up, and skips what is empty', () => {
    render(<FullSetup setup={base} />)
    const t = screen.getByTestId('setup-full').textContent ?? ''
    for (const w of ['Where', 'Behind you', 'Light', 'Phone', 'Wear', 'Front camera', 'filmed seated']) expect(t).toContain(w)
    expect(t).not.toContain('In frame')
    expect(setupRows({ ...base, in_frame: 'Your Harbor Fog Scarf in your hands' }).map((r) => r[0])).toContain('In frame')
  })
  it('a later scene shows only what changes, and the rest on tap', () => {
    render(<SetupChanges setup={{ ...base, changes: ['Stand up and hold the scarf to the camera'] }} />)
    expect(screen.getByTestId('setup-changes').textContent).toContain('Stand up and hold the scarf')
    expect(screen.queryByTestId('setup-full')).toBeNull()
    fireEvent.click(screen.getByTestId('setup-see-full'))
    expect(screen.getByTestId('setup-full')).toBeTruthy()
  })
  it('nothing changes: "Same set-up"', () => {
    render(<SetupChanges setup={{ ...base, same_as_last: true }} />)
    expect(screen.getByTestId('setup-changes').textContent).toContain('Same set-up')
  })
})
