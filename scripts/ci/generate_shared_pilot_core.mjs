#!/usr/bin/env node
// ONE SOURCE, MECHANICALLY COPIED — NEVER RETYPED.
//
// The edge runtime cannot import scripts/ from inside the functions bundle, and
// this repo has been bitten by the alternative: label-packet.mjs kept its own
// copy of a rate helper, the copy kept the 500%-of-a-different-population bug
// after the original was fixed, and its selftest passed against stale code.
//
// So the Deno copies are GENERATED, and CI regenerates and diffs them. A drifted
// copy is a failing check, not a surprise in production.
//
//   node scripts/ci/generate_shared_pilot_core.mjs          # write
//   node scripts/ci/generate_shared_pilot_core.mjs --check  # fail if stale
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const SOURCES = [
  ['scripts/owner-console.mjs', 'supabase/functions/_shared/ownerConsole.ts'],
  // ⚠️ THE HOOK CONTRACT, COPIED RATHER THAN RE-TYPED AS AN `…Inline` HELPER.
  // The writer's ≤12-word hook rule needs a check on BOTH sides: the shared
  // package (tested, imported by the web app) and the edge function that
  // actually repairs the hooks. Every other two-copy rule in this repo is hand
  // written under the `…Inline` convention and guarded by a parity test that
  // compares the shipped sources — which works, and which is strictly weaker
  // than not having two authors at all. This file exists because a hand copy
  // once kept a bug after the original was fixed; the hook contract gets the
  // mechanism rather than the convention.
  //
  // ⚖️ THE SOURCE IS TYPESCRIPT AND THAT IS FINE. The copy is `@ts-nocheck`ed
  // like every other generated file, and the module has no imports to rewrite.
  ['packages/shared/src/script/hookContract.ts', 'supabase/functions/_shared/hookContract.ts'],
  ['packages/shared/src/script/blueprintCharge.ts', 'supabase/functions/_shared/blueprintCharge.ts'],
  ['packages/shared/src/script/craftBeats.ts', 'supabase/functions/_shared/craftBeats.ts'],
  // The beat writer (plan §33 item 6) and the beat budgets the QC shares.
  ['packages/shared/src/script/beatBudgets.ts', 'supabase/functions/_shared/beatBudgets.ts'],
  ['packages/shared/src/script/beatWriterMap.ts', 'supabase/functions/_shared/beatWriterMap.ts'],
  ['packages/shared/src/script/beatPrompt.ts', 'supabase/functions/_shared/beatPrompt.ts'],
  ['packages/shared/src/script/emphasis.ts', 'supabase/functions/_shared/emphasis.ts'],
  ['packages/shared/src/script/beatAsk.ts', 'supabase/functions/_shared/beatAsk.ts'],
  ['packages/shared/src/script/questionSharpen.ts', 'supabase/functions/_shared/questionSharpen.ts'],
  ['packages/shared/src/script/scanQuestions.ts', 'supabase/functions/_shared/scanQuestions.ts'],
  ['packages/shared/src/script/shotLabel.ts', 'supabase/functions/_shared/shotLabel.ts'],
  // ⚠️ THE PHYSICAL-DIRECTION TAXONOMY, GENERATED FOR THE REASON THE HOOK
  // CONTRACT IS. This table decides whether a creator is told to hold her own
  // product or a glass of water she does not sell, and the rule that matters
  // most in it — `showability: NEVER` means ZERO handling cues — is exactly the
  // kind of line a hand copy keeps after the original is fixed.
  ['packages/shared/src/script/performanceDirection.ts', 'supabase/functions/_shared/performanceDirection.ts'],
  ['packages/shared/src/script/transcriptReferencePoints.ts', 'supabase/functions/_shared/transcriptReferencePoints.ts'],
  ['packages/shared/src/scanCeiling.ts', 'supabase/functions/_shared/scanCeiling.ts'],
  ['packages/shared/src/brandTruthPrompt.ts', 'supabase/functions/_shared/brandTruthPrompt.ts'],
  ['packages/shared/src/script/repetition.ts', 'supabase/functions/_shared/repetition.ts'],
  // ⚠️ FIX 1 (Wave 1). The reference-copying check. Generated rather than
  // retyped so the writer path's `≥6-content-word` threshold and the tested
  // module agree by construction — a hand copy is exactly how the 2026-08-26
  // Run D evidence (verbatim reference sentences at fidelity="loose") would
  // survive its own fix.
  ['packages/shared/src/script/phraseOverlap.ts', 'supabase/functions/_shared/phraseOverlap.ts'],
  // ⚠️ THE FIDELITY→EXPOSURE BUDGET. Generated rather than retyped for the same
  // reason as `phraseOverlap` beside it: this table is what decides how much of
  // the reference's verbatim speech reaches the writer, and a hand copy that
  // drifted upward would silently restore the unconditional 6,000 characters
  // that produced the Run A / Run D leaks — while the tested module still
  // reported the fix as present.
  ['packages/shared/src/script/referenceExposure.ts', 'supabase/functions/_shared/referenceExposure.ts'],
  // ⚠️ FIX 2 (Wave 1). The CTA-entity check. Generated rather than retyped so
  // the writer path's fallback-trigger condition and the tested module agree
  // by construction — a hand copy is exactly how the Run C evidence (a CTA
  // naming the reference creator's own company, "Acquisition.com") would
  // survive its own fix.
  ['packages/shared/src/script/ctaEntity.ts', 'supabase/functions/_shared/ctaEntity.ts'],
  // ⚠️ FIX 3 (Wave 1). The hook-entity check. Generated rather than retyped so
  // the writer path's demotion condition and the tested module agree by
  // construction — a hand copy is exactly how Run A's "revenue was stagnant"
  // and Run D's "we do over a million in revenue" / "stop blaming your churn"
  // would survive their own fix.
  ['packages/shared/src/script/hookEntity.ts', 'supabase/functions/_shared/hookEntity.ts'],
  ['packages/shared/src/script/advisoryRead.ts', 'supabase/functions/_shared/advisoryRead.ts'],
  // Record-only copy of the writer's raw draft for the offline replay guard.
  ['packages/shared/src/script/writerRaw.ts', 'supabase/functions/_shared/writerRaw.ts'],
  // ⚠️ FIX 8b. The trigger the edge function's judge call must obey — "2+
  // substantive soft beats", never the payoff branch G20 forbids. Generated
  // rather than retyped so the edge call site and the tested rule are the
  // same code, not two authors of one blind-tested boundary.
  ['packages/shared/src/script/semanticRepetition.ts', 'supabase/functions/_shared/semanticRepetition.ts'],
  // ⚠️ FIX 4 (Wave 2). The shot-list <-> teleprompter resync. Generated
  // rather than retyped so the edge function that ships the blueprint and
  // the tested module agree by construction — a hand copy is exactly how
  // run A/B/C's shot-list drift (see liveRunFixtures.test.ts §4) would
  // survive its own fix. `silentBeat.ts` is copied alongside it because the
  // resync reuses `isSilentBeat` rather than a second marker check.
  ['packages/shared/src/script/silentBeat.ts', 'supabase/functions/_shared/silentBeat.ts'],
  ['packages/shared/src/script/shotListSync.ts', 'supabase/functions/_shared/shotListSync.ts'],
  // One camera per beat, decided from what the beat does (audit 2026-10-03 Part 12).
  ['packages/shared/src/script/beatCamera.ts', 'supabase/functions/_shared/beatCamera.ts'],
  // Master fix doc Fix A: the hard personal-use gate, one tested copy.
  ['packages/shared/src/script/personalUseGate.ts', 'supabase/functions/_shared/personalUseGate.ts'],
  // Owner's grain addendum: never smooth her own words.
  ['packages/shared/src/script/grainRule.ts', 'supabase/functions/_shared/grainRule.ts'],
  // Writer deadline + degraded path (panel-current-7).
  ['packages/shared/src/script/writerDeadline.ts', 'supabase/functions/_shared/writerDeadline.ts'],
  // Async polish (owner decision 2, reliability first): edge deadline + worker polish step.
  ['packages/shared/src/script/asyncPolish.ts', 'supabase/functions/_shared/asyncPolish.ts'],
  ['packages/shared/src/script/writerTimeout.ts', 'supabase/functions/_shared/writerTimeout.ts'],
  ['packages/shared/src/script/asyncPolish.ts', 'worker/src/generated/asyncPolish.ts'],
  // Views back from the platforms (social function stats sync).
  ['packages/shared/src/socialStats.ts', 'supabase/functions/_shared/socialStats.ts'],
  ['packages/shared/src/postQuestions.ts', 'supabase/functions/_shared/postQuestions.ts'],
  ['packages/shared/src/outstand.ts', 'supabase/functions/_shared/outstand.ts'],
  // Calendar (per-platform state, moving a post) + Results (T22 retention).
  ['packages/shared/src/postCalendar.ts', 'supabase/functions/_shared/postCalendar.ts'],
  // Owner-folder check for service-role storage reads (security audit #2/#3: `../` escaped the prefix check).
  ['packages/shared/src/storagePath.ts', 'supabase/functions/_shared/storagePath.ts'],
  ['packages/shared/src/storagePath.ts', 'worker/src/generated/storagePath.ts'],
  // Credit refill rule for billing-webhook (security audit #5).
  ['packages/shared/src/billingRefill.ts', 'supabase/functions/_shared/billingRefill.ts'],
  ['packages/shared/src/script/actionPacing.ts', 'supabase/functions/_shared/actionPacing.ts'],
  ['packages/shared/src/customerReviews.ts', 'supabase/functions/_shared/customerReviews.ts'],
  ['packages/shared/src/script/voiceGate.ts', 'supabase/functions/_shared/voiceGate.ts'],
  // The voice card: built from her own samples, scored deterministically (owner: the generic AI voice is a bug).
  ['packages/shared/src/script/voice/voiceCard.ts', 'supabase/functions/_shared/voiceCard.ts'],
  // Panel-10: the voice card at the worker's async polish step.
  ['packages/shared/src/script/voice/voiceCard.ts', 'worker/src/generated/voiceCard.ts'],
  // ⚠️ FIX 5 (Wave 2). The retention-map <-> final-script resync. Generated
  // rather than retyped for the same reason as shotListSync.ts just above —
  // a hand copy is exactly how the coaching panel's drift from the shipped
  // script (see liveRunFixtures.test.ts §5) would survive its own fix.
  ['packages/shared/src/script/retentionMapSync.ts', 'supabase/functions/_shared/retentionMapSync.ts'],
  // ⚠️ THE OTHER HALF OF THE SAME CARD. `why_it_works` renders as green ticks
  // directly above the retention map on Result, from the same one model call,
  // and was the last list still describing the REFERENCE video rather than the
  // script the creator is about to film. Generated, not retyped, for the reason
  // directly above.
  ['packages/shared/src/script/whyItWorksSync.ts', 'supabase/functions/_shared/whyItWorksSync.ts'],
  // ⚠️ FIX 7 (Wave 3). The setup-letter <-> description resync. Generated
  // rather than retyped for the same reason as shotListSync.ts above — a
  // hand copy is exactly how run A-D's comma-split, repeating, non-
  // deterministic setup letters (see liveRunFixtures.test.ts §7) would
  // survive its own fix.
  ['packages/shared/src/script/setupLabelSync.ts', 'supabase/functions/_shared/setupLabelSync.ts'],
  // ⚠️ FIX 8 (bakery). "A hook must name something" — two production hooks
  // shipped as the RECOMMENDED option naming nothing at all. Generated rather
  // than retyped for the same reason as shotListSync.ts above.
  ['packages/shared/src/script/hookSubject.ts', 'supabase/functions/_shared/hookSubject.ts'],
  // ⚠️ ITEMS 32-38 (script integrity). Story rotation and the post-generation
  // integrity pass — generated, not retyped, for the reason at the top.
  ['packages/shared/src/script/storyRotation.ts', 'supabase/functions/_shared/storyRotation.ts'],
  // The privacy guard: one rule for every door into the writer, and the final check.
  ['packages/shared/src/script/privacyGuard.ts', 'supabase/functions/_shared/privacyGuard.ts'],
  ['packages/shared/src/script/lineSources.ts', 'supabase/functions/_shared/lineSources.ts'],
  // Unpicked products and follow asks: the final script is held to both rules.
  ['packages/shared/src/script/scriptRules.ts', 'supabase/functions/_shared/scriptRules.ts'],
  // The shown half of each beat: the job, its default shot, and the audit (owner spec 2026-10-01).
  ['packages/shared/src/script/shownJob.ts', 'supabase/functions/_shared/shownJob.ts'],
  // Show-it beat + close_up shots (trial, 2026-10-08): one decision, both sides.
  ['packages/shared/src/script/showItBeat.ts', 'supabase/functions/_shared/showItBeat.ts'],
  // How she shows the product, scene by scene (owner 10 Dec): one table for every caller.
  ['packages/shared/src/script/productShots.ts', 'supabase/functions/_shared/productShots.ts'],
  // ⚖️ ONE WAY PER JOB (clean-up, 10 Dec). These eight were hand-kept copies,
  // each held to its source by its own parity script. The copier makes them
  // the same mechanism as everything above, so there is one way a shared rule
  // reaches the edge. writerInput stays hand-kept: its edge copy is a
  // deliberate subset (slot machinery only), checked by check_resolver_parity.
  ['packages/shared/src/brandTruth.ts', 'supabase/functions/_shared/brandTruth.ts'],
  // Clean-up 10 Dec (one copy): these four replaced hand-kept mirrors in
  // generate-blueprint (CMP_*, packagingPromptLine, the writer-entity rule and
  // the sell-without-target check).
  ['packages/shared/src/comparativeClaim.ts', 'supabase/functions/_shared/comparativeClaim.ts'],
  ['packages/shared/src/voiceMetrics.ts', 'supabase/functions/_shared/voiceMetrics.ts'],
  ['packages/shared/src/writerEntities.ts', 'supabase/functions/_shared/writerEntities.ts'],
  ['packages/shared/src/creativeDecisionPlan.ts', 'supabase/functions/_shared/creativeDecisionPlan.ts'],
  ['packages/shared/src/claimStrength.ts', 'supabase/functions/_shared/claimStrength.ts'],
  ['packages/shared/src/containerTemplates.ts', 'supabase/functions/_shared/containerTemplates.ts'],
  ['packages/shared/src/factPlacement.ts', 'supabase/functions/_shared/factPlacement.ts'],
  ['packages/shared/src/knowledgeResolver.ts', 'supabase/functions/_shared/knowledgeResolver.ts'],
  ['packages/shared/src/scriptValidator.ts', 'supabase/functions/_shared/scriptValidator.ts'],
  ['packages/shared/src/speechPolish.ts', 'supabase/functions/_shared/speechPolish.ts'],
  ['packages/shared/src/script/testAccount.ts', 'supabase/functions/_shared/testAccount.ts'],
  ['packages/shared/src/script/softwareClose.ts', 'supabase/functions/_shared/softwareClose.ts'],
  // One item format + slot map (plan 0.1/0.2): edge and worker read facts the same way.
  ['packages/shared/src/script/itemFormat.ts', 'supabase/functions/_shared/itemFormat.ts'],
  ['packages/shared/src/script/angleFit.ts', 'supabase/functions/_shared/angleFit.ts'],
  // ANGLE_TEMPLATES: the question plan words her slot with the angle's template.
  ['packages/shared/src/script/questionLadder.ts', 'supabase/functions/_shared/questionLadder.ts'],
  ['packages/shared/src/script/questionUsefulness.ts', 'supabase/functions/_shared/questionUsefulness.ts'],
  // The question engine (plan v7.1 §3): two questions about this request's gaps.
  ['packages/shared/src/script/questionEngine.ts', 'supabase/functions/_shared/questionEngine.ts'],
  // Advisor labels 28 Oct: copied outside text, repeated stories, spoken filler.
  ['packages/shared/src/script/scriptHygiene.ts', 'supabase/functions/_shared/scriptHygiene.ts'],
  ['packages/shared/src/script/featureClaims.ts', 'supabase/functions/_shared/featureClaims.ts'],
  ['packages/shared/src/script/productFactScope.ts', 'supabase/functions/_shared/productFactScope.ts'],
  ['packages/shared/src/script/questionLadder.ts', 'supabase/functions/_shared/questionLadder.ts'],
  // Realistic panel mode (plan v6.8 §34): cost_mode, pain-map validation, page-read policy. Test/panel only.
  ['packages/shared/src/script/realisticPanel.ts', 'supabase/functions/_shared/realisticPanel.ts'],
  // Showability inferred from the product itself (trial, in memory only).
  ['packages/shared/src/script/inferShowability.ts', 'supabase/functions/_shared/inferShowability.ts'],
  ['packages/shared/src/script/scriptFamily.ts', 'supabase/functions/_shared/scriptFamily.ts'],
  ['packages/shared/src/script/ideaQuestions.ts', 'supabase/functions/_shared/ideaQuestions.ts'],
  ['packages/shared/src/script/factPurpose.ts', 'supabase/functions/_shared/factPurpose.ts'],
  ['packages/shared/src/script/arcShape.ts', 'supabase/functions/_shared/arcShape.ts'],
  ['packages/shared/src/script/blueprintFinish.ts', 'supabase/functions/_shared/blueprintFinish.ts'],
  ['packages/shared/src/script/knowledgeRouter.ts', 'supabase/functions/_shared/knowledgeRouter.ts'],
  ['packages/shared/src/script/questionSpecs.ts', 'supabase/functions/_shared/questionSpecs.ts'],
  ['packages/shared/src/script/roleClaims.ts', 'supabase/functions/_shared/roleClaims.ts'],
  ['packages/shared/src/script/answerGate.ts', 'supabase/functions/_shared/answerGate.ts'],
  ['packages/shared/src/script/beatCleanup.ts', 'supabase/functions/_shared/beatCleanup.ts'],
  // Robot-phrase blacklist + spoken cadence (owner A4), and the outside-item relevance cut.
  ['packages/shared/src/script/robotPhrases.ts', 'supabase/functions/_shared/robotPhrases.ts'],
  ['packages/shared/src/script/outsideSelect.ts', 'supabase/functions/_shared/outsideSelect.ts'],
  // Release flags (owner rule): per-component stage, rollout and kill switch. Default S0 = today's trialOn.
  ['packages/shared/src/script/releaseFlags.ts', 'supabase/functions/_shared/releaseFlags.ts'],
  // The canary switch (Fast Path v1 Track B): one server-side account allowlist + one kill switch.
  ['packages/shared/src/script/canary.ts', 'supabase/functions/_shared/canary.ts'],
  // S1 shadow runner (pure part) and the rollback monitor's rules (docs/release/shadow-and-flags.md §3, §6).
  ['packages/shared/src/script/noStoryEvents.ts', 'supabase/functions/_shared/noStoryEvents.ts'],
  // Story first: her named story told verbatim, once (owner, panel-current-5; trial).
  ['packages/shared/src/script/storyFirst.ts', 'supabase/functions/_shared/storyFirst.ts'],
  // Niche labels after the privacy scrub (owner 13 Oct): lookup vs prompt values.
  ['packages/shared/src/script/nicheLabels.ts', 'supabase/functions/_shared/nicheLabels.ts'],
  ['packages/shared/src/script/novelDetail.ts', 'supabase/functions/_shared/novelDetail.ts'],
  ['packages/shared/src/script/blueprintCompliance.ts', 'supabase/functions/_shared/blueprintCompliance.ts'],
  ['packages/shared/src/script/lineRepeat.ts', 'supabase/functions/_shared/lineRepeat.ts'],
  ['packages/shared/src/script/productSlots.ts', 'supabase/functions/_shared/productSlots.ts'],
  ['packages/shared/src/script/askRelevance.ts', 'supabase/functions/_shared/askRelevance.ts'],
  ['packages/shared/src/script/materialFloor.ts', 'supabase/functions/_shared/materialFloor.ts'],
  ['packages/shared/src/script/factConflicts.ts', 'supabase/functions/_shared/factConflicts.ts'],
  ['packages/shared/src/script/ctaAllocation.ts', 'supabase/functions/_shared/ctaAllocation.ts'],
  ['packages/shared/src/script/recentlySaid.ts', 'supabase/functions/_shared/recentlySaid.ts'],
  ['packages/shared/src/script/scriptIntegrity.ts', 'supabase/functions/_shared/scriptIntegrity.ts'],
  // Provenance (brief 1.4): which knowledge ids fed each sentence. Ids only.
  ['packages/shared/src/script/provenance.ts', 'supabase/functions/_shared/provenance.ts'],
  // Invented causes + subject-only topics (brief 2.8).
  ['packages/shared/src/script/inventedCause.ts', 'supabase/functions/_shared/inventedCause.ts'],
  // Support check (brief 2.17): per-sentence support, shadow; counts logged only.
  ['packages/shared/src/script/supportCheck.ts', 'supabase/functions/_shared/supportCheck.ts'],
  // The zero-invention gate (design v1 Part A): ledger, rules, judge prompt/parser, repairs. Trial only.
  ['packages/shared/src/script/inventionGate.ts', 'supabase/functions/_shared/inventionGate.ts'],
  // Goal fidelity: rebuttal framing, promotion gating, CTA-per-goal, shot-list
  // claim diff. Generated for the same reason as scriptIntegrity just above.
  ['packages/shared/src/script/goalFidelity.ts', 'supabase/functions/_shared/goalFidelity.ts'],
  // ⚠️⚠️ THE CAPTION CLASSIFIER, GENERATED INTO THE WORKER, AND THE REASON IS A
  // CORPUS THAT STOPPED GROWING. `caption_shape` had exactly ONE writer —
  // `scripts/backfill-caption-shapes.ts`, a manual script an operator runs by
  // hand — so classification froze on 2026-09-10 at 596 rows while the table
  // grew to 6,423. 397 cards were never processed at all. The shape block in
  // `generate-blueprint` reads that column on EVERY generation, so a reader on
  // a live path was being fed a snapshot nobody was refreshing.
  //
  // ⚖️ AND THE SCRIPT'S OWN HEADER EXPLAINS WHY IT WAS A SCRIPT: the worker may
  // not import `@twinai/shared`, so a worker job would need a SECOND COPY of
  // eight regexes behind a parity test — and 0196 warns that a corpus quietly
  // mixing two vocabularies is unrecoverable. That argument is correct about a
  // HAND copy. This mechanism is the one thing it does not apply to: the copy is
  // generated, CI fails on a diff, and there is still exactly one author.
  ['packages/shared/src/assessed.ts', 'worker/src/generated/assessed.ts'],
  ['packages/shared/src/corpus/captionShape.ts', 'worker/src/generated/captionShape.ts'],
  // Learning loops (owner, 10 Dec): the worker precomputes the niche vocabulary the writer reads.
  ['packages/shared/src/corpus/nicheBucket.ts', 'worker/src/generated/nicheBucket.ts'],
  ['packages/shared/src/corpus/nicheVocabulary.ts', 'worker/src/generated/nicheVocabulary.ts'],
  // What Twin has learned from her: one rule set for the worker (learner) and the edge (writer).
  ['packages/shared/src/script/creatorLessons.ts', 'worker/src/generated/creatorLessons.ts'],
  // The shot list is re-derived from the script after the viewers' line rewrite too (round 3, 2.2).
  ['packages/shared/src/script/silentBeat.ts', 'worker/src/generated/silentBeat.ts'],
  ['packages/shared/src/script/shotListSync.ts', 'worker/src/generated/shotListSync.ts'],
  // The zero-invention gate: the worker's invention_recheck re-runs the edge's exact gate.
  ['packages/shared/src/script/inventionGate.ts', 'worker/src/generated/inventionGate.ts'],
  // The Using list's block list (trial): the edge filters the writer's items, the worker its refill pool.
  ['packages/shared/src/script/usingBlock.ts', 'supabase/functions/_shared/usingBlock.ts'],
  ['packages/shared/src/script/usingBlock.ts', 'worker/src/generated/usingBlock.ts'],
  ['packages/shared/src/script/beatCamera.ts', 'worker/src/generated/beatCamera.ts'],
  ['packages/shared/src/script/storyRotation.ts', 'worker/src/generated/storyRotation.ts'],
  ['packages/shared/src/script/passages.ts', 'worker/src/generated/passages.ts'],
  // Plan v7.1 WP4: the story classifier, run by the re-mine when STORY_CLASSIFY=on.
  ['packages/shared/src/script/storyClassify.ts', 'worker/src/generated/storyClassify.ts'],
  ['packages/shared/src/script/privacyGuard.ts', 'worker/src/generated/privacyGuard.ts'],
  // The test-viewer rewrite is held to the same unpicked-product / follow-ask rules (audit 2026-10-01 S1).
  ['packages/shared/src/script/scriptFamily.ts', 'worker/src/generated/scriptFamily.ts'],
  ['packages/shared/src/script/ideaQuestions.ts', 'worker/src/generated/ideaQuestions.ts'],
  ['packages/shared/src/script/factPurpose.ts', 'worker/src/generated/factPurpose.ts'],
  ['packages/shared/src/script/creatorLessons.ts', 'supabase/functions/_shared/creatorLessons.ts'],
  // Which lessons reach the writer: human first, test viewers capped, synthetic dropped (brief 1.2).
  ['packages/shared/src/script/lessonSelect.ts', 'supabase/functions/_shared/lessonSelect.ts'],
  ['packages/shared/src/postQuestions.ts', 'worker/src/generated/postQuestions.ts'],
  // Her corrections reach storage (worker) and are enforced on the script (edge) — batch audit 2026-10-03.
  ['packages/shared/src/script/corrections.ts', 'worker/src/generated/corrections.ts'],
  ['packages/shared/src/script/corrections.ts', 'supabase/functions/_shared/corrections.ts'],
  // Another product's price or size never reaches this product's script (batch audit 2026-10-03).
  ['packages/shared/src/script/offerScope.ts', 'supabase/functions/_shared/offerScope.ts'],
  // The late guards as one check, run on the extension's output and at the finish (part-4 batch 2026-10-04).
  ['packages/shared/src/script/lateGuards.ts', 'supabase/functions/_shared/lateGuards.ts'],
  // Script templates T1/T3/T4 as data + slot filling and checks (quality sprint stage 2, trial only).
  // The sources live one folder down; their `../x.js` imports flatten to the sibling copy.
  ['packages/shared/src/script/templates/templateData.ts', 'supabase/functions/_shared/templateData.ts'],
  ['packages/shared/src/script/templates/scriptTemplates.ts', 'supabase/functions/_shared/scriptTemplates.ts'],
  ['packages/shared/src/script/templates/templateSkeleton.ts', 'supabase/functions/_shared/templateSkeleton.ts'],
  // Duration profile from how much material is on file (owner, panel-current-5; trial).
  ['packages/shared/src/script/templates/durationFromMaterial.ts', 'supabase/functions/_shared/durationFromMaterial.ts'],
  // The planner: one spine per script (Phase 4.1, trial only). One folder down like the templates;
  // its `../x.js` and `../templates/x.js` imports flatten to the sibling copies.
  ['packages/shared/src/script/planner/spinePlanner.ts', 'supabase/functions/_shared/spinePlanner.ts'],
  // The spine contract (A6, trial only): spine beats, the objection move, title inherits the hook.
  ['packages/shared/src/script/planner/spineContract.ts', 'supabase/functions/_shared/spineContract.ts'],
  // The writer receives the loop (plan v7.1 WP6-8): her answers, pillars, voice and the house structure.
  ['packages/shared/src/script/planner/writerLoop.ts', 'supabase/functions/_shared/writerLoop.ts'],
  // Packaging keeps the promise (plan v5.1 item G, trial only): titles/captions inherit the shipped hook.
  ['packages/shared/src/script/planner/packagingPromise.ts', 'supabase/functions/_shared/packagingPromise.ts'],
  // Plan B (owner decision 5, trial only): the code-assembled, line-sourced script body.
  ['packages/shared/src/script/planner/planBAssembly.ts', 'supabase/functions/_shared/planBAssembly.ts'],
  // Spine completeness + ending (craft rubric v1 C/F; trial, test accounts, DEFAULT OFF): SPINE_COMPLETE at the edge, POLISH_REORDER in the worker.
  ['packages/shared/src/script/planner/spineComplete.ts', 'supabase/functions/_shared/spineComplete.ts'],
  ['packages/shared/src/script/planner/spineComplete.ts', 'worker/src/generated/spineComplete.ts'],
  // Hook shape library as data (hook-and-spine plan, hook engine step 1). Not wired yet.
  ['packages/shared/src/script/hooks/hookShapes.ts', 'supabase/functions/_shared/hookShapes.ts'],
  ['packages/shared/src/script/hooks/hookEngine.ts', 'supabase/functions/_shared/hookEngine.ts'],
  // Deterministic writer guards + picked-hook wiring (panel-current-5, trial only).
  ['packages/shared/src/script/writerGuards.ts', 'supabase/functions/_shared/writerGuards.ts'],
  // CHECK THIS LINE (backlog d, trial only): the worker builds check_lines, the edge applies a decision.
  ['packages/shared/src/script/checkLines.ts', 'supabase/functions/_shared/checkLines.ts'],
  ['packages/shared/src/script/checkLines.ts', 'worker/src/generated/checkLines.ts'],
  // Craft + hook judges (craft rubric v1): deterministic, unpaid; best-of-N on the hedge drafts (BEST_OF_N_JUDGE, default off).
  ['packages/shared/src/script/hookJudge.ts', 'supabase/functions/_shared/hookJudge.ts'],
  ['packages/shared/src/script/craftJudge.ts', 'supabase/functions/_shared/craftJudge.ts'],
  // W12.2 creator type rules and niche packs (CREATOR_TYPE_RULES, NICHE_PACKS; both default off).
  // The rules JSON is rendered as a TS default export so the edge needs no JSON import.
  ['packages/shared/src/creator/creatorTypeRules.json', 'supabase/functions/_shared/creatorTypeRulesData.ts'],
  ['packages/shared/src/creator/writerGuidance.ts', 'supabase/functions/_shared/writerGuidance.ts'],
  ['packages/shared/src/creator/nichePackRegistry.ts', 'supabase/functions/_shared/nichePackRegistry.ts'],
  // ⚖️ THE QUALITY CONTROLLER (plan v6.8 §33) runs last, in the worker, after
  // the gate and the polish; the edge holds the profile switch. The judge it
  // uses for best-of-N is mirrored to the worker beside it.
  ['packages/shared/src/script/qualityProfile.ts', 'supabase/functions/_shared/qualityProfile.ts'],
  // Shared with the beat writer (#1338) and the A2 structure checks (#1339): copied identically.
  ['packages/shared/src/script/beatBudgets.ts', 'supabase/functions/_shared/beatBudgets.ts'],
  ['packages/shared/src/script/beatBudgets.ts', 'worker/src/generated/beatBudgets.ts'],
  ['packages/shared/src/script/structureChecks.ts', 'supabase/functions/_shared/structureChecks.ts'],
  ['packages/shared/src/script/structureChecks.ts', 'worker/src/generated/structureChecks.ts'],
  ['packages/shared/src/script/planner/qualityController.ts', 'supabase/functions/_shared/qualityController.ts'],
  ['packages/shared/src/script/hookJudge.ts', 'worker/src/generated/hookJudge.ts'],
  ['packages/shared/src/script/craftJudge.ts', 'worker/src/generated/craftJudge.ts'],
  ['packages/shared/src/script/planner/qualityController.ts', 'worker/src/generated/qualityController.ts'],
  // Panel 13b (9 Nov): the panel-only final pass, last on the edge and after the QC in the worker.
  ['packages/shared/src/script/panelFinalPass.ts', 'supabase/functions/_shared/panelFinalPass.ts'],
  ['packages/shared/src/script/panelFinalPass.ts', 'worker/src/generated/panelFinalPass.ts'],
  ['packages/shared/src/script/scriptHygiene.ts', 'worker/src/generated/scriptHygiene.ts'],
  ['packages/shared/src/script/productFactScope.ts', 'worker/src/generated/productFactScope.ts'],
  // SCRIPT_CLEANUP_V1 (panel 13c, default off): URL-safe splitting and the cut-only cleanup.
  ['packages/shared/src/script/urlSafe.ts', 'supabase/functions/_shared/urlSafe.ts'],
  ['packages/shared/src/script/urlSafe.ts', 'worker/src/generated/urlSafe.ts'],
  ['packages/shared/src/script/scriptCleanupV1.ts', 'supabase/functions/_shared/scriptCleanupV1.ts'],
  ['packages/shared/src/script/scriptCleanupV1.ts', 'worker/src/generated/scriptCleanupV1.ts'],
  // FACTS_ONLY_WRITER (panel 14, default off): her whole material, every line traced, stop and ask.
  ['packages/shared/src/script/meaningOverlap.ts', 'supabase/functions/_shared/meaningOverlap.ts'],
  ['packages/shared/src/script/meaningOverlap.ts', 'worker/src/generated/meaningOverlap.ts'],
  ['packages/shared/src/script/lineSources.ts', 'worker/src/generated/lineSources.ts'],
  ['packages/shared/src/script/factsOnly.ts', 'supabase/functions/_shared/factsOnly.ts'],
  ['packages/shared/src/script/factsOnly.ts', 'worker/src/generated/factsOnly.ts'],
  ['packages/shared/src/script/readinessUnderFactsOnly.ts', 'supabase/functions/_shared/readinessUnderFactsOnly.ts'],
  ['packages/shared/src/script/finalWriter.ts', 'supabase/functions/_shared/finalWriter.ts'],
  ['packages/shared/src/script/finalWriter.ts', 'worker/src/generated/finalWriter.ts'],
  // Create flow v1 (spec Contract): goal map, product role, ending, request checks.
  ['packages/shared/src/script/createFlowV1.ts', 'supabase/functions/_shared/createFlowV1.ts'],
  // Set up this scene: place, light, phone, wear, what changes (owner, 10 Dec).
  ['packages/shared/src/script/sceneSetup.ts', 'supabase/functions/_shared/sceneSetup.ts'],
  // Reference topic fallback (Mirror, PR 1519): edge passes it into finalGapStep.
  ['packages/shared/src/script/referenceShape.ts', 'supabase/functions/_shared/referenceShape.ts'],
  // Worker hand copies replaced by generated ones (deep audit N1/D2/N2, 13 Dec): one source, no parity tests.
  ['packages/shared/src/transcriptSelection.ts', 'worker/src/generated/transcriptSelection.ts'],
  ['packages/shared/src/knowledgeSelection.ts', 'worker/src/generated/knowledgeSelection.ts'],
  ['packages/shared/src/knowledgeDedupe.ts', 'worker/src/generated/knowledgeDedupe.ts'],
  ['packages/shared/src/productExtraction.ts', 'worker/src/generated/productExtraction.ts'],
  ['packages/shared/src/productFreshness.ts', 'worker/src/generated/productFreshness.ts'],
  // Editor contracts (replaces worker/src/jobs directorContract, brandSnapshot, glossary hand copies).
  ['packages/shared/src/editor/catalogs.ts', 'worker/src/generated/catalogs.ts'],
  ['packages/shared/src/editor/director.ts', 'worker/src/generated/director.ts'],
  ['packages/shared/src/editor/brandSnapshot.ts', 'worker/src/generated/brandSnapshot.ts'],
  ['packages/shared/src/editor/glossary.ts', 'worker/src/generated/glossary.ts'],
  ['packages/shared/src/editor/contracts.ts', 'worker/src/generated/contracts.ts'],
  ['packages/shared/src/editor/scriptSnapshot.ts', 'worker/src/generated/scriptSnapshot.ts'],
  ['packages/shared/src/editor/capture.ts', 'worker/src/generated/capture.ts'],
  ['packages/shared/src/editor/reviewOverlay.ts', 'worker/src/generated/reviewOverlay.ts'],
  // The reference/visual extraction rules and everything they import (replaces referenceProfileTypes, referenceExtraction, visualExtractionRules hand copies).
  ['packages/shared/src/referenceExtraction.ts', 'worker/src/generated/referenceExtraction.ts'],
  ['packages/shared/src/visualExtraction.ts', 'worker/src/generated/visualExtraction.ts'],
  ['packages/shared/src/cta.ts', 'worker/src/generated/cta.ts'],
  ['packages/shared/src/profileAssembler.ts', 'worker/src/generated/profileAssembler.ts'],
  ['packages/shared/src/referenceContentProfile.ts', 'worker/src/generated/referenceContentProfile.ts'],
  ['packages/shared/src/referenceProfile.ts', 'worker/src/generated/referenceProfile.ts'],
  ['packages/shared/src/containerResolution.ts', 'worker/src/generated/containerResolution.ts'],
  ['packages/shared/src/preScriptBrief.ts', 'worker/src/generated/preScriptBrief.ts'],
  ['packages/shared/src/videoIntent.ts', 'worker/src/generated/videoIntent.ts'],
  ['packages/shared/src/authority.ts', 'worker/src/generated/authority.ts'],
  ['packages/shared/src/creatorProfileQuestions.ts', 'worker/src/generated/creatorProfileQuestions.ts'],
  ['packages/shared/src/desiredFormatModes.ts', 'worker/src/generated/desiredFormatModes.ts'],
  ['packages/shared/src/productEvidence.ts', 'worker/src/generated/productEvidence.ts'],
  ['packages/shared/src/knowledgeResolver.ts', 'worker/src/generated/knowledgeResolver.ts'],
  ['packages/shared/src/dnaProvenance.ts', 'worker/src/generated/dnaProvenance.ts'],
  ['packages/shared/src/goalFromCta.ts', 'worker/src/generated/goalFromCta.ts'],
  ['packages/shared/src/claimStrength.ts', 'worker/src/generated/claimStrength.ts'],
  ['packages/shared/src/containerTemplates.ts', 'worker/src/generated/containerTemplates.ts'],
  ['packages/shared/src/creatorKnowledge.ts', 'worker/src/generated/creatorKnowledge.ts'],
  ['packages/shared/src/slotFill.ts', 'worker/src/generated/slotFill.ts'],
  ['packages/shared/src/productEntity.ts', 'worker/src/generated/productEntity.ts'],
  ['packages/shared/src/productStories.ts', 'worker/src/generated/productStories.ts'],
  ['packages/shared/src/communityMap.ts', 'worker/src/generated/communityMap.ts'],
  ['packages/shared/src/shotGrammar.ts', 'worker/src/generated/shotGrammar.ts'],
]

