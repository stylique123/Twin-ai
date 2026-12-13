// THE SEPARATION IS ONLY REAL IF THE SCREENS HONOUR IT.
//
// ⚠️ `profileCompletion` CAN BE PERFECTLY HONEST AND THE PRODUCT STILL LIE, if a
// page threads a logo into the meter or keeps interrupting people about colours.
// The model argues that four obligations are different; these are the two places
// a creator actually experiences that claim.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { setupAreas, SETUP_STATES } from '@twinai/shared'

const here = dirname(fileURLToPath(import.meta.url))
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')
const SETTINGS = strip(readFileSync(join(here, '..', 'pages', 'Settings.tsx'), 'utf8'))
const REMINDER = strip(readFileSync(join(here, '..', 'components', 'BrandReminder.tsx'), 'utf8'))

describe('the meter is fed only creative answers', () => {
  // ⚠️⚠️ THIS ASSERTION IS INVERTED, AND IT IS STRONGER THAT WAY. It used to
  // require `const content = contentProfile({` in Settings and then check that
  // no brand field was threaded into it. The meter it guarded is DELETED — it
  // showed a percentage nobody set over four rows that duplicated the cards
  // above them, twelve cards for six facts on one screen.
  //
  // ⚖️ SO WHAT IS GUARDED NOW IS THE DELETION. If this page computes a content
  // profile again, the second telling is back, and that is the regression worth
  // catching. The old concern — a kit or palette threaded into the meter's
  // input — cannot occur when there is no call; and `ProfileInput` has no such
  // field, which tsc enforces on excess properties (demonstrated on this branch
  // when a stray `productCount` was caught by the typecheck ratchet).
  //
  // ⚖️ `setupAreas` STILL CALLS IT INTERNALLY, which is where the measurement
  // belongs: it decides the voice card's state, on a card a creator can act on.
  it('the page does not compute a second content profile of its own', () => {
    expect(SETTINGS).not.toContain('contentProfile(')
    expect(SETTINGS).not.toContain('content.percent')
    expect(SETTINGS).not.toContain('content.gaps')
  })

  // ⚠️⚠️ THE SUBJECT MOVED AND THE PROPERTY SURVIVED. This asserted that the
  // page computed `kitStatus` and `productDna` and printed "Not set up" — all
  // three belonged to two read-only status lines that duplicated the setup
  // cards beside them, and those lines are deleted. The page no longer computes
  // either status: `setupAreas` derives both itself from the raw answers,
  // product count and kit it is already given.
  //
  // ⚖️ THE PROPERTY IS WHAT MATTERED — these two are reported as STATES, never
  // folded into a score — and it is asserted behaviourally now, which also makes
  // it immune to the next rename.
  it('reports brand kit and product DNA as states, not as score', () => {
    const areas = setupAreas({
      answers: { commercialTies: ['own_product'] }, dnaReady: true, cta: null,
      productCount: 0, brandKit: null,
    })
    const kit = areas.find((a) => a.id === 'brand_kit')
    const products = areas.find((a) => a.id === 'products')
    expect(kit, 'the brand kit stopped being an area').toBeTruthy()
    expect(products, 'products stopped being an area').toBeTruthy()
    // ⚖️ A STATE A CREATOR CAN READ, AND AN ACTION THEY CAN TAKE — which is the
    // whole difference between this and the status lines that were removed.
    expect(SETUP_STATES as readonly string[]).toContain(kit!.state)
    expect(SETUP_STATES as readonly string[]).toContain(products!.state)
    expect(kit!.action).toBeTruthy()
    expect(products!.action).toBeTruthy()
    // ⚠️ AND THE KIT IS NEVER COUNTED. Nothing it holds changes a script, so a
    // score that included it would nag for work that cannot help.
    expect(kit!.counts).toBe(false)
  })

  it('only a manual palette makes the kit ready, on the page as in the module', () => {
    // ⚖️ An auto-extracted palette is a reading, not a decision. Passing the raw
    // source through is what lets the module draw that line.
    expect(SETTINGS).toMatch(/paletteSource: brandKit\.palette_source/)
  })

  // ⚖️ THE CLAIM MOVED WITH THE CARD IT JUSTIFIED. That sentence lived in the
  // deleted panel, and it was the panel's own argument for why logo and colours
  // did not belong on this screen — so the line went when the card did. The
  // claim itself still has to be made somewhere a reader meets it, and it is
  // made in the area's own detail text in shared, which is the one place that
  // survives whichever surface renders it.
  it('says out loud that visuals do not change a script', () => {
    const areas = setupAreas({ answers: null, dnaReady: true, cta: null, productCount: 0, brandKit: null })
    const kit = areas.find((a) => a.id === 'brand_kit')
    expect(kit, 'the brand kit area disappeared entirely').toBeTruthy()
    expect(kit!.detail).toMatch(/does not change what your scripts say/i)
  })
})

