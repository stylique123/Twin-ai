// QE v2 question screens: board copy (create-flow-v4 Part 6, panel A), as
// changed by the owner's create-flow v5 decisions (2026-12-09).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = readFileSync(join(__dirname, '../pages/v2/V2Building.tsx'), 'utf8')

describe('QE v2 question round copy', () => {
  it('counts the questions in the intro and keeps the server lead after the count', () => {
    expect(SRC).toMatch(/questionCountLead\(visibleAsk\.length, canSkipAsk && qeLead\s*\n\s*\? qeLead/)
    expect(SRC).toContain('setQeLead(needs.lead)')
    expect(SRC).not.toContain('data-testid="qe-eyebrow"')
  })
  it('the skip button says "Skip", whatever label the server sent', () => {
    expect(SRC).toMatch(/data-testid="skip-and-write"[^>]*>\{SKIP_BUTTON_LABEL\}<\/button>/)
  })
  it("uses the board's placeholder for QE answers", () => {
    expect(SRC.match(/placeholder="Type your answer… long answers are fine"/g)?.length).toBe(2)
  })
  it('card-stop links are 44px tap targets on phone', () => {
    expect(SRC).toContain('inline-flex min-h-11 items-center underline underline-offset-2 md:min-h-0">Open {x.where.label}')
  })
  it('the stop screen puts the steps under their own heading', () => {
    const missing = SRC.indexOf('What was missing</p>')
    const next = SRC.indexOf('>What to do next</p>')
    expect(missing).toBeGreaterThan(-1)
    expect(next).toBeGreaterThan(missing)
  })
  it('a yes/no question is two buttons and no box', () => {
    expect(SRC).toMatch(/isYesNo\(q as \{ quick\?: string\[\] \}\) \? \(/)
    expect(SRC).toContain('data-testid="qe-yes-no"')
  })
})
