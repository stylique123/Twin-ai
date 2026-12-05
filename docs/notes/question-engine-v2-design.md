# Question Engine v2 — design for approval (DESIGN ONLY), Revision 2

**Status:** approved in direction, not yet for build. The build starts after three things:
1. the verdict on the 38-request realistic mix
2. lane A
3. the separate release-switch PR

Nothing was built. There is no branch, PR, flag, migration or production write. Production reads were counts and catalog only, with no creator text.

**Abbreviations:**
- `EB` = `supabase/functions/generate-blueprint/index.ts`
- `FW` = `packages/shared/src/script/finalWriter.ts`, mirrored to `supabase/functions/_shared/finalWriter.ts` and `worker/src/generated/finalWriter.ts` by `scripts/ci/generate_shared_pilot_core.mjs`
- **Final path** = requests where `finalNow()` is true (EB:7266)
- **Old path** = everything else

**This revision includes Revision 1:**
- narrow removals
- the migration as a file only
- the release switch kept out of this lane

**It also includes the 13 owner corrections of Revision 2.** Where tracing was done for this document, it is marked **[trace]**.

---

## Lane rules (apply to every item below)

1. **Final path only.** The old path keeps its behaviour. The only old-path changes are the data-loss fixes listed in section 8, and each has its own old-path test.
2. **No dependency on trial mode.** Lane B adds no `trialOn` check. It runs wherever `finalNow()` is true.
3. **No new layer after the writing call.**
4. **Every piece wired in comes with four things:** a caller, a disconnect test, a durable fire count, and a before-and-after on the same requests.
5. **When something is retired, it is retired in the same change.** In this lane only three things are retired (section 0).
6. **A piece with no measured lift is reported as such**, with a recommendation to remove it.

---

## 0. Reuse audit, and what this lane removes

No PR list for this topic was visible to me, so the list comes from the repository's PR titles, which include about 160 question-related PRs. The pieces below are the ones still in today's code.

**On "proven":**
- **No piece has a recorded before-and-after with a measured effect on scripts.** I searched `docs/quality` and `docs/research`.
- The fire counts cover the last 60 days. Real accounts made 31 generations in that time; heartbeat and panel accounts made 1,296.

| # | PR(s) | What it is | Today | Read at | Fire count | Lane B verdict |
|---|---|---|---|---|---|---|
| 1 | #1382, #1384, #1385, #1387, #1393 | `finalGapStep` / `planFinal`: the final path's question step | Final path (trial today) | EB:9571; FW:391, FW:237 | `facts_only.plan`: 194 heartbeat, 0 real | **Fix and extend.** This is the v2 engine |
| 2 | #1377, #1378, #1372 | `planAskFirst` (facts-only ask-first) | Facts-only when not final (EB:9582) | EB:9582 | heartbeat only | **Stays on the old path.** Removal map |
| 3 | #1148, #1345, #1350 | Angle-panel engine `pickTwo` | Test and `WRITER_LOOP` accounts only (EB:6999) | EB:7076 | edge logs only | **Stays.** Lane B reuses its templates and its `said()` meaning check read-only. Removal map |
| 4 | #1287, #1334 | Old angle ladder and problem question (`ANGLE_LADDER_ON`, `ANGLE_PROBLEM_Q_ON`) | Off | EB:7052-7053, 7085, 18341-18342 | 0 | **Removed in lane B.** No lift; the flags were never on |
| 5 | #1268 | Usefulness rule (`usefulQuestions`, `question_use`) | Trial only; measures, never asks | EB:11083, EB:17321 | 776 heartbeat, 0 real; nothing acts on it | **Removed in lane B.** No lift. `answerFactRow` is kept |
| 6 | #1268, #1072, #1075, #1100 | Angle cards (`pickAngleCards` at generation, `pickAngles` in the panel) | Trial / panel | EB:11078, EB:7040 | 776 heartbeat | Generation copy: **stays** (logging, trial). Panel: **stays.** The final path gets `requestPicture` (part B). Removal map |
| 7 | #1261, #1273, #1392 | `pickOutsideForWriter` + `angleRequestText` | `newOn('outside_select')` (trial at S0) | EB:10425 | 797 heartbeat | **Fix (final path):** same angle words as the questions |
| 8 | #1107, #1117 | `gateAnswer` | All saves | `answerGate.ts:86` | rule tests | **Reuse as is** |
| 9 | #1155, #1234 | Skip always works | Final/facts-only + the needs-answer card | EB:9558; `V2Building.tsx:1861` | — | **Reuse as is** |
| 10 | #1168 | `answerFactRow` | All saves | `questionUsefulness.ts:388` | — | **Reuse as is** |
| 11 | #1345, #1378 | `storeAngleAnswer` | Angle panel, facts-only answers, QC | EB:7939; callers EB:7008, 9514, 18184 | `mn_answer`, `facts_only_answer_stored` (edge log) | **Fix.** Final path gets `saveAnswer`. The old path gets only the data-loss fix in section 8 |
| 12 | #1114, #1116, #1118 | Spec questions | Heartbeat only | EB:7111-7217 | — | **Stays.** Removal map |
| 13 | #990, #831, #862 | Objective question (client card + server save) | All accounts | `V2Building.tsx:2465-2486`; EB:9692-9740 | edge logs | **Stays.** Kept from asking twice on the final path (section 3). Removal map |
| 14 | #589 | Beat asks (`answer-beat-ask`) | All accounts | `answer-beat-ask/index.ts:159` | 1 row | **Stays, unchanged.** Removal map |
| 15 | #1349 | QC thin-material answers saved after the build | Test accounts | EB:18181-18186 | edge log | **Fix (final path):** save at the start of the request |
| 16 | #1189, #1205, #1206, #1231 | Readiness step | Trial (EB:9396) and all (EB:9615) | EB:9396, 9615-9645 | edge logs | **Stays.** On the final path it already stands down for story, angle and goal (`readinessUnderFactsOnly.ts:27`). Removal map |
| 17 | #1027, #1008, #1034 | Idea questions | All accounts; **reads Reddit with no trial gate** | EB:6673-6788 | edge log | **Stays.** Removal map. The Reddit read is a separate owner/counsel call |
| 18 | — | `storeGap` (`questionDeficit.ts`) | No caller (orphan) | none | 0 | **Removed in lane B** |
| 19 | #1103 | `niche_reddit` | Writer: trial only | EB:10403 | 52 rows | Wording seed only. `QE_COMMUNITY` is off for real creators (section 10) |
| 20 | #1347 | `audience_pain_map` | Writer-loop only | EB:8836 | **0 rows** | Read if it has rows; nothing to read today |
| 21 | #1345 | `story_passages` | `writerLoopOn` | EB:8096 | **0 rows** | Material lane, not this one |

