// SHE PICKED A PRODUCT AND THE SCREEN THREW IT AWAY.
//
// ⚠️⚠️ OBSERVED LIVE: pick "something I sell" → the chooser opens → pick a
// product → black flash → back at "What have you got?" with nothing carried.
//
// ⚖️ IT WAS NEVER A MODAL BUG. The chooser's own handler called
// `nav('/v2/building', …)` with `buildFieldsForDoor('idea', input.trim())`, and
// a creator who came through the PRODUCT door has typed no idea. That makes
// `reference_note` empty, and V2Building's first effect reads:
//
//     // No input (e.g. refresh) → go back to Create.
//     if (!state.reference_url && !state.reference_note) { nav('/v2', { replace: true }) }
//
// So the app navigated forward, failed its own entry guard, and `replace`d back
// to the door screen. The black flash IS that round trip, and the choice was
// discarded on the way through.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { buildFieldsForDoor } from '../entryDoor'

const dir = dirname(fileURLToPath(import.meta.url))
const CREATE = readFileSync(join(dir, '..', '..', '..', '..', 'apps', 'web', 'src', 'pages', 'v2', 'V2Create.tsx'), 'utf8')
const BUILDING = readFileSync(join(dir, '..', '..', '..', '..', 'apps', 'web', 'src', 'pages', 'v2', 'V2Building.tsx'), 'utf8')

describe('the guard that was bouncing her is still there', () => {
  it('V2Building still refuses a build with no subject', () => {
    // ⚠️ PINNED, NOT REMOVED. The guard is correct — a refresh with no state
    // must not sit on a dead build screen. The bug was upstream, in what the
    // picker handed it, so the fix must not weaken this.
    expect(BUILDING).toMatch(/if \(!state\.reference_url && !state\.reference_note\)/)
    expect(BUILDING).toMatch(/nav\('\/v2', \{ replace: true \}\)/)
  })

  it('and an empty product-door build would still trip it', () => {
    // The exact payload the old handler sent when she typed nothing.
    const fields = buildFieldsForDoor('idea', '')
    expect(fields.reference_url).toBe('')
    expect(fields.reference_note).toBe('')
  })
})

describe('the pick is held, not navigated on', () => {
  // (a) RE-POINTED TO THE FINAL CREATE (owner, 10 Dec): the product row sits on
  // the Goal screen. Tapping a product only selects it; Continue carries it.
  const rowAt = CREATE.indexOf('const productRow = ')
  const rowFn = CREATE.slice(rowAt, CREATE.indexOf('</button>', rowAt))

  it('choosing a product no longer navigates', () => {
    // ⚠️⚠️ THE LOAD-BEARING ASSERTION. A `nav(` inside the row is the bug.
    expect(rowAt).toBeGreaterThan(-1)
    expect(rowFn).toMatch(/setProductId\(/)
    expect(rowFn).not.toMatch(/nav\(/)
  })

  it('the screen shows what she chose, where she chose it', () => {
    expect(rowFn).toMatch(/const on = productId === id/)
    expect(rowFn).toMatch(/aria-checked=\{on\}/)
    // And the chosen one shows on the Goal screen's product row.
    expect(CREATE).toMatch(/picked \? picked\.name : 'Add a product'/)
  })

  it('the build carries the product AND a subject the guard accepts', () => {
    // The product start's subject IS the product: the setup carries its id, and
    // the flow screen refuses a product start without one before calling.
    expect(CREATE).toMatch(/selected_product_id: productId/)
    expect(CREATE).toMatch(/start: FLOW_START\[start\]/)
  })

  it('the start travels, so the server knows it is a product video', () => {
    expect(CREATE).toMatch(/product: 'product'/)
    expect(CREATE).toMatch(/nav\('\/v2\/building', \{ state: \{ setup, display \} \}\)/)
  })

  it('the button says what will happen next, and what is still missing', () => {
    expect(CREATE).toContain("{checking ? 'Checking…' : 'Continue'}")
    expect(CREATE).toContain('Still needed: ')
  })
})
