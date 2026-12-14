// Owner, 13 Dec: her brand colours must actually show. A dark primary falls
// through to her OTHER colours before the preset, and emphasis always appears.
import { describe, it, expect } from 'vitest'
import { pickBrandCaptionHexes, hexToAssColour } from '../jobs/captionColours.js'
import { readComponentBrandColors } from '../jobs/editorCompileInput.js'

const BLACK = '&H00000000'

describe('her colours are tried before the preset', () => {
  it('a dark primary (prod 12 Dec: #2d3748) gives way to her legible secondary', () => {
    const r = pickBrandCaptionHexes({ primaryHex: '#2d3748', secondaryHex: '#f6ad55', highlightHex: '#ffd700' }, BLACK)
    expect(r.primaryHex).toBe('#f6ad55')
    expect(r.highlightHex).toBe('#ffd700')
  })

  it('emphasis never repeats the text colour (it would be invisible)', () => {
    const r = pickBrandCaptionHexes({ primaryHex: '#2d3748', secondaryHex: null, highlightHex: '#ffd700' }, BLACK)
    expect(r.primaryHex).toBe('#ffd700')
    expect(r.highlightHex).toBeNull()
  })

  it('all dark: nothing of hers is used, the preset stays (never an invented colour)', () => {
    const r = pickBrandCaptionHexes({ primaryHex: '#111111', secondaryHex: '#222222', highlightHex: '#1a202c' }, BLACK)
    expect(r).toEqual({ primaryHex: null, highlightHex: null })
  })

  it('a legible primary and highlight stay exactly as she set them', () => {
    expect(pickBrandCaptionHexes({ primaryHex: '#ffffff', secondaryHex: '#ff0000', highlightHex: '#00ff00' }, BLACK))
      .toEqual({ primaryHex: '#ffffff', highlightHex: '#00ff00' })
  })

  it('reads secondaryHex from the pinned brand snapshot', () => {
    const r = readComponentBrandColors({ visual: { primaryHex: '#2D3748', secondaryHex: '#F6AD55', highlightHex: null } }, BLACK)
    expect(r).toEqual({ primaryHex: '#f6ad55', highlightHex: null })
  })

  it('hexToAssColour is BGR with opaque alpha', () => {
    expect(hexToAssColour('#2d3748')).toBe('&H0048372D')
  })
})
