// THE THREE QUESTIONS NOW HAVE THEIR OWN STEP, AFTER THE DNA.
//
// ⚠️⚠️ THEY USED TO RENDER DURING THE SCAN, AND THAT IS WHY THEY READ AS GENERIC.
// At that moment there is no niche, no `sells`, no follower count — so every
// creator met the same three sentences, including "what does almost everyone in
// your NICHE believe", asked before her niche had been read. The wording table
// existed and its inputs arrived after the screen.
//
// ⚖️ AND IT IS A STEP, NOT A BLOCK ON THE REVIEW SCREEN. The measured failure was
// placement: on the first real production run EVERY question below the fold on
// the confirm screen came back unanswered. A step is passed through; the Product
// Library is a finished feature with zero rows because it waits to be visited.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = readFileSync(fileURLToPath(new URL('./Onboarding.tsx', import.meta.url)), 'utf8')
/** Code only — a comment naming a symbol is not a render. */
const CODE = SRC.split('\n').filter((l) => {
  const t = l.trim()
  return !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*')
}).join('\n')

describe('the flow has a step between the scan and the review', () => {
  it('`stories` is a mode', () => {
    expect(CODE).toMatch(/type Mode = 'handle' \| 'building' \| 'stories' \| 'confirm'/)
  })

  it('the finished scan lands on it, not straight on the review screen', () => {
    expect(CODE).toMatch(/setMode\('stories'\)/)
  })

  it('and the review screen comes after it', () => {
    const stories = CODE.indexOf("{mode === 'stories'")
    const confirm = CODE.indexOf("{mode === 'confirm'")
    expect(stories).toBeGreaterThan(-1)
    expect(confirm).toBeGreaterThan(stories)
    expect(CODE).toMatch(/onDone=\{\(\) => setMode\('confirm'\)\}/)
  })
})

describe('the scan screen no longer asks them', () => {
  it('⚠️ the scan screen never asks a question that races the DNA', () => {
    const building = CODE.slice(CODE.indexOf('function BuildingStep'), CODE.indexOf('function StoryStep'))
    expect(building).not.toMatch(/<StoryInterview/)
    expect(building).not.toMatch(/<MicField[^>]*q\.ask/)
  })

  it('and the scan no longer waits on the written questions to finish', () => {
    expect(CODE).not.toMatch(/storiesDone/)
    expect(CODE).toMatch(/finished && readyProfile && !handed\.current/)
  })
})

describe('the step is given what the scan learned', () => {
  const step = CODE.slice(CODE.indexOf('function StoryStep'), CODE.indexOf('export function ConfirmStep'))

  it('it reads the questions the scan built from her own posts', () => {
    expect(step).toMatch(/prefetchScanQuestions\(draft\.voiceId/)
  })

  it('it reads the pain the scan found for a seller', () => {
    expect(step).toMatch(/scannedAudienceFacts\(draft\.profile\)/)
  })

  it('⚠️ and it NEVER blocks on the lookup: no questions means no step', () => {
    expect(step).toMatch(/const nothing = fromScan !== undefined/)
    expect(step).toMatch(/onDone\(\)/)
  })
})