/** Destinations the Node worker imports, which resolve `.js` — not Deno. */
const isWorkerDest = (to) => to.startsWith('worker/')

// ⚠️ A SHEBANG IS LEGAL ONLY ON LINE 1, AND THE HEADER PUSHES IT TO LINE 5.
// The first five sources here are library modules with no shebang, so this went
// unnoticed until pilot-db.mjs and pilot-collect.mjs — which are executable
// scripts — joined the set and produced `TS1005: ';' expected` at line 5 in
// both. Stripped rather than tolerated: the Deno copy is imported, never run.
const stripShebang = (src) => src.replace(/^#![^\n]*\n/, '')

const render = (from, src0, to = '') => {
  // A JSON data source becomes a TS module whose default export is the data.
  const src = from.endsWith('.json') ? `export default ${src0.trim()}\n` : stripShebang(src0)
  // ⚠️⚠️ THE WORKER IS NODE, NOT DENO, AND THE DEFAULT REWRITE IS BACKWARDS FOR
  // IT. Every rule below turns a relative specifier INTO `.ts`, which Node's ESM
  // resolver rejects outright. A worker copy therefore takes the opposite
  // rewrite: bare relative imports gain `.js`, and the one parent-directory
  // import this set has (`../assessed`) is flattened to its sibling copy —
  // which is why `assessed.ts` is generated beside it rather than reached for.
  if (isWorkerDest(to)) {
    return `// GENERATED FROM ${from} — DO NOT EDIT.\n`
    + `// Run: node scripts/ci/generate_shared_pilot_core.mjs\n`
    + `// Edit the source instead. CI regenerates this file and fails on a diff.\n`
    + src
      .replace(/from '\.\.\/assessed'/g, "from './assessed.js'")
      // A planner/ source imports its parent's modules as `../x.js`; the worker copies are flat siblings.
      .replace(/from\s+'\.\.\/([A-Za-z0-9_-]+)\.js'/g, (m, name) => (/\/(?:templates|planner|hooks)\//.test(from) ? `from './${name}.js'` : m))
      .replace(/(from\s+'\.\/[A-Za-z0-9_-]+)'/g, "$1.js'")
      // Inline type imports (`import('./x').T`) need the extension too.
      .replace(/import\('(\.\/[A-Za-z0-9_-]+)'\)/g, "import('$1.js')")
  }
  return `// GENERATED FROM ${from} — DO NOT EDIT.\n`
  + `// Run: node scripts/ci/generate_shared_pilot_core.mjs\n`
  + `// Edit the source instead. CI regenerates this file and fails on a diff.\n`
  + `// @ts-nocheck\n`
  + src
    // ⚠️ THE THREE KEBAB SOURCES ARE RENAMED, NOT JUST RE-EXTENSIONED, so they
    // stay explicit: the Deno copy is camelCase where the Node source is not.
    .replace(/from '\.\/pilot-core\.mjs'/g, "from './pilotCore.ts'")
    .replace(/from '\.\/pilot-db\.mjs'/g, "from './pilotDb.ts'")
    .replace(/from '\.\/d1-core\.mjs'/g, "from './d1Core.ts'")
    // ⚠️ EVERY OTHER RELATIVE IMPORT IS REWRITTEN BY RULE, NOT BY NAME, AND
    // THAT IS THE FIX. This used to be one hand-written line per import —
    // brandTruth, repetition, craftBeats, hookContract — so a NEW cross-import
    // between mirrored modules silently kept its Node `.js` specifier, which
    // Deno cannot resolve. `shotListSync.ts` picked up `./silentBeat.js` and
    // the edge deploy died on `Module not found ... Maybe change the extension
    // to '.ts'` — in the DEPLOY, which nothing was watching, not in CI. A rule
    // cannot be forgotten; a list can, and was.
    .replace(/(from\s+'\.\/[A-Za-z0-9_-]+)\.m?js'/g, "$1.ts'")
    // A source in a subfolder (script/templates/) imports its parent's modules
    // as `../x.js`; the edge copies are all flat siblings in _shared/.
    .replace(/from\s+'\.\.\/(?:templates\/)?([A-Za-z0-9_-]+)\.js'/g, (m, name) => (/\/(?:templates|planner|hooks)\//.test(from) ? `from './${name}.ts'` : m))
    // ⚖️ THE PACKAGE STYLE (extensionless `./x`) — for the sources that used to
    // be hand-kept copies. A TYPE-ONLY import is dropped: it is erased before
    // the code runs, and most of those modules have no edge copy for Deno to
    // resolve (the copy is @ts-nocheck). A VALUE import gains `.ts`, and the
    // assertion below fails the run if that sibling is not on the edge.
    .replace(/^import type \{[^}]*\} from '\.\/[A-Za-z0-9_-]+'\n/gm, '')
    .replace(/(from\s+'\.\/[A-Za-z0-9_-]+)'/g, "$1.ts'")
}

// ⚠️ AND THE RULE IS ASSERTED, because a rewrite that silently stops matching
// looks exactly like a rewrite that had nothing to do. Any relative `.js`/`.mjs`
// specifier left in a generated file is a module Deno will fail to resolve at
// deploy time, so it fails HERE instead, where someone is looking.
const unresolvableImports = (text) => {
  const out = []
  for (const m of text.matchAll(/from\s+'(\.\.?\/[^']+\.m?js)'/g)) out.push(m[1])
  for (const m of text.matchAll(/from\s+'\.\/([A-Za-z0-9_-]+)\.ts'/g)) {
    if (!existsSync(`supabase/functions/_shared/${m[1]}.ts`)) out.push(`./${m[1]}.ts (no edge copy)`)
  }
  return out
}

/** The worker's mirror image: a relative `.ts` specifier Node cannot resolve. */
const unresolvableTsImports = (text) => {
  const out = []
  for (const m of text.matchAll(/from\s+'(\.[^']*\.ts)'/g)) out.push(m[1])
  return out
}

const check = process.argv.includes('--check')
let stale = 0
for (const [from, to] of SOURCES) {
  const want = render(from, readFileSync(from, 'utf8'), to)
  let have = null
  try { have = readFileSync(to, 'utf8') } catch { /* absent counts as stale */ }
  // ⚠️ THE ASSERTION IS PER-RUNTIME, because the two are exact opposites: a
  // relative `.js` is fatal to Deno and REQUIRED by Node. Checking a worker copy
  // with the Deno rule would fail every correct file.
  const unresolvable = isWorkerDest(to) ? unresolvableTsImports(want) : unresolvableImports(want)
  if (unresolvable.length > 0) {
    console.error(`::error::${to} would import ${unresolvable.join(', ')} — Deno cannot resolve a `
      + `relative .js specifier and the edge deploy fails on "Module not found ... Maybe change `
      + `the extension to '.ts'". Fix the rewrite in this script, not the generated file.`)
    stale++
    continue
  }
  if (have === want) { console.log(`  fresh: ${to}`); continue }
  if (check) {
    console.error(`::error::${to} has drifted from ${from}. Run `
      + 'node scripts/ci/generate_shared_pilot_core.mjs and commit the result. A hand-edited copy '
      + 'is how the 500% rate bug survived its own fix.')
    stale++
  } else { writeFileSync(to, want); console.log(`  wrote: ${to}`) }
}
process.exit(stale === 0 ? 0 : 1)
