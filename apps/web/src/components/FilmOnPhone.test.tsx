// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { FilmOnPhone, isLaptop, qrSvg } from './FilmOnPhone'

const mm = (matches: boolean) => vi.fn().mockReturnValue({ matches, addEventListener() {}, removeEventListener() {} })

describe('FilmOnPhone', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('laptop = fine pointer with hover and no touch', () => {
    window.matchMedia = mm(true) as never
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true })
    expect(isLaptop()).toBe(true)
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true })
    expect(isLaptop()).toBe(false) // iPad with a trackpad still records
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true })
    window.matchMedia = mm(false) as never
    expect(isLaptop()).toBe(false)
  })
  it('QR is an svg', () => { expect(qrSvg('https://x.test/record/1')).toMatch(/^<svg/) })
  it('shows the QR, copy link and upload, never a camera', () => {
    render(<MemoryRouter><FilmOnPhone genId="g1" onBack={() => {}} /></MemoryRouter>)
    expect(screen.getByText('Film this on your phone')).toBeTruthy()
    expect(screen.getByRole('img').innerHTML).toContain('<svg')
    expect(screen.getByTestId('upload-instead').getAttribute('href')).toBe('/record/g1?mode=upload')
    expect(screen.getByTestId('copy-record-link')).toBeTruthy()
  })
})