describe('nobody is interrupted about a logo again', () => {
  it('only a missing voice can raise the modal', () => {
    // ⚠️ THE EXACT OLD CONDITION. It stopped a fully-answered creator on sign-in
    // for two things that cannot change one word of a script — and the way to
    // make it stop was to invent a palette.
    expect(REMINDER).not.toMatch(/gaps\.colors \|\| gaps\.logo/)
    expect(REMINDER).not.toMatch(/g\.colors \|\| g\.logo/)
    expect(REMINDER).toMatch(/const incomplete = gaps && gaps\.voice/)
    expect(REMINDER).toMatch(/if \(g\.voice && sessionStorage/)
  })

  it('and the copy describes the gap it now has, not the one it used to', () => {
    // ⚖️ A NARROWED TRIGGER WITH THE OLD WORDS IS ITS OWN BUG: a creator told to
    // "finish your brand — we couldn't confirm your colours" would go and set
    // colours, and the banner would still be there.
    expect(REMINDER).not.toMatch(/never invent colours or a logo/)
    expect(REMINDER).toMatch(/hasn’t read your account yet/)
  })
})

describe('her endings have one home: profile.recurring_ctas', () => {
  // Owner 13 Dec: her own 2-3 endings from her videos, edited in My Twin, picked
  // per video in Create. The typed pre_script_brief.defaultCta path is removed.
  it('the old typed usual-ending path is gone from Settings', () => {
    expect(SETTINGS).not.toMatch(/defaultCta/)
    expect(SETTINGS).not.toMatch(/suggestedCta/)
    expect(SETTINGS).not.toMatch(/function ProfileStatus/)
  })

  it('saves her list on her voice profile, marked as hers', () => {
    expect(SETTINGS).toMatch(/recurring_ctas: next, ctas_confirmed: true/)
    expect(SETTINGS).toMatch(/await saveVoiceProfile\(activeVoice\.id, prof\)/)
  })

  it('every route to the editor reaches it', () => {
    expect(SETTINGS).toContain("case 'edit_cta': { setTab('twin'); return setCtaOpen(true) }")
    expect(SETTINGS).toMatch(/onOpen=\{\(\) => setCtaOpen\(true\)\}/)
  })

  // ⚠️ ONE HOME PER FACT. The hero's "Next step" block and the card grid below
  // it both rendered the same area, so "Content profile · Edit profile →"
  // appeared at the top and "Content profile · Needs setup · Edit profile"
  // again beneath it — the same fact twice, and the second copy carried a
  // status the first did not, so the two did not even agree.
  //
  // ⚖️ ASSERTED AS THE EXACT FILTER WITH THE UNFILTERED MAP ASSERTED ABSENT,
  // because the difference between them is one call and a reader cannot see it.
  // ⚠️⚠️ THIS ASSERTION USED TO PIN THE FILTER'S SOURCE TEXT AND BROKE TWICE IN
  // ONE AFTERNOON — once when a second exclusion was added, once when the chain
  // spanned lines — each time failing without naming the cause. The rule now
  // lives in `panelAreas` in shared and is tested BEHAVIOURALLY there. What is
  // left here is the only part that is genuinely a property of this file: the
  // grid must go through that function rather than filtering inline again.
  it('the card grid delegates its exclusions to panelAreas', () => {
    expect(SETTINGS).toContain('panelAreas(areas, summary.next).map')
    // ⚠️ AND NO INLINE RE-IMPLEMENTATION MAY CREEP BACK. Named precisely: the
    // first version of this assertion banned any `areas.filter(` and caught the
    // PROGRESS-SEGMENT bar, which is a different concern and correctly inline.
    // What must not return is an exclusion decided here instead of in shared.
    expect(SETTINGS).not.toContain('a.id !== summary.next?.id')
    expect(SETTINGS).not.toContain("a.id !== 'brand_kit'")
  })
})

describe('an unread list is not an empty list', () => {
  it('a failed load is marked as failed, and a retry clears it first', () => {
    expect(SETTINGS).toMatch(/setVoiceErr\(true\); setCtaLoadFailed\(true\)/)
    expect(SETTINGS).toMatch(/setVoiceErr\(false\); setVoiceLoading\(true\); setCtaLoadFailed\(false\)/)
  })

  it('the list is null (editor shut) while loading or after a failed read', () => {
    expect(SETTINGS).toMatch(/voiceLoading \|\| ctaLoadFailed \? null : cleanEndings/)
    expect(SETTINGS).toMatch(/ctaOpen && herEndings !== null/)
  })
})
