# Facts-only writer: handoff note (29 Nov 2026)

This note is for the next session, which will finish the facts-only writer. Nothing in it changes code. Items marked **verify** were not checked against the code or the dashboard while writing.

## 0. Where it stands

The owner asked for one last attempt on this writer design (option C, 28 Nov). That attempt ran as `compare-3-proof-4`. It shipped 7 of 12 scripts with a median of about 54 spoken words. The bar was 10 of 12 and 60 or more words, so it failed, and **compare-3 was never run**.

- The flags are on for test accounts only. Real creators have never seen this writer.
- The owner said not to start another fix round on this design. The next session should start from the owner's decision on what to do next, not from a new patch.

## 1. What is built and merged

| PR | State | What it changed |
|---|---|---|
| #1372 | merged | **Panel 14 fixes.** The old readiness story, angle and goal questions stand down under facts-only. A script under 40 words or 3 lines asks one specific question instead. Wrong-product facts and words are cut. Story rotation on the facts-only path. Ordinal cleanup, filler stripping and link trimming. Hooks are traced like lines. |
| #1373 | merged | **Ops only: mixed blind pack.** `panel-export` accepts `a+b` and writes one blind pack with shuffled ids. `key.json` is uploaded as its own artifact. |
| #1374 | **still open, not merged** | **Thin stop with a next step.** `next_steps` lists what to add and where (`NEXT_STEP_PLACES`, `thinNextSteps`, `missingNeedKinds`, `thinStopBody`). Its code reached main through #1377, which merged it in. **Close #1374 as superseded; do not merge it.** |
| #1375 | merged | **compare-1 advisor fixes.** The named story is never rested. Ordinals are renumbered. The thin check ignores CTA and link lines (this was reversed in #1377). Creators with no stories get one story question. Stock lines rest. Profile and niche answers are background notes only. A feeling is cut when it is not in its sentence's closest source. The export gains craft dimensions and answer use. |
| (#1376) | does not exist | — |
| #1377 | merged | **compare-3, the big one.** See the list below. |
| #1378 | merged | **Proof fixes 1.** See the list below. |
| #1379 | merged | **Proof fixes 2.** See the list below. |
| #1380 | merged | **Last attempt.** See the list below. |

#1377 added:
- An ask-first question step with "Skip and write now" (`skip_questions`, `can_skip`, a button in V2Building).
- A story-piece knowledge base (`mn:fo:piece:<story>:<piece>`, saved as `source='asked'`).
- Question rules (`questionRulesOk`, `QUESTION_BANNED`).
- `planAskFirst`, which returns ask, write or stop.
- `finalCheck`, which runs on every script on both the edge and the worker. It produces a per-line table of line, source, kept and why.
- A thin bar that counts every spoken line, CTA included.
- Cuts for profile lines, invented CTAs (DM, restock, "save this X") and orphan lines.
- Back-references moved after the line they refer to.
- Runner changes: answers by kind, a skip path on every 5th request, and new report fields (questions shown, answered, skipped and repeated; `kb_growth`; final-check totals).

#1378 added:
- `chooseStory` and `eventFit`: event-word folding plus recent-use preference.
- Other fitting stories rest for the request (the writer gets one story).
- One story per script: lines from another story, or another story's answer, are cut (`other_story`, `storyIdOfItem`).
- Her answer is inserted when unused (`answer_added`).
- A creator with no story gets one story question before any next steps.
- The QC product-fact top-up is skipped on facts-only.
- A 55-word bar, later reverted in #1379.
- Runner `panel-repeat:<n>`.

#1379 added:
- Per-creator, per-story fictional `piece_answers` in the fixture, used by the runner's `pieceAnswer`.
- The writer gets the chosen story in full plus her answers, with a 70–90 word target.
- The bar goes back to 40 words and 3 lines (`SHIP_MIN_WORDS = THIN_MIN_WORDS`).
- The worker restores the server-approved script if its cuts leave it thin or with fewer lines (`restored_server_script`).

#1380 added:
- Brevity wording removed from the writer prompt, plus schema `minItems: 6`.
- `assembleFromMaterial`, a fallback built from her own lines when the script is under 40 words.
- Orphan ordinals renumbered after the final check.

### File map

**Shared logic** lives in `packages/shared/src/script/factsOnly.ts`. That is the source of truth. Never hand-edit the generated copies:
- `supabase/functions/_shared/factsOnly.ts` (generated)
- `worker/src/generated/factsOnly.ts` (generated)

Regenerate with `node scripts/ci/generate_shared_pilot_core.mjs`; CI runs it with `--check`. The same applies to `readinessUnderFactsOnly.ts`, `storyFirst.ts`, `storyRotation.ts` and `qualityController.ts`.

**Edge** is `supabase/functions/generate-blueprint/index.ts` (about 19,000 lines). Search for `factsOnlyNow()`. The main places:

| Approx. line | What is there |
|---|---|
| ~7213 | `factsOnlyNow`, and the `foChosenStoryId`, `foStoryOf` and `foAnswerIdsOf` state |
| ~7290 | `factsOnlyGateExtras`: the job payload for the worker |
| ~9400–9475 | The gap layer: stores answers, reads `question_asks`, `chooseStory`, `planAskFirst`, ask/stop 409s |
| ~10840 | Story selection for the writer: `chooseStory`, resting, the whole material with no ten-slot cap |
| ~13240 | `renderFactsOnlyBlock`, plus the centerpiece, answer and length lines |
| ~18380–18470 | `traceAndCut` → polish → `finalCheck` → orphan polish → assembly fallback → thin stop or optional question |

**Worker** is `worker/src/jobs/inventionRecheck.ts`:
- `applyFactsOnly` runs last. It does trace, polish, `finalCheck` and orphan polish, then restores the server script when needed.
- `applyQualityController` is skipped on facts-only.

**Tests:**
- `packages/shared/src/script/__tests__/factsOnly*.test.ts`
- `finalCheckCompare2.test.ts`, with fixture `__tests__/fixtures/compare2-shipped.json` (12 defect regressions)
- `compare3ProofFixes.test.ts`
- `__tests__/disconnect/factsOnly.disconnect.test.ts`, which checks the edge wiring by reading the source text
- `worker/src/jobs/factsOnlyRestore.test.ts`

**Runner and export:**
- `scripts/ops/scriptBatch.mjs` and `scripts/ops/panelRun.mjs` (`panel14Answers`, `answerByKind`, `pieceAnswer`, `withRepeats`)
- `scripts/ops/exportPanel.mjs` and `scripts/ops/panelBlindPack.mjs` (`traceSummary`)
- Selftests: `scripts/ops/*.selftest.mjs`
- Workflows: `.github/workflows/script-batch.yml` and `panel-export.yml`

**Fixtures:**
- `scripts/ops/fixtures/fictional-panel.json`: 8 fictional creators, 87 requests, and `piece_answers` (all `fictional: true`)
- `scripts/ops/fixtures/panel14-answers.json`: exact per-request answers

**Counter guard:** every new `console.log` event must be registered in `scripts/ci/check_counter_durability.mjs`.

## 2. How the writer works today (flag on, test account)

1. **Answers stored first.** Any `readiness_answers` key starting with `mn:fo:` is saved to `creator_knowledge` with `source='asked'` and `source_ref='asked:<key>'`. This happens before anything can fail.
2. **Question step (`planAskFirst`).** It reads every `question_asks` row for her, giving the keys and wording ever shown, and her saved answers. Then:
   - **Stop:** no fitting item, no stories and no product facts. But a no-story creator first gets one specific story question, and next steps come only once that has been asked.
   - **Deepen:** a fitting story or 3+ fitting items. One question about a missing piece of the chosen story (feeling, number, when, who, result, lesson), skipping any piece already known in the text or in a saved answer.
   - **Gaps:** otherwise up to 3 questions (product fact, story, proof, number, steps, opinion).
   - **Write:** `skip_questions`, or answers present in this request.
   - Every question shown goes into `question_asks`. The 409 response carries `can_skip`.
3. **Story choice.** `chooseStory(stories, note, recentStorySupply)` picks by event fit, folding event words (threw and discarded count as one). Among stories within one point of the best fit, one not used recently wins. Every other story with any event fit rests for the request, so **the writer gets one story**.
4. **What the writer receives** (`writerItems(ledger)`, then `renderFactsOnlyBlock`):
   - **Layer 1, facts** (F refs):
     - her stories and facts (minus resting, sensitive or excluded rows, with **no ten-slot cap**);
     - her answers;
     - confirmed product facts;
     - the offer (the target product's);
     - the note.
   - **Layer 2, style:** her style note and voice samples (wording only).
   - **Layer 3, background:**
     - niche, audience and pillars;
     - profile answers (never spoken);
     - opinions (citable as opinion only);
     - audience pain themes;
     - outside research and moments (`boardMaterial`), never a source.
   - **Added lines:**
     - "THE STORY OF THIS SCRIPT" (the chosen story in full);
     - "HER ANSWERS FOR THIS STORY";
     - a 70–90 word, at-least-6-beats length line.
   - **The rest of the normal brief:** creator DNA, goal, objective contract (minus "keep it short"), duration brief (no substance cap on this path), hook rule.
   - **Schema:** `source_ids` and `layer_tag` per beat, `minItems: 6`.
5. **Model writes** once, with the normal retry.
6. **Edge passes, in order:**
   - `traceAndCut`: per-sentence source tracing, and cuts for profile, stock, invented-CTA, orphan, other-product, added-detail and moved-feeling lines;
   - `polishFactsOnly`;
   - `traceHooks`, topped up to at least 2 hooks;
   - `finalCheck`: one source per line, one story per script, answer inserted if unused, back-references moved, off-request detection;
   - orphan polish;
   - **assembly fallback** if under 40 words: story sentences, then her answers, then one product or general fact, then the offer if any;
   - **thin stop** if still under 40 words or 3 lines: refund, plus one question (the next piece of the centerpiece, else `thinQuestion`) or `next_steps`;
   - otherwise ship, with one optional question recorded for next time.
7. **Worker** (`invention_recheck` job, after the gate):
   - The polish, panel final pass and cleanup run as before. The QC is skipped.
   - `applyFactsOnly` runs `traceAndCut`, polish, `finalCheck` and orphan polish.
   - If the result is thin, or has fewer spoken lines than the server approved, **the server-approved script is restored**.

### What the old writer receives that this one does not
- The **ten-slot speakable selection** and `oneStory` rotation. Facts-only hands over all her material except resting stories, so this is a difference of selection, not of starvation.
- **Other fitting stories.** These rest for the request, so only one story reaches the writer (see section 5).
- The **word budget**, the `lengthen` passes and the payoff repair. All are off on facts-only (`word_budget: 'off'`, `lengthen: 'off'`, `payoff_repair: 'dropped'`).
- The **QC product-fact top-up** (off since #1378).
- **Substance-capped duration wording**: "write N beats and STOP" is off.
- The **old readiness questions**: story, angle, goal, screen and selected_product stand down (`readinessUnderFactsOnly.ts`).
- **Past scripts.** Both writers read recent supply for rotation. Facts-only also uses the last 3 scripts' lines (`priorLines`) only to rest repeated stock lines. **verify** whether the old writer passes prior scripts into the prompt.
- **Angle and selected options.** `foReq` for the question step uses only note, goal and product, so **angle and selected options are not used by the question step** (**verify** they reach the brief unchanged).
- **Outside extractions** reach facts-only only as background, never as a source. On the old path they could support lines.

## 3. Flags and test setup

**Flags:**
- `FACTS_ONLY_WRITER` is an edge env value set by the owner in the dashboard. `factsOnlyWriterOn(flag, trialOn)` is true only when the flag is `'on'` **and** `trialOn`, meaning a test or panel account. It is off for real creators by construction.
- The owner also referred to a second dashboard flag ("both flags") that they switch on together with this one. **verify** its name in the dashboard. It is likely the trial or quality-profile switch that makes `trialOn` true for panel accounts.
- Other levers on this path: `QUALITY_CONTROLLER` and `qualityProfile()` (QC, skipped under facts-only), `STORY_FIRST`, `LENGTH_BUDGET`.

**Test creators:** these are fictional accounts `twin-panel+<key>@panel.invalid`, seeded by `scripts/ops/seedFictionalPanel.mjs` through the workflow input `panel_seed: true`. The proof set uses four of them:

| Creator | Material |
|---|---|
| Glow Lab (`glow-lab`) | 6 experience stories (first jar, forty jars, customer email, batch notebook, patch test), 2 opinions, 1 framework; products Calm Cream and Melt Balm |
| FlowDesk (`flowdesk`) | 8 experiences, including rambling duplicates; framework "stop answering twice"; opinions; product FlowDesk |
| Clay & Kiln (`clay-kiln`) | 5 experiences (first kiln load, handles, craft-fair buyer, grinding evening, welded Tide Mug); framework; opinion; Tide Mug and Moss Bowl |
| Quiet Loom (`quiet-loom`) | **No stories on file.** Only `answers.story` ("The first scarf took a whole winter…") and the Harbor Fog Scarf facts |

**The 12-request proof set:**
- Fixture index (0-based): 4, 5, 6, 8, 10, 16, 18, 28, 29, 40, plus repeats of 6 and 28.
- Workflow group: `panel,panel-range:5-7+9+11+17+19+29-30+41,panel-repeat:7+29`. Ranges are 1-based; repeats get n = 1000 + index.
- Inputs: `panel_seed: true`, `panel_answer_mode: fixture`, budget 3.
- Every 5th request (index % 5 == 4) takes the skip path, so request 4 and request 29 skip.

**compare-3 (not run):** the same 38 requests as compare-2:
- group `panel,panel-range:5-12+17-20+29-32+34+36+38-39+41+43+45-46+49-50+52+55+57-58+60+63+67-72`
- `panel_seed: true`, fixture mode, budget 8
- then `panel-export` with `trace: true`

**Staging and merge rules:**
- Risky paths need a green `staging-integration` run on the exact head. Push the head to a `rebuild/editor-v2-*` branch, and only when nothing is queued.
- Merge only when green, pinned to the head SHA.
- **No force push.** No changes to security, storage or billing files.
- On a storage or Docker error, re-run once, then report.
- Artifacts download from the Actions run pages (blob hosts are blocked from the container).

## 4. Results so far

| Run | Scripts shipped | True stops / thin | Median words | Notes |
|---|---|---|---|---|
| compare-1 (a old / b new) | — | — | — | Advisor fixes became #1375 |
| compare-2 (38, new writer) | 16 | 22 stops | — | Failed the gates. p90 109.4 s. Stops came from the **thin check, not the gap check**. Cuts: stock_line 26, profile_line 23. The fixture had saved Glow Lab's self-intro as a story, and the thin check ignored the CTA line. The final-check replay on the 16 shipped scripts: 59 lines cut, 14 changed, 7 would now be thin. |
| proof-1 (4) | 3 | 1 | — | Glow Lab "batch" wrote with the wrong story and ignored the answer. A patch-test line was sourced from the feeling answer. Quiet Loom 28 stopped with no question. QC tacked on 4 product facts. |
| proof-2 (12) | 1 | 11 | — | Cause: one story plus the QC top-up off plus the 55-word bar, so writer output of 7–44 words was all thin. **Runner bug:** one canned "feeling" answer was reused for every creator and saved as "told by creator". Clay & Kiln 16 shipped it. |
| proof-3 (12) | 2 | 10 | about 45 | Per-story fixture answers fixed the runner. The writer still wrote 3–6 sentences, and the 70–90 word target was ignored. |
| proof-4 (12) | **7** | 5 | **about 54** | Brevity wording removed, `minItems: 6`, assembly fallback (4 of 7 shipped were assembled). No invented line kept by the final check. Borderline: Glow Lab 4 opens on advice derived from a story, and ships an orphan "Third," with no first or second (the orphan regex misses a bare "Third,"). |

**Root causes found:**
- (a) The writer prompt said *"There is no word count. Write as much as layer 1 supports and stop. Do not pad."*, and other brevity lines (duration "STOP", "keep it short") backed it up. Fixed in #1380.
- (b) The thin check and its generic fallback question turned fixable requests into stops.
- (c) There was no whole-script check before #1377, so free passes (hook, CTA, connecting line, model rewrites) let invented lines through.
- (d) Test-data defects: profile text saved as a story, and one canned answer for everyone.
- (e) Thin material (Quiet Loom, or an answer that is a result rather than a story) cannot reach 40 words, even when assembled from her own lines.

## 5. What I would do differently, and what I think is still wrong

- **Is the writer starved by one story?** Partly yes.
  - Resting every other story that fits made the scripts coherent, but short.
  - Combined with the "no line from another story" cut, a request whose best story is two sentences long has almost nothing to say.
  - I would allow one *linked* supporting story, or let her general facts and frameworks carry more weight (they already can), before cutting.
  - Proof-4's Glow Lab 6 repeat also shows that `other_story` misses a story stored as a `her_fact` (the customer-email line).
- **Are the question rules followed?**
  - "Never repeated" and "never generic" held in every proof run: keys are tracked in `question_asks`, the wording is checked at overlap 0.6, and `QUESTION_BANNED` catches the generic wording.
  - "1 question when plenty, up to 3 when little" is only partly true.
    - Glow Lab 5 and Clay & Kiln 16 got **3 questions** although each has a fitting story. A first 409 asked one deepen question, then the thin stop asked further questions on the next call.
    - So the count per request is really "1 plus any thin-stop questions".
  - "Specific" is weaker for `thinQuestion`'s "What is the moment behind X?" Answering it with a story she already has on file (as the runner does) adds nothing new.
- **Does everything it knows reach the writer?** Mostly, but not everything:
  - resting stories are held back on purpose;
  - outside research is background only;
  - the angle and selected options are not used by the question step;
  - answers saved under `mn:fo:story:*`, `opinion`, `proof` or `steps` keys belong to no story in `storyIdOfItem`, so they cannot be the centerpiece of a later request unless they are this request's answer.
- **The final check is text-overlap heuristics** (`overlap`, `addedBeyond`, at 0.34 or 0.5). It is good at cutting, but:
  - "advice derived from a story" passes as sourced (Glow Lab 4's hook);
  - the writer's paraphrases are sometimes cut, which drives scripts thin.
- **Differently:** decide the shape first (story beats from her text) and let the model only connect and order. In other words, make assembly the main path, not the fallback. Or relax the one-story rule. Each patch round fixed one symptom and moved the failure to the next step.

## 6. Open items and risks

**Half-done:**
- **compare-3 was never run.** Its export (blind.md, report.json, trace.json) does not exist.
- **#1374 is still open.** Its code is already on main through #1377, so close it as superseded and do not merge it.
- **The orphan fix misses a bare "Third,", "Second,"** and similar (Glow Lab 4, proof-4).
- **`other_story` misses stories stored as her_fact.**
- **The question count per request** can exceed 1 through the thin-stop path.

**Data state:**
- I removed 6 fake saved answers and their 13 `question_asks` rows from the test accounts glow-lab, flowdesk, clay-kiln and quiet-loom (27 Nov).
- The test accounts now hold saved fixture answers from proof-3 and proof-4 under `mn:fo:piece:*` keys, and those pieces count as known. **A rerun of the same 12 asks different, deeper questions.** Clear them first if the next run must be comparable.

**Risky code:**
- `generate-blueprint/index.ts` holds module-level `factsOnlySchemaOn` and per-request `fo*` state.
- The facts-only block runs inside the main handler. Mistakes there affect test accounts only, through the flag.
- The worker's restore replaces the gate's and polish's output with the server script. That is intended, but it means worker-side fixes never reduce line count on facts-only.

**Do not undo:**
- The trial-only gating in `factsOnlyWriterOn`.
- The final check on both the edge and the worker.
- The "never fewer lines than the server approved" restore.
- The 40-word, 3-line bar: the owner set it, and 55 was rejected.
- The per-story fictional `piece_answers` and the rule against any shared canned answer.
- The question history in `question_asks`, so nothing is ever re-asked.
- The rule that the QC top-up stays off on facts-only.
- The shared-source rule: edit `packages/shared` and regenerate; never edit the generated copies.

**Owner rules:**
- Nothing on for real creators.
- No force push.
- No security, storage or billing files.
- Merge only when green, pinned to the head.
- No model IDs in commits or PRs.
- Commit footer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` plus the `Claude-Session:` line.
- The owner turns the flags on and off; after a run, ask whether to turn them off.
