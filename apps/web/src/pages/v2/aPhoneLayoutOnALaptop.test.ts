// THE FINAL CREATE IS PHONE-FIRST (owner, 10 Dec), LAYOUT A "BOLD TILES".
//
// ⚖️ 360px and up, thumb-size targets, one 560px column on a phone and an iPad,
// two columns from 1024px. The rendered check at 360px lives in
// scripts/e2e/phone-create.spec.mjs; this pins the shared pieces in createUi.tsx.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const UI = readFileSync(join(here, 'createUi.tsx'), 'utf8')
const CREATE = readFileSync(join(here, 'V2Create.tsx'), 'utf8')
const FLOW = readFileSync(join(here, 'V2Flow.tsx'), 'utf8')

describe('one column that caps, on both screens', () => {
  it('is a 560px column on a phone and an iPad, never a fill', () => {
    expect(UI).toContain("'max-w-[560px] lg:max-w-[1180px]'")
    for (const src of [UI, CREATE, FLOW]) expect(src).not.toMatch(/max-w-none|max-w-full/)
  })
  it('both screens use the shared page', () => {
    for (const src of [CREATE, FLOW]) expect(src).toMatch(/<CreatePage /)
  })
})

describe('every tap target is thumb-size', () => {
  it('buttons are at least 44px tall and do not wait for a double-tap zoom', () => {
    expect(UI).toMatch(/export const tap = 'min-h-11 \[touch-action:manipulation\]/)
    expect(UI).toContain('h-[58px]')
  })

  it('text boxes use 17px type, so iOS does not zoom in on focus', () => {
    expect(CREATE).toMatch(/data-testid="idea-box"[\s\S]{0,300}text-\[17px\]/)
    expect(FLOW).toMatch(/data-testid="question-answer"[\s\S]{0,300}text-\[17px\]/)
  })
})

describe('the old door row is gone', () => {
  it('has no four-tab chooser', () => {
    expect(CREATE).not.toContain('-mx-5 flex gap-1 overflow-x-auto')
  })
})
