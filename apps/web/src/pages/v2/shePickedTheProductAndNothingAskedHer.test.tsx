// @vitest-environment jsdom
//
// SHE ANSWERS "WHICH ONE IS THIS VIDEO ABOUT?" AND NOTHING ASKED HER.
//
// ⚠️ THE PICKER HAS EXISTED FOR MONTHS. `mustAskWhichProduct`,
// `PRODUCT_CHOICE_FIELD`, her own product names as labels, and a real
// "None of these". Her answer was then resolved ~160 lines BELOW the readiness
// check that needed it — and used only to decide whether to show the picker
// AGAIN. `assessReadiness` went on looking the product up by
// `pre_script_brief.offer`, which 0 of 53 production voices carry.
//
// ⚖️ FOUR SYMPTOMS, ONE NULL:
//   · the claims question said "the OFFER" instead of her product's name
//   · the relationship resolved only for a creator with exactly ONE product,
//     and sent everyone else out of Create to a screen that already knew
//   · `libraryFacts` asked a creator with two products to retype facts Twin
//     had already extracted from her own page
//   · and the same lookup fed all three
//
// ⚠️ A PICK IS AN ANSWER, NOT A HEURISTIC. That is the distinction that makes
// this safe where `libraryOfferName` must be cautious: that one INFERS from a
// library of one and may never settle a field. This is the creator's explicit
// choice about this video, so it settles all of them.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SRC = readFileSync(join(import.meta.dirname, 'V2Building.tsx'), 'utf8')


describe('"None of these" is an answer, not a miss', () => {
  // ⚠️ IF IT RESOLVED TO A PRODUCT the picker would reappear under her finger,
  // and a video she said was about none of her products would name one.
  it('the resolver refuses the none sentinel', () => {
    const fn = SRC.slice(SRC.indexOf('function pickedProduct('), SRC.indexOf('function factsOfProduct('))
    expect(fn).toContain('NO_PRODUCT_CHOICE')
    expect(fn).toMatch(/if \(!id \|\| id === NO_PRODUCT_CHOICE\) return null/)
  })

})