**What lane B removes:** only #4, #5 and #18. Each removal has a "no caller left" disconnect test.

Everything else either stays as it is, or is fixed on the final path only.

---

## 1. Sources: what can become a question, and what can't

Every outside item is reduced to `OutsidePrompt = { kind, themeWords ≤ 6, id }` before the question step sees it. The item's own text never enters the question step.

| Source | Can become a question | Can never become a question |
|---|---|---|
| **Her gaps** (`picture.missing`) | Every missing slot, worded for the mode | A slot already in `have`, in her idea text, or in a saved answer that matches in meaning (≥0.6, the existing `said()`) |
| **Her account scans** (`creator_knowledge` caption and transcript rows) | A follow-up built on her own topic word ("you talked about X: what happened the first time?") | Restating her claims to confirm them; rows that are sensitive or excluded |
| **Niche notes, trends, research** (`brain_notes`, `brain_trends`, `brain_moments`, `niche_research`) | The **topic** of a question ("people in your niche ask about X: what's your own experience?") | Any number, claim or name from the note. The note's text is never shown, saved or written |
| **Her products** (`user_confirmed` entities plus her answers) | Her use, her result, who it's for, why she chose it, what she'd say to a doubter. The product name may appear | Page-scraped `knowledge`, `customer_reviews`, `community_map`, price, availability |
| **Community / Reddit** (`niche_reddit`, `audience_pain_map`, `comment_candidates`) | The **theme** of a question, as a generic paraphrase. **Only when `QE_COMMUNITY` is on** (off by default for real creators) | Quotes, usernames, subreddit names, links, personal details, numbers |

---

## 2. How many questions, and why

The tier is decided by whether there is real material to write from. Material is measured with the existing `buildBeatPlan(...).words` and `storyRowsOf`.

| Situation | Tier | Count | Writer |
|---|---|---|---|
| Lead story known, and `planWords ≥ ASK_NEEDS_WORDS` | **Improving** | 1 when one slot clearly matters most or only 1–2 are missing; otherwise 2. Never 3 | Writes. Skippable |
| No lead story, `planWords ≥ PRODUCT_ASK_UNDER` | **Improving** | 2, one of them asking for a story | Writes. Skippable |
| No lead story, `planWords < PRODUCT_ASK_UNDER` | **Blocking** | Up to 3: story → result → the mode's core slot (section 4) | Waits for her answers. A skip shows the stop screen with next steps. No charge |
| Even with every blocking slot answered, the plan stays under `ASK_NEEDS_WORDS` | **Stop** | 0 | Stop screen (existing `finalNextSteps`) |

**Kinds used for improving questions, rotated:** detail, result, feeling, doubter, why_chose, who_for. The same kind is never used twice in a row; this is checked against her last asked kind (`lastPieceAsked`, FW:447, extended to all kinds).

**Nag guard.** If she skipped the improving questions on **each of her last two final-path requests**, this request asks no improving question and writes.
- It reads `question_asks` rows with `tier='improving'` and `outcome='skipped'`, grouped by `request_key`, for her last 2 request keys.
- Before the migration, the same information is read from `blueprint.question_step` on her last 2 generations.
- The guard never suppresses a blocking question.
- The guard resets once she answers any question.

**Stop-rate gate.** Only blocking asks and stops count toward it. Every run reports two separate numbers:
- `blocking_rate = (blocking asks + stops) / requests`
- `improving_rate = improving asks / requests`

---

## 3. Objective question and gap step: never both in one final-path request [trace]

**What happens today:**
- **The objective question is shown by the client, not asked by the server.** `V2Building.tsx:2465-2486` (`liveClaimsQuestion`) renders it on the pre-build card for every product-subject build, on any path. That includes accounts that move to the final writer.
- The server only **stores** the answer (EB:9692-9740, `objectiveAnswerInline`).
- The server's own readiness 409 already stands down for its goal and objective questions under facts-only (EB:9618, `readinessAsksUnderFactsOnly`).
- The final gap step (EB:9502-9597) does not know whether the card was shown.

**So today both can ask in one final-path request:** the pre-build card first, then the gap step's 409.

**Design:**
1. **The web app sends `objective_shown: true`** in the build body whenever `liveClaimsQuestion` was on screen, whether or not she answered it.
   - Old servers ignore the field.
   - This is the only change to the objective card. The card itself and its wording do not change.
2. **On the final path,** `finalGapStep` gets `objectiveAskedHere = body.objective_shown === true || objectiveAnswer != null`.
   - When this is true, the gap step **cannot return `action:'ask'`**. That holds in both tiers. It returns one of:
     - **write**, when there is enough material. The objective answer counts as material, through the ledger `answers` (EB:9522).
     - **stop**, when nothing real remains. A stop is not a question.
   - The questions it would have asked stay open for a later request.
3. **Deploy order makes the guarantee complete:** the web app ships first (section 11).
   - Once the new web is live, every final-path request from it carries `objective_shown`.
   - A stale tab still running the old web bundle sends no flag. For that case the server falls back to `objectiveAnswer != null` and logs `double_ask_possible`. This count is expected to fall to 0 once tabs reload.
   - The proof requires `double_ask = 0` (section 9).
4. **The old path is unchanged:** the card and the objective-answer save behave exactly as today.

**Test:** a `finalGapStep` unit test checks that `objectiveAskedHere` never produces `action:'ask'` for any input in the 38-request mix. A disconnect test checks that EB passes the flag from the body.

---

## 4. Mode awareness

The mode is `picture.mode`.

| Mode | Slots it may ask about | First input | Never |
|---|---|---|---|
| **Product** | use, result, who_for, why_chose, doubter, feeling | Her product facts and her stories tagged to that product | A detail she hasn't given us; anything from the product page, reviews or community map; asking her to confirm a price or spec; another product's story |
| **Reference** | her_version, her_view, her_story | The reference's structure (shape only) plus her material | Repeating the reference's claims; reference transcript words in the question |
| **Idea** | Only what her idea text leaves out | **Her idea text.** A slot counts as filled when the idea text holds it (≥0.6 meaning) | Asking for what she already wrote; asking her for a headline |
| **Suggest** | Her gaps, with the topic from niche notes and trends | Her gaps, then the niche theme | A niche item presented as her fact |

---

## 5. Angle: one input set for the angle, the questions and the outside picker [trace]

Today the angle is read in five places, each with different inputs:

