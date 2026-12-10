import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
const CARD = readFileSync(resolve(__dirname, '../components/VideoPlanCard.tsx'), 'utf8')
const EDGE = readFileSync(resolve(__dirname, '../../../../supabase/functions/generate-blueprint/index.ts'), 'utf8')

describe('what the plan card shows is what the writer gets (round 2, 2.4)', () => {
  it('sends the exact on-list and the server uses it verbatim', () => {
    expect(EDGE).toMatch(/const speakableAll = chosenRows \?\?/)
    // one-story cut (owner 2026-10-05) never touches a list she picked herself
    expect(EDGE).toMatch(/const storyCut = trialOn && !chosenRows/)
  })
  it('shows plain words, never a raw fraction', () => {
    expect(CARD).toMatch(/from what you've told us/)
    expect(CARD).not.toMatch(/of \{items\.length\}/)
  })
})
