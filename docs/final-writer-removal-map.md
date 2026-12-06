# Final writer: removal map

For Eashah. This lists the code that only the old writer or the facts-only writer uses, so it can be deleted piece by piece once the final writer (`FINAL_WRITER`) is on for everyone and the owner says so. **Nothing here has been deleted.** Line numbers are approximate (taken at the part 2 commit); search for the name.

How to read it:
- "Old only" runs when neither `FINAL_WRITER` nor `FACTS_ONLY_WRITER` is on. This is what every real creator runs today.
- "Facts-only only" runs when `FACTS_ONLY_WRITER` is on and `FINAL_WRITER` is off. Test accounts only.
- "Shared, keep" is used by the final writer. Do not delete.

Edge file: `supabase/functions/generate-blueprint/index.ts`. Shared source: `packages/shared/src/script/` (edit there and regenerate; never edit the generated copies).

## 1. Old writer only

| Piece | Where | What it does | Final writer's replacement |
|---|---|---|---|
| Readiness story, angle, goal, screen and product-pick questions | edge ~9180–9400, `readinessAsksUnderFactsOnly` at ~9533 | Up to 3 questions before writing | `planFinal` (one question step) |
| Panel story stop | `needsStoryAsk`, `storyQuestion` (edge ~9409) | One generic story question, 409 | `planFinal` |
| Purpose and off-ask filters on her rows | edge ~8203 (the `factsOnlyNow()` branch is the kept side), ~8411 | Drops rows before selection | `emphasise` (nothing fitting is withheld) |
| Topic gate and ten-slot selection | `gateStories` ~10683, `reserveAskedInline` ~10862, `selectSpeakable` ~10921 | Ranks her rows and keeps ten | `selectStories` plus `buildBeatPlan` |
| One-story cut and named-story restore | `askedStory` ~10933, `oneStory` ~9172 and ~10937, `restoreAskedStory` ~8453, `enforceStoryFirst` ~17826, `storyFirst.ts` | Keeps one story, pins the named one | `selectStories` (lead plus one linked support) |
| Substance cap in the duration brief | `durationBriefInline` ~5006 ("Write N and STOP"), `substanceBudget.ts`, `availableBeats` | Caps beats to her material | Word budget in `buildBeatPlan` |
| Budget prompt line | `budgetPromptLine` ~13111 | Length hint in the prompt | `renderBeatPlan` LENGTH line |
| Model lengthen passes | extension ~15704–15760 (`acceptExtension`), late extend ~17300, `optionalPassTime` ~7311 | Model rewrites to add length | `checkAgainstPlan` adds her unused planned beats |
| Payoff repair | edge ~15874 | Model rewrite of the payoff beat | None (the plan fixes content) |
| Word budget refill | `enforceWordBudget` call ~17806 (the function is also used by templates) | Adds unused ledger text | `checkAgainstPlan` lengthening |
| Floor refill | `refillToFloor` ~18630 | Adds lines under 3 spoken lines | `checkAgainstPlan` restore |
| Quality controller top-up | `runQualityController` ~18362, worker `applyQualityController` | Floors, dedupe, product-fact top-up | `buildBeatPlan` plans product facts |
| Model gate rewrite | worker `runInventionGate` repair mode | Judge, then rewrite lines | Measure-only on the final path (log) |

## 2. Facts-only writer only

| Piece | Where | Final writer's replacement |
|---|---|---|
| `planAskFirst`, `planFactsOnly`, `decideFactsOnly` | `factsOnly.ts`; edge ~9497 | `planFinal` |
| `thinQuestion` and the thin-stop question | `factsOnly.ts`; edge ~18581 | The thin stop never asks |
| Generic fallback inside `needsFor` ("What is the moment behind…") | `factsOnly.ts` | Filtered by `GENERIC_QUESTION`; delete the fallback line when `needsFor` has no other caller |
| `chooseStory` call sites, `restingStoryIds`, `fittingStoryIds`, the "other fitting stories rest" block | edge ~9468, ~10894–10915 | `selectStories` (it calls `chooseStory`, which stays) |
| "THE STORY OF THIS SCRIPT" and 70–90 word lines | edge, the `else` branch after `if (finalNow()) {` in the layers block | `renderBeatPlan` |
| `traceAndCut`, `traceHooks` | `factsOnly.ts`; edge ~18507; worker `applyFactsOnly` | `checkAgainstPlan` |
| `finalCheck` | `factsOnly.ts`; edge ~18547; worker | `checkAgainstPlan` |
| `assembleFromMaterial` | `factsOnly.ts`; edge ~18555 | Restore inside `checkAgainstPlan` |
| `dropRepeatedOpening`, `openingOf` | `factsOnly.ts`; edge ~18526 | Rotation at the story choice |
| `storyIdOfItem` | `factsOnly.ts` | The plan carries each beat's story |
| `readinessUnderFactsOnly.ts` | shared | Goes with the readiness questions in section 1 |

## 3. Shared, keep

- `writerItems`, `styleItems`, `backgroundItems`, `renderFactsOnlyBlock` (the layers), `resolveSourceIds`.
- `relevantItems`, `needsFor` (gap questions), `pieceQuestion`, `knownPieces`, `questionRulesOk`, `QUESTION_BANNED`, `closedKeysFrom`.
- `chooseStory`, `eventFit`.
- `addedBeyond`, `feelingsOf`, `productScope`, `otherProductWords`, `ctaCheck`, `numbersOf`, `statesAFact`, `ignoreWordsOf`.
- `polishFactsOnly`, `scriptThin`, `thinNextSteps`, `thinStopBody`, `missingNeedKinds`.
- `finalWriter.ts` (all of it).
- The answer store at the top of the gap layer (answers saved before anything can fail) and `question_asks`.
- The worker's "never fewer lines than the server approved" restore.

## 4. Order to remove in

1. After the final writer is on for everyone: turn `FACTS_ONLY_WRITER` off for good and delete section 2. Every site is an `else` branch of `finalNow()` or sits behind `!finalNow()`.
2. Then make `finalNow()` unconditional for a release, watch it, and delete section 1 one row at a time. Each row has its own tests (`*.disconnect.test.ts`) that name the wiring; delete the test with the code.
3. Last: fold `factsOnlyNow()` into `finalNow()` and rename the `fo*` state.

## 5. Tests that pin the old paths (delete with their code)

- `disconnect/factsOnly.disconnect.test.ts`, `factsOnly*.test.ts`, `compare3ProofFixes.test.ts`, `finalCheckCompare2.test.ts` (its 12 defects are replayed against the new check in `finalWriterPlan.test.ts`, which imports `itemsFor` from it: move that helper first).
- `disconnect/storyFirst.disconnect.test.ts`, `lengthBudget.disconnect.test.ts`, `qualityController.disconnect.test.ts`, `relevantRefill.disconnect.test.ts`, `materialFloor.disconnect.test.ts`.