| Reader | Where | Inputs | Mode known? |
|---|---|---|---|
| Final gap step | EB:9564-9571 | `angle.gist` only, plus note, goal, product | **No.** Mode is computed later, at EB:12428 |
| Outside picker | EB:10424 | note, focus, outcome, `angleRequestText` (kind + gist, the #1392 fix), offer, plus niche topic words | No |
| Angle cards at generation | EB:11078 | goal, has-product, speakable material, product facts | No |
| Angle panel | EB:7040-7061 | objective, goal, product, offer, its own `creator_knowledge` query, door, idea, pains | Door only |
| Writer prompt | EB:10196 | `body.angle` kind + gist | through `knowledgeMode` |

**Bugs beyond the one #1392 fixed:**
- **B1.** The gap step reads only the gist; the outside picker reads kind and gist. When the gist is empty, the gap step sees no angle at all.
- **B2.** The gap step does not know the mode, because `reference_url` never reaches it.
- **B3.** The outside picker never sees the lead story chosen by the gap step.
- **B4.** The angle panel reads her material with different filters from the writer's `knowledgeRows`.
- **B5.** Angle cards at generation are only logged.
- **B6.** When no angle is picked, the panel defaults to `cards[0]` while the gap step uses no angle.

**Fix (final path):** one pure function in FW, `requestPicture(input) → { mode, angle, lead, have, missing, outsidePrompts }`.

*Inputs:* mode, idea text, whether `reference_url` is present, goal and objective, picked angle (kind + gist), product (with her own facts only), `knowledgeRows`, lead story (`selectStories`), and outside prompts.

*Readers on the final path:*
- `finalGapStep(picture)`
- `pickOutsideForWriter`, through `angleWords(picture)`. This fixes B1 and B3.
- The writer prompt `angleContract(picture.angle)`

*Picking an angle when she hasn't (B6):* the default is chosen once, inside `requestPicture`, and only when her material supports it.

*Why B4 and B5 need no change in this lane:* the final path never reads the panel's material query or the generation-time cards, so they cannot disagree with it. Both stay as they are on the old path and are in the removal map.

**Which accounts each change reaches:**
- **`knowledgeMode` computed earlier.**
  - Today it is computed at EB:12428 for every account, from `body.selected_product_id`, `reference_url`, `ownedEntity` and `body.door`.
  - All of those are already known before EB:9502: `ownedEntity` is read at EB:8388.
  - The change moves the calculation up into one `const` and makes EB:12428 read that same value. It is a pure value with identical inputs, so **every account computes the same mode as today**.
  - Only final-path requests read it at the new, earlier point, in `requestPicture`.
  - Old-path effect: none. Proven by the extended `oldWriterPrompt.disconnect.test.ts` (section 9).
- **Angle-panel material.** **Not changed** in this lane. It reaches test and `WRITER_LOOP` accounts as today. The final path simply doesn't read it.
- **Outside read before the gap step.** **Final path only.** On the old path the outside block stays exactly where it is (EB:10321).

---

## 6. How the inputs combine, and which wins

When inputs conflict, the higher one in this list wins:

1. Her answers in this request.
2. Her idea text for this request.
3. Her saved answers (`source='asked'`), newest first per `topic_key`.
4. Her stories (`creator_knowledge` experience/example; also `story_passages` once the material lane fills it).
5. Her other mined material: transcript first, then caption. Commercial claims she hasn't confirmed stay held back, as today (EB:7910).
6. Product facts she gave us (`user_confirmed`). Page-scraped facts never win against her and are never asked about.
7. Niche notes and trends: **question topic only.**
8. Community / Reddit: **question wording theme only, and only when `QE_COMMUNITY` is on.**

Inputs 7 and 8 never enter `have`, never fill a slot, and never reach the writer as material through v2.

---

## 7. Rules and how each is enforced

| Rule | Enforcement |
|---|---|
| **Outside text is only a prompt.** It is never saved as her fact and never spoken as hers | `OutsidePrompt` carries theme words only. Saved text is always her answer, with `basis='stated'`. A test checks that no outside item text appears in saved rows, the writer ledger or scripts |
| **Community material shapes wording only.** No quotes, usernames or personal details | Scrubber: removes `u/…`, `r/…`, `@…`, URLs, digits, quoted spans, and proper nouns not in her niche vocabulary. Questions come from templates, never from a model. Test: no run of 4 or more consecutive words from any community item appears in a question |
| **No repeats.** Never a repeat, never about something known, never the same kind twice in a row | Closed keys (section 8), every asked key and wording (`question_asks`, limit 1000), `said()` against saved answers, the idea text and `have`, and the `lastKindAsked` check |
| **Wording varies** | At least 4 templates per kind × mode. Chosen by a stable hash, excluding the last 10 wordings she saw |
| **She can skip** | Improving: "Skip and write now." Blocking: skip leads to the stop screen with next steps |

---

## 8. Saving and closing questions

### 8.1 Final path

All final-path saves go through **`saveAnswer`**, which is the repaired `storeAngleAnswer`.

| Loss point | Final-path fix |
|---|---|
| **Filler or a skip closes the question wrongly** | Only `answered` closes a key for good. `skipped` closes it for 30 days; after that it may be asked once more, in different wording, and a second skip closes it. `filler` does not close the key. Implemented as a new option on `closedKeysFrom`, passed only by the final path |
| **A failed insert still closes the question** | Write `creator_knowledge` **first**. Set `outcome='answered'` only if the insert succeeds, otherwise leave it `shown`. Record the failure in `blueprint.question_step.failed` and the event `answer_save_failed` |
| **QC answers lost when the build fails** | On the final path, `mn:qc:*` answers are saved in the start-of-request block (EB:9509), before anything can fail |
| **Answers saved with no voice attached** | The final-path `saveAnswer` always sets `voice_id`: her newest ready voice, or the generation's `brand_voice_id` |
| **The final path's own question rows stay "shown" forever** | When an answer or skip comes back, the server finds the row by `(owner_id, slot_id = field, outcome='shown')`, newest first, and **updates** it. It no longer inserts a new `wording '-'` row. Because the match uses the existing `field` key, the shipped web app needs no change (section 11) |

**Reading unattached answers (correction 6):**
- On the final path, `askedRead` also reads her `voice_id is null` asked rows, **only when she has exactly one ready voice**.
- Production today has 49 owners with one ready voice and 1 owner with 9, and **0** asked rows with no voice.
- So this changes nothing for anyone today. It protects future rows, such as spec answers on the old path, for single-voice creators.

### 8.2 Old path: behaviour changes (data-loss fixes only)

| # | Change | Old-path callers it reaches | Old-path test |
|---|---|---|---|
| O1 | `storeAngleAnswer` sets the question outcome to `answered` only after the `creator_knowledge` insert succeeds. Otherwise it leaves `shown` (an existing row) or inserts a `shown` row (no `ask_id`). Today a failed insert still writes `answered` and closes the key | The angle panel (`angle_answer`, EB:7008), test and `WRITER_LOOP` accounts | `storeAngleAnswer.oldPath.test.ts`: insert rejected → the outcome is not `answered` and the key is not in the old `closedKeys` (EB:7067); insert accepted → unchanged from today |

**Nothing else on the old path changes:**
- `closedKeysFrom`'s existing call (EB:9532, facts-only and not final) is unchanged. The new option defaults to today's behaviour.
- The angle panel's own close rule (EB:7067) is unchanged.
- Filler and skip closing are unchanged on the old path.
- The old path's asked-row reading is unchanged.
- Spec, objective, beat-ask and idea saves are unchanged.

**Test:** `closedKeysFrom.oldPath.test.ts` checks that output is byte-identical to today's for the fixture histories when the new option is absent.

### 8.3 Allowed exceptions: routes that keep writing `source='asked'` without `saveAnswer` until the old writer is removed

| Route | Where |
|---|---|
| Objective answer save | EB:9692-9740 |
| Spec answers (`asked:spec`, `asked:hold`) | EB:7111-7217 |
| Spine problem answer | EB:18343-18351 (old-path branch) |
| Beat asks | `answer-beat-ask/index.ts:159` |
| Angle-panel answer | EB:7008, via `storeAngleAnswer` with fix O1 |

The disconnect test `saveAnswer.disconnect.test.ts` **lists these exceptions by file and line marker**. It fails if any *other* `source: 'asked'` insert appears, or if a final-path save bypasses `saveAnswer`.

---

## 9. Linking

**Columns on `question_asks`:**
- **Existing columns with no writer today:** `generation_id`, `topic_key`, `request_key`.
- **New columns (migration file only):** `source_kind`, `source_item`, `mode`, `tier`, `question_kind`, `knowledge_id`.

| Column | Value | Written when |
|---|---|---|
| `request_key` | Hash of (owner, mode, idea text, product id, reference url, angle) | Question shown |
| `topic_key` | `mode:question_kind:subject` | Question shown |
| `generation_id` | The generation that used the answer | When that script is saved |
| `source_kind` | gap / scan / niche / trend / research / product / community | Question shown |
| `source_item` | The id of the item behaviour came from, **never its text** | Question shown |
| `mode`, `tier`, `question_kind` | From the request picture | Question shown |
| `knowledge_id` | The id of the saved answer row | When the answer is saved |

**Works with and without the migration:**
- Every write uses the existing pattern at EB:7956-7961: write with the new columns; on error `42703` or `PGRST204`, retry once without them.
- Until the migration is applied, the six new values are kept in `blueprint.question_step` (jsonb, keyed by question row id), so linking is complete either way.
- Reads never select the new columns.
- Two tests cover this: one where the columns are rejected, one where they are accepted.

**Durable fire count:** every final-path generation records `blueprint.question_step = { tier, asked, answered, saved, skipped, failed, nag_guard, objective_asked_here }`. A stop has no generation, so it records one `question_asks` row with `outcome='shown'` and `tier='stop'`. Before the migration, the existing `angle` column carries `'facts_only:stop'` instead.

---

## 10. Reading answers back

- **No cap on the final path.** All live asked rows for her voice are read (plus her unattached rows, per section 8.1). On the old path the limit of 20 is unchanged.
- **Same `topic_key`:** the newest answer wins for this request. The older one is not deleted.
- **Answers to a request's own question** stay limited to that request (FW:405).
- **One copy on the final path:** asked rows reach the writer **only** through the ledger (LAYER 1 → beat plan). They are left out of `knowledgeBlock` when the final writer cleans the prompt (EB:11134). The writer-loop answers block is already empty there (EB:13351).

---

## 11. Reach, the shipped web app, and deploy order [trace]

**Reach:**
- Lane B runs wherever `finalNow()` is true. Today that is trial accounts with `FINAL_WRITER=on`.
- Reaching real creators is decided by **the separate release-switch PR** (off / allowlist / all; the kill switch wins; `writer:'old'` stays for test accounts). Lane B does not touch that switch.
- **Non-trial reach is proven in the switch lane, not here.**

**The 409 `NEEDS_STORY` body and the web app already shipped:**
- The shipped client reads the body through `packages/shared/src/api.ts:559-604`: `code`, `questions` (the array as sent, `{field, question}` used), `next_steps`, and `can_skip`.
- `V2Building.tsx:1986-1998` handles it like this:
  - Questions **and** `canSkip === true` → the question card with "Skip".
  - No questions **and** next steps → the stop screen.
  - **Questions with `can_skip` not true fall through to the generic error.**
- So v2 always sends `can_skip: true`, **including for blocking questions**. A skip on a blocking request returns the stop body (no questions, `next_steps`), which the shipped client already renders.
- Extra fields (`tier`, `kind`, `ask id`) are passed through untouched and ignored.
- Answers come back as `readiness_answers[field]`. The server matches the question row by `field` (section 8.1).
- **Result: the shipped web app works with v2 unchanged.** The only new client field is `objective_shown` (section 3).

**Deploy order:**
1. **The web app first.** It adds `objective_shown` and the 10-second render fallback for improving questions. Old servers ignore both.
2. **The edge function second.**
3. **The migration** whenever Eashah applies it, before or after. The code handles both.

**Fail-safe:**
- If the question step itself errors → write without questions, never stop. Count it as `question_step_failed` in `blueprint.question_step`.
- If the client can't render an improving question within 10 s → it sends `skip_questions: true`.

---

## 12. Timing [trace]

**Production, final-path generations in the last 30 days** (`blueprint.facts_only.elapsed_ms`, n = 163, heartbeat and panel):

| Measure | Value |
|---|---|
| p50 | 78.3 s |
| p90 (slowest 10% gate) | **116.7 s** |
| max | 148.7 s |
| Over 125 s | 10 (6.1%) |
| Between 122.5 s and 125 s | 2 |

**Effect of reading outside material before the gap step:**
- The outside block is bounded by its own 2.5 s abort (EB:10323-10324) and fails open.
- **Requests that write a script:** the same block runs once, just earlier. There is no added time. The gap step's cost is unchanged.
- **Requests that end in a question or a stop:** they gain up to 2.5 s, because today they return before the outside read. These responses are a few seconds long and are not scripts, so they are outside the 125 s script gate.
- **Mitigation:** the outside read is started in parallel with the gap step's two DB reads (EB:9529-9530). The added time on question and stop responses is then about max(0, outside − DB reads), still ≤2.5 s.
- **Expected effect on the 125 s p90: 0 s.** The proof measures it: p90 before and after on the same requests, with the bar of no regression above 125 s.

---

## 13. Tests and proof

**Unit tests:**
- `requestPicture`
- `questionTier`
- `questionModes`
- `questionRules`
- `saveAnswer`
- `angleInputs` (identical angle words for the gap step, the outside picker and the writer)
- `nagGuard`
- the objective rule (section 3)
- migration with columns present and absent (section 9)
- `storeAngleAnswer.oldPath` and `closedKeysFrom.oldPath` (section 8.2)

**Disconnect tests**, in `__tests__/disconnect/`, using the existing pattern:

| Test | What it checks |
|---|---|
| `requestPicture.disconnect` | EB calls `requestPicture` before `finalGapStep` and passes its words to `pickOutsideForWriter` on the final path |
| `questionStep.disconnect` | EB builds the 409 from `finalGapStep`'s tiered result |
| `objectiveAskedHere.disconnect` | EB passes `objective_shown` and the objective answer into the gap step |
| `saveAnswer.disconnect` | Final-path saves go through `saveAnswer`; the only other `source:'asked'` writers are the listed exceptions (section 8.3) |
| `askedReadback.disconnect` | On the final path, asked rows reach the ledger and are absent from `knowledgeBlock` |
| `removed.disconnect` | Only #4, #5 and #18 are gone: no caller of `storeGap`, `usefulQuestions`, `ANGLE_LADDER_ON` or `ANGLE_PROBLEM_Q_ON` |
| **Extended `oldWriterPrompt.disconnect.test.ts`** | For a fixed set of old-path requests (product, reference, idea; with and without a picked angle), it checks that the old writer's assembled prompt and branch choices are byte-identical before and after lane B. In particular it covers `knowledgeMode`, the outside block position, `knowledgeBlock` and the asked-row reads |

**Proof 1: the 12-request behaviour proof.**
- **Setup:** a panel account on the existing trial path (`FINAL_WRITER=on`). Non-trial reach is proven in the switch lane.
- **Requests:** 3 per mode (product, reference, idea, suggest): one with a story known, one thin, one near-empty.
- **Runs:** each request is run twice. First with fixture answers, then again after saving. The same 12 requests are also run on today's final writer, for the before-and-after.

| Behaviour bar | Pass |
|---|---|
| Every question is specific: it names her product, story or idea subject | 100% |
| No repeat by key, wording or meaning across the 24 runs | 100% |
| Every question is about a slot in `missing`, never something in `have`, the idea text or saved answers | 100% |
| Answers saved and linked (knowledge id, request key, topic key, source kind, generation id) | 100% |
| Second run uses the saved answer (`creator_knowledge_uses`) and does not ask it again | 100% |
| No outside text in scripts or saved rows (4-word overlap) | 0 hits |
| `double_ask` (objective card plus gap question) | 0 |
| Reported, no gate: blocking rate and improving rate | both shown |

**Proof 2: the realistic mix (the 38 requests, or the set that replaces it).**
- Same panel setup.
- **Gate:** `blocking_rate ≤ 25%`.
- **Also reported:** `improving_rate`, the nag-guard count, and p90 time against 125 s (before and after).
- A blind craft read of the scripts, before and after. **If the improving tier shows no measured lift, the report says so and recommends removing the improving tier**, keeping only blocking.

---

## 14. Safety

| Risk for real creators (once the switch lane turns them on) | Mitigation |
|---|---|
| Blocked too often | Blocking only under `PRODUCT_ASK_UNDER`; gate ≤25% on the realistic mix; skip always shown; no charge on a stop |
| Too many questions | Improving is 1–2, skippable, and the nag guard applies |
| Community wording leaks | Theme words only, the scrubber, the 4-word test. **`QE_COMMUNITY` is off by default for real creators.** The owner decides whether to turn it on (after counsel). When off, community prompts are empty |
| Wrong product details | The product-mode slot list; page facts are never asked about |
| Answers lost | Insert first, then close; failure keeps the question open; a durable count |
| Old path disturbed | Only fix O1; the byte-identical prompt test |

**Switches:**
- **`QUESTION_ENGINE_V2=off`:** the final path runs **today's `finalGapStep` unchanged**. Thin requests still stop with next steps, never writing from nothing:
  - The `stop` branches at FW:262, FW:270, FW:276 and FW:288, and `too_thin_to_ask` at FW:433.
  - The post-write `finalScriptThin` check stays in force.
  - v2's saving and linking still run; they are data fixes, not asking behaviour.
- **`QE_COMMUNITY`:** off unless the owner turns it on.

**Rollback:**
- Revert the edge deploy; it affects final-path requests only.
- The web field `objective_shown` is harmless to the old edge.
- The unapplied migration file needs nothing. If it was applied, the rollback script drops the six columns and the index, and the code works without them.

---

## 15. Files

**Lane B changes:**
- `packages/shared/src/script/finalWriter.ts`: `requestPicture`, the tiered `finalGapStep`, mode rules, `lastKindAsked`, `objectiveAskedHere`, the nag guard
- `packages/shared/src/script/outsideSelect.ts`: accepts `angleWords(picture)`. The old call is unchanged
- `packages/shared/src/script/factsOnly.ts`: a new optional rule on `closedKeysFrom`. The default is unchanged
- `packages/shared/src/script/questionEngine.ts`: **read-only reuse.** Its templates and `said()` are exported for v2; `pickTwo` is unchanged
- `packages/shared/src/script/questionUsefulness.ts`: remove `usefulQuestions` (#1268), remove the ladder and problem branches of `planQuestionsForAngle` (#1287, #1334), keep `answerFactRow`
- `packages/shared/src/questionDeficit.ts`: remove `storeGap`
- The generated mirrors in `supabase/functions/_shared/` and `worker/src/generated/`
- `supabase/functions/generate-blueprint/index.ts`, final-path branches only:
  - `knowledgeMode` hoisted into one const
  - outside read before the gap step (final path)
  - `saveAnswer`, the QC save moved, the asked-row read, `blueprint.question_step`, `objectiveAskedHere`
- `supabase/functions/generate-blueprint/index.ts`, removals: the usefulness block (EB:11073-11090 usefulness half, EB:17321) and the ladder/problem flags (EB:7052-7053, 7085, 18341-18342)
- `supabase/functions/generate-blueprint/index.ts`, old path: fix O1 in `storeAngleAnswer`
- `apps/web/src/pages/v2/V2Building.tsx`: `objective_shown`; the 10 s render fallback
- Tests listed in section 13
- `scripts/ci/wiring-ledger.json`: remove the `storeGap` row

**Confirmed: no billing, storage or security files.** The charge point and `credit_events` are not touched. Stops happen before the charge point, as today.

**Migration (file only, not applied; goes through Eashah):**
- `supabase/migrations/NNNN_question_asks_links.sql`:
  - Adds, if not existing, six nullable columns: `source_kind text`, `source_item text`, `mode text`, `tier text`, `question_kind text`, `knowledge_id uuid references creator_knowledge(id) on delete set null`.
  - Index on `(owner_id, request_key)`.
- `.../rollback/NNNN_question_asks_links.down.sql`: drops the index and the six columns, if they exist.
- **The outcome allowed-values list is not changed.**

**Outcome allowed values** (read-only, production constraint `question_asks_outcome_check`, re-read for this revision): `'shown'`, `'answered'`, `'skipped'`, `'filler'`, `'nothing'`.
- `'nothing'` is written only by the spec route (EB:7130).
- v2 needs only the existing values. The case where saving fails keeps `shown`.

---

## 16. Removal map (for Eashah; not removed in lane B)

| Piece | Where | Why it can go | Precondition |
|---|---|---|---|
| Facts-only ask-first `planAskFirst` (#1377) | EB:9582, `factsOnly.ts` | Superseded by `finalGapStep` | Old writer set aside, or `FACTS_ONLY_WRITER` retired |
| Angle-panel questions, `pickTwo` route (#1148, #1345) | EB:6999-7108, `AngleQuestionsCard.tsx`, `angleQuestions.ts` | A second question engine | `WRITER_LOOP` share retired |
| Angle-panel material query and generation-time angle cards (#1268, #1072) | EB:7011-7031, EB:11073-11082 | Replaced on the final path by `requestPicture` | Old writer set aside |
| Spec questions (#1114-#1118) | EB:7111-7217 | Heartbeat only; saves with no voice | Heartbeat moved to the final path |
| Objective question (#990, #831, #862) | `V2Building.tsx:2465`, EB:9692-9740, `productObjectiveQuestion.ts`, `objectiveQuestionPool.ts` | Always-on second question step | Old writer set aside; v2's goal kind covers it |
| Readiness step (#1189, #1205, #1206, #1231) | EB:9396, EB:9615-9645 | Overlaps v2's blocking tier | Old writer set aside |
| Idea questions (#1027) | EB:6673-6788 | Overlaps v2's idea mode | Old writer set aside. **Its Reddit read (no trial gate) is a separate owner/counsel call that should not wait** |
| Beat asks (#589) | `answer-beat-ask` | No answer gate, no question row; 1 row in production | Repair or remove after a usage check |
| Spine problem old-path save | EB:18343-18351 | Separate save route | Old writer set aside |

---

## Plain-words summary

**What changes for the creator** (once her account is on the new writer; turning that on for real creators is a separate step):
- Before writing, Twin asks only when it needs to.
- If it has a real story of hers, she gets one or two quick questions she can skip, and the script is written either way.
- If she skipped those quick questions the last two times, Twin doesn't ask them this time.
- If it has nothing real to write from, she gets up to three questions and Twin waits. Skipping takes her to a screen that says what to add, and she is never charged.
- The questions fit what she's making: her use of her product, her own take on a video she's copying, what her idea leaves out, or her niche.
- She is never asked the same thing twice, and never something she already told us.
- She will not see the product question card and Twin's questions in the same request.

**What changes for the writer:**
- Her answers are saved to her, linked to the script that used them, and given to her next scripts once each, with no limit.
- The questions, the angle and the outside material all come from one picture of the request, so they agree.
- Three unused or measure-only pieces are removed.
- The older question routes stay exactly as they are for accounts still on the old writer. They are listed for Eashah to remove when the old writer goes.
- On the old writer, one thing changes: a failed save no longer marks a question as answered.

**What could go wrong:**
- She could be stopped too often. We measure that on the 38-request mix and hold it at 25% or below.
- Questions could feel naggy. There are at most two quick ones, she can skip them, and two skips in a row turn them off for the next request.
- Reddit wording could leak in. It is reduced to a few theme words, it is checked, and it stays off for real creators until you decide.
- Timing: script requests are not slower. Question screens may take up to 2.5 seconds longer.
- One switch puts the question step back exactly as it is today. Even then, a request with nothing to write from still stops with next steps.

**Waiting for approval.** The build starts after the verdict on the 38, lane A, and the separate switch PR.

---

## Addendum to section 3 — the pre-build objective card on the final path (2026-12-04)

### 3.A How often the card is shown (production, last 60 days, counts only)

**What can and can't be counted.** Nothing records the card being shown, so I can only count builds where it *could* have shown.

- **The card's condition:** `isProductSubject` (`V2Building.tsx:665`) means the door is product or a product is picked. The card itself comes from `liveClaimsQuestion` (`V2Building.tsx:2473`).
- **No show event exists.** There is no analytics event for the card, and no blueprint key.
- **No answer records exist either.** Zero `creator_knowledge` rows have `source_ref` starting with `asked:objective:`, in total and in the last 60 days.

So the counts below use the product door (`generation_outcomes.entry_door`) as the closest available stand-in.

| Builds, last 60 days | All | Product door | Share |
|---|---|---|---|
| Real accounts (all old path) | 31 | 6 | 19% |
| Final-path builds (all heartbeat / panel) | 207 | 62 | **30%** |
| Old-path heartbeat / panel builds | 1,117 | 544 | 49% |

**Caveats on the 30% final-path figure:**
- **It is an upper bound on "card could show".** Heartbeat and panel builds call the edge function directly, without the web card, so the true share of final-path builds that showed the card is **0 today**.
- **For real creators moving to the final writer, expect about 19–30%** of builds to be product builds that show the card, depending on their door mix.

**A finding to log.** The card has **never produced a saved answer**: 0 rows, ever. Either it is rarely answered, or the save never runs. I did not trace which one; it is an item for the removal map.

### 3.B The problem, and two options

**The problem.** Under section 3 as written, a shown card stops the gap step from asking anything. In product mode that means:
- The v2 product questions (use, result, who_for, why_chose, doubter) almost never run.
- A thin product request gets a **stop** instead of up to 3 blocking questions.

| | **Option A — the card counts as question 1** | **Option B — hide the card on the final path** |
|---|---|---|
| **Rule** | The card is the first of the up to 3 questions, as the `goal` kind. The gap step adds only the rest (blocking: up to 2 more; improving: up to 1 more) in **the same round**, and only kinds other than `goal`. When she answered the card and nothing is missing, it writes | The final path never shows the card. All product questions come from the v2 step, up to 3 |
| **Web change** | The build body sends `objective_shown` plus the card's question id. When the 409 comes back, the web shows the gap questions **under** the card's answer, as one round, without re-asking the card | The web needs to know the path **before** building. It reads a new `final_writer: true` field from an existing pre-build call: the build-intent / readiness response, or `generate-blueprint`'s `angle_plan` mode. When the field is true, the web does not render `liveClaimsQuestion` |
| **Old path unchanged by** | The card, its wording and its save run as today on every path. The server reads `objective_shown` only when `finalNow()`. Old edge ignores the field | The card is hidden only when the server says `final_writer: true`, which only the final path returns. Missing or false keeps today's card. Old edge never sends it |
| **Deploy order** | Web first (sends the field, renders a combined round), then edge | **Edge first** (starts returning `final_writer`; old web ignores it), then web (starts hiding). This **reverses** section 11's order for this one field. The `objective_shown` field from section 3 is then only a fallback |
| **Blocking rate on product requests** | Unchanged from v2's rule, **as long as the card counts toward the 3**. A thin product request gets card + up to 2 questions in one round, not a stop. The stop happens only when even 3 answers can't make a script. Risk: the card's goal question is weaker material than her use or result, so slightly more requests stay thin after one round, giving more stops on a second request | **Exactly v2's rule**, with no card effect. Product-mode slots get all 3 places. Expected blocking rate on product requests: the same as other modes |
| **Trade-offs** | + No new pre-build call. + Keeps the objective answer, which feeds the goal. − One more question shape in the UI. − The goal question uses one of the 3 slots. − Two save routes for one round (the card's own save is an allowed exception, section 8.3) | + Cleanest: one question step, one save route, v2 product questions always available. + Matches the removal map (the card goes when the old writer goes). − The web needs the path before building: one more field on an existing call. − Final-path creators lose the goal card. v2 covers the goal through the `goal` kind only when it is actually missing |

**Recommendation: Option B.**
- It removes the conflict instead of managing it.
- The card has never produced a saved answer, so hiding it loses nothing measurable.
- The only cost is the one path field.

Option A is the fallback if adding that field to a pre-build call is not acceptable.

### 3.C Stops caused by the card always say what to add

Whichever option is chosen, any final-path stop where the card was shown (Option A), or any product-mode stop (Option B), returns `next_steps` from `finalNextSteps` (FW:464). It is never an empty stop.

Two additions to that function:
- **Product mode:** it always includes at least one `product_fact` step and one `story` step, naming the product. For example: "Add one time you used [product] and what changed", with a link to the product library or the create screen (`NEXT_STEP_PLACES`).
- **When the card's answer was saved but too thin:** it adds an `opinion` step: "Say who [product] is for and why you chose it."

**Test:** `finalNextSteps` with `objectiveAskedHere` and an empty ledger → at least 2 steps, each naming the product. The existing check `!qs.length && steps.length` (`V2Building.tsx:1993`) renders the result.

### 3.D Added to the realistic-mix proof (section 13, Proof 2)

The report adds three counts for product requests:
- **`card_shown_stop`:** product requests that stopped because the card was shown (Option A) or were product-mode stops (Option B).
- **`blocking_rate_product`**, reported twice:
  - **with** the rule, as shipped
  - **without** it, the same requests re-scored as if `objectiveAskedHere = false`, from the same recorded `finalGapStep` inputs (no second model call)
- **`blocking_rate`** for all requests, reported both ways as well.

**Gate:** `blocking_rate ≤ 25%` applies to the as-shipped number. If the gap between "with" and "without" on product requests is above 10 points, the report flags it and recommends switching options.

---

## Addendum 2 to section 3: Option B approved, with conditions (2026-12-04)

### 3.E Where the `final_writer` field comes from (condition 1) [trace]

**Finding: no existing pre-build response that every account calls comes from the edge function.**

What the build flow reads before the card renders (`V2Building.tsx` imports at lines 9 and 26):

| Read | What it is | Can it carry `final_writer`? |
|---|---|---|
| `listBrandVoices()` (`packages/shared/src/api.ts:1531`, called at `V2Building.tsx:646` and `:1094`) | A direct table read of `brand_voices` | **No.** The server's path decision is never computed there |
| `readIdeaParagraph` (`@twinai/shared`) | Runs locally in the browser, no server call, idea door only | **No** |
| `angle_plan` mode of `generate-blueprint` (`apps/web/src/lib/angleQuestions.ts:20`) | Edge call, but **test and `WRITER_LOOP` accounts only** (EB:6999) | **Not allowed** (test-only route) |
| `generateBlueprint()` (`packages/shared/src/api.ts:544`) | The build call itself, made by every account, every build | **Yes, but it comes after the card**, not before it |

So condition 1 cannot be met exactly with an existing pre-build response. Below is the closest design that meets every other condition.

**FINAL (owner, 2026-12-04): 3.E-1 is approved. 3.E-2 is rejected and is kept below for the record only.**

**3.E-1 (FINAL, approved): carry the field on the build response, and remember it per account.**
- Every `generate-blueprint` build response gets `final_writer: true` when `finalNow()` was true for that request. That includes the 200 response and every 409 (`NEEDS_STORY`, `READINESS_INCOMPLETE`, stop).
- The old path never adds the field.
- The 200 response passes through as-is (`api.ts:607`, `return data as Generation`). For the 409s, `api.ts:559-604` copies the field onto the error, the same way as `canSkip`.
- The app stores `final_writer` per account (local storage, keyed by user id).
  - It hides the card on the **next** build when the stored value is `true`.
  - Any response without the field clears it. So an account moved back to the old writer gets the card again on the build after that.
- **Cost:** the **first** product build after an account moves to the final writer still shows the card. Condition 2 covers that build: the server applies the section 3 rule (write or stop, never ask), and the stop always has next steps (3.C).
- No new call, no new route, no migration.

**3.E-2 (rejected): a new pre-build read that every build flow calls.**
- A new, cheap `mode: 'writer_path'` on `generate-blueprint`, open to every account, returning `{ final_writer: boolean }`.
- It is called before the card renders.
- **Benefit:** the card is hidden from the very first final-path build.
- **Cost:**
  - It is a new call on every build (about 300–600 ms of edge start-up and auth).
  - It is a new route that needs its own rate limit, its own tests and its own fire count.
  - It is not an *existing* response, so it also departs from condition 1.

### 3.F Behaviour when the field is missing or false (condition 2)

- The app renders the card **exactly as today**: same condition (`isProductSubject`, `V2Building.tsx:665`), same wording (`liveClaimsQuestion`, `:2473`), same save.
- The server then applies the section 3 rule. On the final path, a card that was shown or answered means the gap step **writes or stops, and never asks**.
- Every such stop carries at least 2 next steps that name the product (3.C).

### 3.G Deploy order for this field (condition 3)

1. **Edge first.** It starts sending `final_writer` and keeps reading `objective_shown` as the fallback. The old app ignores the new field.
2. **Web second.** It starts storing the field and hiding the card on the final path.

This applies to `final_writer` only. `objective_shown` (section 11) can ship with the same web release; the edge already accepts it after step 1.

### 3.H Tests (condition 4)

| Test | Checks |
|---|---|
| `finalWriterField.oldPath.test.ts` (edge, shared helper) | For old-path requests (`finalNow()` false: product, idea, reference; 200 and every 409), the response **never** contains `final_writer: true`. Also extends `oldWriterPrompt.disconnect.test.ts` with a check that the old-path response object is unchanged |
| `finalWriterField.disconnect.test.ts` | On the final path, EB adds `final_writer: true` to the 200 and to every 409 body. `api.ts` copies it onto the thrown error |
| `V2Building.objectiveCard.test.tsx` | Field absent, or stored value missing or false → the card renders with today's wording for a product build. Stored value true → the card is not rendered. A response without the field → the stored value clears, and the next build renders the card |
| `finalNextSteps.product.test.ts` | For a product-mode request that stops (including when the card was shown, with an empty ledger), `finalNextSteps` returns **at least 2 steps**, and **each one names the product** |

**Fire counts:**
- `blueprint.question_step.card_hidden`: true when the request arrived with no `objective_shown` and the stored value was true. Sent by the app as `card_hidden: true`.
- `blueprint.question_step.objective_asked_here`.

**The realistic-mix proof** reports both, plus `card_shown_stop` (3.D).

### 3.I Removal map note

The objective card stays in the removal map (section 16) and is removed when the old writer is set aside. **The card has produced 0 saved answers**: there are 0 `creator_knowledge` rows with `source_ref` beginning `asked:objective:`, ever.

### 3.J Build gate

**Nothing is built yet.** The build starts after the verdict on compare-6, lane A, and the release-switch PR, and only on the owner's build prompt.

---

## Addendum 3 to section 3: 3.E-1 final, plus two additions (2026-12-04)

### 3.K Durable count: first product builds stopped because the card was shown

**A "card stop"** is a final-path product request where all of the following hold:
- `objectiveAskedHere` is true (the card was shown or answered);
- the gap step would otherwise have asked;
- the request therefore stopped.

**Where it is recorded.** The stop has no generation row, so the record goes in `question_asks`. It is one row per card stop:

| Field | Value |
|---|---|
| `outcome` | `'shown'` (an allowed value) |
| `option_id` | `'fo'` |
| `slot_id` | `'card_stop'` |
| `entity_key` | `product:<id>` |
| `request_key` | The request's key |
| `tier` | `'stop'` |
| `source_kind` | `'card_stop'` |

Before the migration, `tier` and `source_kind` don't exist yet, so `angle = 'facts_only:card_stop'` carries the same mark.

**Is it her first product build on the final path?**
- The flag `first_final_product` is true when the account has **no earlier** row in either of these places:
  - `generations` with `blueprint.facts_only.final_writer = true` and the product door;
  - `question_asks` with `slot_id = 'card_stop'`.
- It is stored in `wording` as `'card_stop:first'` or `'card_stop:later'`. That is our label, not creator text, and needs no new column.

**Counts.** These are counts only, from that table:
- card stops per account;
- accounts whose **first** product build was a card stop;
- card stops after the first build. With 3.E-1 this should be ~0, because the app hides the card after the first response. A non-zero count means stale tabs, or the app's stored value being cleared.

**The `card_stop` row can never block a later question.** Its key `'card_stop'` is not a question key, so:
- `closedKeysFrom` and `questionRulesOk` ignore it;
- a test checks that.

**In proofs.** The realistic-mix proof reports `card_stop_first` and `card_stop_later`. These come next to `card_shown_stop` (3.D).

### 3.L The stop lists the questions v2 would have asked, so she can answer and retry

**What the server sends.** On a card stop, the server still runs the v2 question step to see what it would have asked: up to 3 questions for blocking, 1–2 for improving. It then returns the normal stop body (`thinStopBody`, `factsOnly.ts:750`, `questions: []`), with `next_steps` built in this order:
1. **The would-be questions, one step each.** `kind: 'question'`, `suggestion` = the question text, and `where` = the create screen (`NEXT_STEP_PLACES.create`), labelled "Answer and try again".
2. **The product steps from 3.C.** At least 2 steps, each naming the product.

Plus two fields:
- `final_writer: true`
- `retry_asks: true`

**Why the questions are not shown in the question card.** The section 3 rule (card shown → never ask) still holds for this request. The questions are listed as next steps only, and no answer box appears.

**The questions are NOT recorded as asked.** `question_asks` gets only the `card_stop` row, never one row per listed question. So:
- `askedKeys` / `questionRulesOk` cannot treat them as already asked on the retry;
- on the retry, v2 asks them for real.

A test checks that the retry asks exactly the listed questions, unless something changed in between.

**What happens on retry:**
- **New web app** (deployed after the edge, per 3.G):
  - The stop response carried `final_writer: true`, so the app has stored it, and on retry the card is hidden.
  - The stop screen adds a **"Try again"** button when `retry_asks: true`. It reruns the same build with the same inputs.
  - Because the card is now hidden, the gap step asks the listed questions in its normal question card, with answer boxes and "Skip". She answers, and the script is written, or stops only if nothing real remains.
- **Shipped web app** (between the edge deploy and the web deploy):
  - The stop screen already renders every step's `suggestion` with an "Open …" link (`V2Building.tsx:3293-3305`). She sees the questions as text.
  - The `kind: 'question'` value is accepted, because `kind` is a free string there.
  - A retry from the old app shows the card again, so it can produce a second card stop. That counts in `card_stop_later` and ends once the new app is live.

**Old path unchanged.** None of this runs unless `finalNow()` is true. The old path never sends `retry_asks` or `final_writer`, which is covered by the 3.H old-path test, extended to `retry_asks`.

### 3.M Added tests

| Test | Checks |
|---|---|
| `cardStop.count.test.ts` | A card stop writes exactly one `question_asks` row with `slot_id='card_stop'`, marked first or later correctly. It writes with the new columns when they exist, and falls back to `angle='facts_only:card_stop'` when they don't. It writes no row per listed question |
| `cardStop.nextSteps.test.ts` | The stop's `next_steps` hold the would-be questions (1–3, blocking or improving), then at least 2 product steps, each naming the product. `questions` is empty, and `retry_asks` and `final_writer` are true |
| `cardStop.retry.test.ts` | A retry with the card hidden (no `objective_shown`) asks the same questions as the listed ones, through the normal 409 question card. The `card_stop` row never closes or blocks a key |
| `V2Building.cardStop.test.tsx` | The stop screen shows a "Try again" button only when `retry_asks` is true. Pressing it reruns the build without `objective_shown`. The shipped stop screen (no `retry_asks` handling) still renders the question steps as text |
| `finalWriterField.oldPath.test.ts` (extended) | Old-path responses never contain `retry_asks` or `final_writer: true` |

### 3.N Build gate (unchanged)

Nothing is built. The build waits for all four of these:
1. the compare-6 verdict;
2. lane A;
3. the release-switch PR;
4. the owner's build prompt.
