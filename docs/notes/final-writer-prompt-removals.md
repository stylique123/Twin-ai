# Old-brief rules removed from the final writer's prompt

Applies only when the final writer is on (`FINAL_WRITER=on`, test accounts, not `writer: 'old'`). The old writer's prompt is unchanged; `oldWriterPrompt.disconnect.test.ts` proves it by rendering the prompt with the final switches off and comparing it with main.

Each rule is removed because it conflicts with one of the final writer's rules:

- **R1** the content is the beat plan, in order; the model only voices it
- **R2** hooks, transitions, closing questions and endings carry no facts
- **R3** 6 to 8 hook options, each 14 words or fewer
- **R4** length follows the plan
- **R5** at most one filler
- **R6** the call to action is only the one on file

File: `supabase/functions/generate-blueprint/index.ts` unless a shared file is named. Line numbers are approximate (the file moves).

## System prompt (16 cuts, one switch: `finalWriterSystem`)

| # | Rule (opening words) | Line | Conflicts with |
|---|---|---|---|
| 1 | "Four cognitive triggers. Every strong hook STACKS AT LEAST TWO…" and its 4 numbered lines | 5944 | R2 |
| 2 | "Derive hooks from the CREATOR'S OWN DNA and best-performing patterns…" | 5964 | R2, R3 |
| 3 | "THE COUNT IS THE FORMAT, AND IT IS A CONTRACT…" and its 6 sub-lines | 5973 | R1, R2 |
| 4 | "hook_options: give 5, ordered best first…" | 5988 | R3, R2 |
| 5 | "HOOK LENGTH IS A COUNT, NOT A FEELING. Every one of the five is 12 words or fewer…" | 5989 | R3 |
| 6 | "AT LEAST TWO of the five hooks must reuse…" | 5990 | R3, R2 |
| 7 | "The five hooks must be genuinely DIFFERENT angles…" | 5991 | R2, R3 |
| 8 | "If CREATOR DNA gives a point of view or an enemy, let at least one hook take their actual STANCE…" | 5992 | R2, R1 |
| 9 | "ONE STORY, ONCE. Tell each of the creator's stories in exactly one beat…" (that half only; the exact-number half stays) | 5998 | R1 |
| 10 | "Script beats must be realistic, full spoken paragraphs (typically 2 to 4 sentences per beat…)" | 5999 | R1, R4, R6 |
| 11 | "Make the script beats modular and cohesive… for ANY of the 5 hook options" | 6000 | R3, R1 |
| 12 | "KILL THE BORING MIDDLE…" and "THE RE-HOOK CARRIES SUBSTANCE…" ("NEVER WRITE A PROGRESS CHECK" stays) | 6025 | R1 |
| 13 | "RETENTION MAP: … One beat in the middle MUST be the re-hook…" (that sentence only) | 6058 | R1 |
| 14 | "Front-load the payoff promise… place ONE clear CTA near the end…" | 6028 | R6 |
| 15 | "general = a widely-known fact stated in NEUTRAL terms…", and `general` removed from the substance list | 6019, 6016 | R1, R2 |

## Reply format

| # | Rule | Line | Conflicts with |
|---|---|---|---|
| 16 | "at least 6 script beats" (schema minimum) | 5903 | R4 |

## Creator DNA block

| # | Rule | Line | Conflicts with |
|---|---|---|---|
| 17 | "ALREADY SAID IN HER LAST VIDEOS… do NOT use these stories or points…" (the list; "HER LAST OPENINGS" is still sent) | 12452 | R1, R4 |
| 18 | Knowledge board: "HOOK: build it from…", "PROOF:…", "CLOSE:…", "The hook options each start from a DIFFERENT one of…" | 12465 | R1, R2, R6 |
| 19 | "Hook formula (A FILL-IN TEMPLATE…)" and "Hook patterns (… use a DIFFERENT one per hook)" | 12470 | R2, R3 |
| 20 | "THE CREATOR'S OWN CALL TO ACTION: … Use their wording for the closing ask…" | 11429 | R6 |
| 21 | "CTA INTENT: …" (all four variants) | 11437 | R6 |
| 22 | "OBJECTIVE CONTRACT — …" | 12463 | R1, R6 |
| 23 | "THE SHAPE OF THIS VIDEO…" | 12464 | R1, R6 |
| 24 | "EARN THE ASK: between the hook and the close there must be…" | 11168 | R1, R6 |
| 25 | "Build the video out of THIS." (now "The BEAT PLAN below decides which of these are said."), and the item mark "a ready 'most people think X, actually Y' hook" | 11135, 11190 | R1, R2 |
| 26 | "THE ARC FOR THIS GOAL (each beat has one job)…" | 11256 | R1, R6, R4 |
| 27 | "SHAPE — STORY LEADS / PRODUCT LEADS / EQUAL…" | 11939 | R1, R6 |
| 28 | "THE ANGLE SHE PICKED… hook_options[0] opens this angle…" | 12463 | R1, R2 |
| 29 | "ALREADY WRITTEN FOR THIS CREATOR…" and "ALREADY COVERED — they have made a video about each of these…" | 10511, 11212 | R1 |
| 30 | Creator-type block: "Draw the five hooks from…", "Beat shape…", "Default close…" | 12471 | R3, R1, R6 |

