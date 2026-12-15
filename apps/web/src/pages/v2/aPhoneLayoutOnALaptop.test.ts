// THE FINAL CREATE IS PHONE-FIRST (owner, 10 Dec).
//
// ⚖️ 360px and up, thumb-size targets, one column that caps on a laptop. The
// old four-tab door row is gone; the starts are four big buttons. The rendered
// check at 360px lives in e2e/phone-create.spec.ts; this pins the classes.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const CREATE = readFileSync(join(here, 'V2Create.tsx'), 'utf8')
const FLOW = readFileSync(join(here, 'V2Flow.tsx'), 'utf8')

describe('one column that caps, on both screens', () => {
  it('is a 560px column, never a fill', () => {
    for (const src of [CREATE, FLOW]) {
      expect(src).toMatch(/<main className="relative mx-auto flex w-full max-w-\[560px\]/)
      expect(src).not.toMatch(/max-w-none|max-w-full/)
    }
  })
})

describe('every tap target is thumb-size', () => {
  it('buttons are at least 48px tall and do not wait for a double-tap zoom', () => {
    for (const src of [CREATE, FLOW]) expect(src).toContain("const tap = 'min-h-12 [touch-action:manipulation]'")
  })

  it('text boxes use 16px type, so iOS does not zoom in on focus', () => {
    expect(CREATE).toMatch(/data-testid="idea-box"[\s\S]{0,200}w-full[\s\S]{0,120}text-\[16px\]/)
  })
})

describe('the old door row is gone', () => {
  it('has no four-tab chooser', () => {
    expect(CREATE).not.toContain('md:grid-cols-4')
    expect(CREATE).not.toContain('-mx-5 flex gap-1 overflow-x-auto')
  })
})

describe('laptop and iPad: one main screen', () => {
  it('shows the four starts as a row above the goal, product and length, and has no separate Start step', () => {
    expect(CREATE).toContain('const wide = useWide()')
    expect(CREATE).toContain("wide ? (startRaw ?? 'idea') : startRaw")
    expect(CREATE).toContain('md:max-w-[1180px]')
  })
})
