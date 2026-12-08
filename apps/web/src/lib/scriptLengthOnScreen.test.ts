/**
 * ⚠️ A NUMBER NOBODY RENDERS TELLS NOBODY ANYTHING. The shared module is fully
 * tested; that proves the arithmetic, not that a creator ever sees it. The Plan
 * screen renders the script in TWO places (the wide layout and the narrow one),
 * and a fix applied to one of them is not a fix — that exact half-fix was
 * caught here on the shot-card change.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SRC = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'pages', 'Result.tsx'), 'utf8')

describe('the length reaches the screen', () => {
  it('is computed from the repaired script, not the raw blueprint', () => {
    // ⚠️ `updatedScript` HAS THE CHOSEN HOOK SUBSTITUTED IN. Timing `b.script`
    // would time a placeholder the creator will never say.
    expect(SRC).toMatch(/const lengthLine = lengthSentence\(measureScriptLength\(updatedScript\)\)/)
  })

  // The Script board (2026 redesign) renders ONE responsive layout, so each surface is mounted once.
  it('is rendered on the script surface', () => {
    const rendered = SRC.match(/\{lengthLine\}/g) ?? []
    expect(rendered.length).toBe(1)
  })

  // ⚖️ EACH ONE SITS WITH ITS OWN SCENE COUNT. Two renders in the same layout
  // would satisfy the count above while leaving the other layout silent.
  // The scene count now sits in the step summary ("N short scenes").
  it('and the scene count is on screen too', () => {
    expect(SRC).toMatch(/\$\{sceneCount\} short scenes/)
    expect(SRC).toMatch(/id="script-section"[\s\S]{0,200}\{lengthLine\}/)
  })
})
