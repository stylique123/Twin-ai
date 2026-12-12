// PROGRESS IS A CLAIM ABOUT WHAT IS BEING DONE.
//
// ⚠️ THE RESCUE LOOP IS RIGHT AND THE SCREEN OVER IT WAS NOT. When the build
// fetch dies, V2Building spends up to ninety seconds (RESCUE_ATTEMPTS ×
// RECOVERY_POLL_MS) asking whether the server finished the thing the request
// lost — measured in production: charged 13:55:33, generation row written
// 13:58:08, so the single old lookup missed it by eighteen seconds. Keeping the
// loop is correct.
//
// ⚠️ FOR THE WHOLE OF THAT WINDOW THE CREATOR SAW A PROGRESS BAR ADVANCING
// THROUGH STEPS THAT WERE NO LONGER HAPPENING. Nothing was being built. The bar
// was reporting on a fetch that did not exist any more.
//
// ⚖️ AND THE HONEST SENTENCE IS NOT "it failed" EITHER. The server often HAS
// finished — that is the entire reason the loop exists — so the screen says it
// is checking, and says nothing about the outcome until it knows one.
//
// ⚖️ SOURCE-ANCHORED, LIKE THE OTHER V2Building CHECKS. This screen has no
// render harness in the suite; every guard on it reads the file. Each assertion
// below names one mechanism, so a mutation to any of them fails a test that
// says what broke rather than "the string moved".
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
// The wait markup lives in its own screen; V2Building hands it `rescuing`.
const WAIT = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'pages', 'v2', 'WaitMaking.tsx'), 'utf8')

describe('the screen stops claiming progress once the request is gone', () => {

  it('hides the bar and the steps rather than freezing them on screen', () => {
    expect(WAIT).toMatch(/rescuing \? 'hidden' : ''/)
    expect(WAIT.match(/rescuing \? 'hidden' : ''/g)?.length).toBe(2)
  })
})