## Hook rule block

| # | Rule | Line | Conflicts with |
|---|---|---|---|
| 31 | Family hook rule: "THIS VIDEO'S FAMILY…", "Draw the 5 hooks from AT LEAST 3 DIFFERENT moves…", "SHAPE FOR THIS FAMILY", "WORDS GO TO THE BODY", "PAY THE PROMISE OFF BEFORE THE ASK" | 13326 | R3, R2, R1, R4, R6 |
| 32 | Template skeleton: "TEMPLATE <id>, about N words. Polish each line below…" | 13277 | R1, R4, R6, R2 |
| 33 | Spine plan: "THE PLAN (one spine; every beat serves it)…", "SPINE BEATS…" | 13305 | R1, R6 |
| 34 | "HOOK CANDIDATES: also return hook_candidates…" | 13323 | R3, R2 |

## Writer-loop block (`packages/shared/src/script/planner/writerLoop.ts`)

| # | Rule | Line | Conflicts with |
|---|---|---|---|
| 35 | "THE HOUSE STRUCTURE (…). Build the script in this order…" | 198 | R1, R2, R6 |
| 36 | "Use every answer above in the script, at the beat it belongs to…" (the answers block) | 185 | R1 |
| 37 | "Use one of these only to name the problem (step 2) or shape the hook…" (the pain block) | 196 | R1, R2 |

## Facts-only block (`packages/shared/src/script/factsOnly.ts`)

| # | Rule | Line | Conflicts with |
|---|---|---|---|
| 38 | "Give at least 2 hook options, each from layer 1." | 126 | R3, R2 |
| 39 | '"link": ties to another of her real stored stories…' | 117 | R1 |
| 40 | "Do not copy more than about 8 words in a row from any item" | 123 | R6, R1 |
| 41 | "LENGTH: at least 6 script beats and about 70 to 90 spoken words…", and the old tail "THE STORY OF THIS SCRIPT… / LENGTH: about 70 to 90…" | 120; edge 13426 | R4 |

## Reference block

| # | Rule | Line | Conflicts with |
|---|---|---|---|
| 42 | "HER MOMENT FOR THIS VIDEO: … Tell THAT moment as the script's one story…" | 12521 | R1 |
| 43 | "PRODUCT MODE — THE SUBJECT IS THE … / THIS RUN'S ANGLE…" | 10265 | R1 |
| 44 | "HOW THIS VIDEO MUST END…" | 12995 | R6, R1 |
| 45 | "ALREADY COVERED: this creator has a video on this same premise… a different beat order" | 10512 | R1 |

## "Produce the full shootable blueprint" list (only when a beat plan is in the brief)

| # | Rule | Line | Conflicts with |
|---|---|---|---|
| 46 | "THE CALL TO ACTION IS A DIRECT-CONTACT ASK…" / "THE CALL TO ACTION SELLS…" | 13204 | R6 |
| 47 | "LENGTH IS DECIDED, NOT DISCOVERED. This video runs…" | 13462 | R4 |
| 48 | "WORD BUDGET: the chosen length is about N spoken words…" | 13462 | R4, R1 |
| 49 | "beat_plan: BEFORE writing any words, decide the video's shape…" (now "one entry per script beat, in the BEAT PLAN order") | 13462 | R1, R4 |
| 50 | "Open by hitting the audience pain above… include the mid-video re-hook beat…" | 13469 | R1, R2 |
| 51 | "Make the single CTA concrete… fall back to a save or a comment-bait question." | 13470 | R6 |
| 52 | "Write every script line TO ITS BEAT'S target_sec…" | 13472 | R4, R1 |
| 53 | "FIDELITY = CLOSE / BALANCED / LOOSE…" (the tone-clamp line stays) | 13466 | R1, R2 |
| 54 | "Produce the full shootable blueprint…, adapting the reference's proven structure…" (now "… The script is the BEAT PLAN above.") | 13461 | R1 |

Also removed, outside the 54:

- "DRAFT k: write a genuinely different version…" (test-only drafts), line 13521. R1.
- "REFERENCE MODE (…): … the shape above is used only where the reference gives no signal", line 12466. It refers to the removed shape line (23).

## Kept on purpose, and where each one is enforced on the final path

| Rule | Still in the prompt | Enforced in code |
|---|---|---|
| Sold out: never send viewers to buy | yes | The plan has no call-to-action beat (`noOffer`); the check cuts any link or buy ask when the plan has none |
| Disclosure (affiliate, sponsor) | yes | A script with no disclosure is refused before the check, as before. The disclosure sentence is then a required line: the check and the finish pass keep it as written |
| Review only: no purchase call to action | yes | Same as sold out: no call-to-action beat, buy asks cut |
| Question videos: say the question, give her answer | yes | Her answer is a planned beat that is always said; with no answer, the request asks once and then stops |

## Code that no longer runs after the writing call on the final path

- Template repair and spine repair (their blocks are no longer in the prompt).
- The hook engine (hooks are built in code from the plan).
- The goal call-to-action repair and the fallback call to action.
