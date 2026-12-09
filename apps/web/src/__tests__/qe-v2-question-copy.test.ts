// QE v2 question screens: board copy (create-flow-v4 Part 6, panel A).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = readFileSync(join(__dirname, '../pages/v2/V2Building.tsx'), 'utf8')

describe('QE v2 question round copy', () => {
  it('shows the server lead, not the refusal line, in a QE round', () => {
    expect(SRC).toMatch(/canSkipAsk && qeLead\s*\n[^\n]*\n\s*\? qeLead/)
    expect(SRC).toContain('setQeLead(needs.lead)')
  })
  it("uses the board's eyebrow only for a single question", () => {
    expect(SRC).toMatch(/commercial\.length === 1 && \(\s*<span[^>]*data-testid="qe-eyebrow">One question<\/span>/)
  })
  it("uses the board's placeholder for QE answers", () => {
    expect(SRC.match(/placeholder="Type your answer… long answers are fine"/g)?.length).toBe(2)
  })
  it('card-stop links are 44px tap targets on phone', () => {
    expect(SRC).toContain('inline-flex min-h-11 items-center underline underline-offset-2 md:min-h-0">Open {x.where.label}')
  })
})
