// @vitest-environment jsdom
// The Upload screen's "too big" and "wrong type" states use the limits the
// server enforces (source-asset edge + editor_create_source_asset), and neither
// state sends a byte.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { SOURCE_MAX_BYTES } from '@twinai/shared'

const upload = vi.fn()
vi.mock('../../lib/api', () => ({
  uploadSourceRecording: (...a: unknown[]) => upload(...a),
  newRecordingAttemptId: () => 'attempt-1',
}))
vi.mock('../../lib/savedTake', () => ({ saveTakePointer: vi.fn() }))

import UploadClip, { checkClip, LIMIT_LABEL } from './UploadClip'

function fileOf(name: string, type: string, size: number): File {
  const f = new File(['x'], name, { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}

function pick(f: File) {
  fireEvent.change(screen.getByTestId('upl-input'), { target: { files: [f] } })
}

beforeEach(() => { upload.mockReset() })
afterEach(cleanup)

describe('checkClip — the server’s own limits', () => {
  it('the limit is the server’s 600 MiB', () => {
    expect(SOURCE_MAX_BYTES).toBe(629145600)
    expect(LIMIT_LABEL).toBe('600 MB')
  })
  it('accepts mp4, mov and webm up to the limit', () => {
    expect(checkClip({ name: 'a.mp4', type: 'video/mp4', size: SOURCE_MAX_BYTES })).toEqual({ ok: true, contentType: 'video/mp4' })
    expect(checkClip({ name: 'a.mov', type: 'video/quicktime', size: 10 }).ok).toBe(true)
    expect(checkClip({ name: 'a.webm', type: 'video/webm', size: 10 }).ok).toBe(true)
    // a .mov handed over with no MIME type maps to the type the server accepts
    expect(checkClip({ name: 'a.mov', type: '', size: 10 })).toEqual({ ok: true, contentType: 'video/quicktime' })
  })
  it('refuses one byte over the limit', () => {
    expect(checkClip({ name: 'a.mp4', type: 'video/mp4', size: SOURCE_MAX_BYTES + 1 })).toEqual({ ok: false, kind: 'big', size: SOURCE_MAX_BYTES + 1 })
  })
  it('refuses a video type the server does not take', () => {
    expect(checkClip({ name: 'a.avi', type: 'video/x-msvideo', size: 10 })).toEqual({ ok: false, kind: 'type', ext: 'avi' })
    expect(checkClip({ name: 'a.mkv', type: 'video/x-matroska', size: 10 })).toMatchObject({ ok: false, kind: 'type' })
  })
})

describe('UploadClip screen', () => {
  const renderIt = () => render(<MemoryRouter><UploadClip genId="g1" onBack={() => {}} /></MemoryRouter>)

  it('shows the empty drop zone with the real limit', () => {
    renderIt()
    expect(screen.getAllByText(/MP4, MOV or WebM · up to 600 MB/).length).toBeGreaterThan(0)
  })

  it('too big: names the size and the limit, and uploads nothing', () => {
    renderIt()
    pick(fileOf('cart.mov', 'video/quicktime', Math.round(1.2 * 1024 ** 3)))
    expect(screen.getByRole('alert').textContent).toBe('That clip is 1.2 GB. The limit is 600 MB. Try exporting at 1080p.')
    expect(upload).not.toHaveBeenCalled()
  })

  it('wrong type: names the extension, and uploads nothing', () => {
    renderIt()
    pick(fileOf('cart.avi', 'video/x-msvideo', 1000))
    expect(screen.getByRole('alert').textContent).toBe('That’s an .avi file. Use MP4, MOV or WebM.')
    expect(upload).not.toHaveBeenCalled()
  })

  it('a good clip uploads and lands on the saved state', async () => {
    upload.mockImplementation(async (_g, _a, _f, onP: (n: number) => void) => { onP(1); return { path: 'p', assetId: 'a1' } })
    renderIt()
    pick(fileOf('take3.mov', 'video/quicktime', 5 * 1024 * 1024))
    await waitFor(() => expect(screen.getByText('Saved to your library')).toBeTruthy())
    expect(upload).toHaveBeenCalledTimes(1)
    expect(upload.mock.calls[0][2]).toMatchObject({ contentType: 'video/quicktime', sizeBytes: 5 * 1024 * 1024 })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
