// THE STUDIO WAS DESIGNED AT PHONE WIDTH AND NEVER GIVEN A DESKTOP LAYOUT.
//
// ⚖️ PART 4 (Create board). The owner's rule held: "the boxes for choosing a
// mode should be small; the box for writing your idea should be big." The
// board settles both: the modes are one compact tab row, and the writing box
// is full width inside a capped column.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const CREATE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'V2Create.tsx'), 'utf8')

/** The class list of the element whose class string contains `marker`. */
const classesAround = (marker: string): string => {
  const i = CREATE.indexOf(marker)
  expect(i, `marker not found: ${marker}`).toBeGreaterThan(-1)
  const start = CREATE.lastIndexOf('className="', i)
  return CREATE.slice(start, CREATE.indexOf('"', start + 11))
}

describe('the column stops being phone-width on a desktop, and still caps', () => {
  it('is the board width (900px content), never a fill', () => {
    const col = classesAround('relative mx-auto flex w-full max-w-[964px]')
    expect(col).not.toMatch(/max-w-none|max-w-full/)
  })
})

describe('the doors are a chooser, so they stay small', () => {
  it('one row of four tabs from 768px, a scrolling chip row on a phone', () => {
    const doors = classesAround('-mx-5 flex gap-1 overflow-x-auto')
    expect(doors).toContain('md:grid-cols-4')
    expect(doors).toContain('overflow-x-auto')
  })
})

describe('the writing box is the big thing', () => {
  it('the idea box spans the column and is tall', () => {
    const input = classesAround('block max-h-[40vh] min-h-[110px] w-full')
    expect(input).toContain('w-full')
    expect(input).toContain('resize-y')
  })
})
