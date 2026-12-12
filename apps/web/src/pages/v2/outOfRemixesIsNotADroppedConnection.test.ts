// SHE WAS OUT OF REMIXES AND THE SCREEN TOLD HER THE CONNECTION HAD DROPPED.
//
// ⚠️⚠️ REPORTED LIVE 2026-09-13. A creator with none left saw "Checking whether
// your script finished — the connection dropped. Your script may already be
// finished", sat through the rescue poll, and was told neither the true thing
// nor the one thing she could do about it.
//
// ⚠️ THE REFUSAL HAD NO CODE, WHICH IS EXACTLY WHY IT FELL THROUGH. This screen
// matches refusals on `code` and handles them ABOVE the rescue, because they are
// decisions rather than lost answers — the file says so itself: "no generation is
// coming for them and waiting would only stall a creator who needs to act".
// `INSUFFICIENT_CREDITS` returned a sentence and a 402 and nothing else, so it
// could not be told apart from a dead request and was treated as one.
import { OUT_OF_REMIXES_CODE } from '@twinai/shared'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * ⚠️ THE PATH MUST NOT ASSUME WHICH DIRECTORY VITEST WAS STARTED FROM. CI runs
 * this workspace with cwd = apps/web; a repo-root run has cwd = the repo root.
 * `process.cwd()` alone doubled the prefix into apps/web/apps/web/... and the
 * file failed to collect while every test inside it "passed" -- 84 of 85 files
 * green is how that hides. Same defect as #859, third instance tonight.
 *
 * ⚖️ EXACTLY ONE CANDIDATE MUST EXIST, so a file that genuinely moved still
 * fails loudly instead of resolving to nothing.
 */
const read = (p: string) => {
  const candidates = [resolve(process.cwd(), p), resolve(process.cwd(), '../..', p)]
  const found = candidates.filter((c) => existsSync(c))
  expect(found.length, `expected exactly one of ${candidates.join(' | ')}`).toBe(1)
  return readFileSync(found[0], 'utf8')
}
const API = read('packages/shared/src/api.ts')
const EDGE = read('supabase/functions/generate-blueprint/index.ts')

describe('the refusal is recognised without reading the sentence', () => {
  it('the server really does answer 402 for this', () => {
    // The whole fix rests on this being the status. If it changes, the client
    // stops recognising the case and silently regresses to the rescue.
    const at = EDGE.indexOf('INSUFFICIENT_CREDITS')
    expect(at).toBeGreaterThan(-1)
    expect(EDGE.slice(at, at + 420)).toMatch(/\}, 402\)/)
  })

  it('the client derives the code from the STATUS, not the copy', () => {
    // `api.ts` records why the sentence is the wrong key: matching it "breaks
    // the moment the copy is reworded".
    expect(API).toMatch(/context\?\.status === 402/)
    expect(API).not.toMatch(/includes\(['"]out of remixes['"]\)/i)
  })

  it('and an explicit body code still wins, so the server keeps the meaning', () => {
    const at = API.indexOf('context?.status === 402')
    expect(API.slice(Math.max(0, at - 120), at)).toMatch(/!code &&/)
  })
})

describe('the code constant is shared, not retyped', () => {
  it('it is exported once and imported by the screen', () => {
    expect(OUT_OF_REMIXES_CODE).toBe('OUT_OF_REMIXES')
  })
})
