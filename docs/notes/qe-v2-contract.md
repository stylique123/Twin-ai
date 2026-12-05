# QE v2 contract: generate-blueprint ⇄ web app

The single connection point between the backend (main session: `generate-blueprint`,
`finalWriter.ts`, `factsOnly.ts`) and the web app (`V2Building.tsx`, `Result.tsx`,
`packages/shared/src/api.ts`). Field names were read from main at **9aa1a852**.

**Rule:** any change to a field name or shape is made here first, and in
`scripts/ops/fixtures/qe-response-shapes.json`, and the owner is told. Neither
side changes a field silently.

Both sides test against the same JSON:
- web: `apps/web/src/lib/qeV2.contract.test.ts` renders every example.
- backend (main session to add): a test that its responses match every example.

## 1. Question round (409 `NEEDS_STORY`, questions non-empty)

| Field | Type | Where set (9aa1a852) | App use |
|---|---|---|---|
| `code` | `'NEEDS_STORY'` | IDX:9646, IDX:18815 | route to question screen |
| `questions[]` | `{field, kind, question, quick?}` | IDX:9646 | 1–3 questions; `quick` = quick-answer chips |
| `can_skip` | `true` | IDX:9646, IDX:18815 | shows the skip button |
| `skip_label` | string | IDX:9646, IDX:18815 | skip button text (fallback "Skip and write now") |
| `asked_so_far` | number | IDX:9646, IDX:18815 (final path only) | stored, sent back as `fo_asked` |
| `max_questions` | `3` | same | hides the question screen once reached |
| `tier` | `'deepen'\|'gaps'\|'first_story'` | IDX:9646 | not shown |
| `error` | string | IDX:9646 | the question screen's lead sentence |

**The echo (important):** the server **reads** the count as `body.fo_asked`
(IDX:9607), not `asked_so_far`. The app sends `fo_asked = <last asked_so_far>` on every
later call for the same build. Answers go in `readiness_answers[field]`.

**Quick answers:** the server sends `quick: ['Yes','No']` on some questions. The app
shows `quick` chips when present. It never infers yes/no from the wording.

## 2. Skip

Request: `skip_questions: true` (plus `fo_asked`). The server writes from what is
known (IDX:9567): a 200 script, possibly with `final_note`, or `message_only`.

## 3. Script with a note (200)

`blueprint.final_note = { short: true, under_bar: boolean, missing: string[], off_topic?: true }`
(IDX:18823). The app shows **"What was missing"** above the script with each `missing`
line and a "Add it and run again" link (`/brain`, plus Create).

**Rename (backend):** the worker payload's `final_note` (`factsOnlyGateExtras`,
IDX:7386, the request note as a string) becomes **`request_note`**, so `final_note`
means only the object above. The app keeps its guard either way: it reads
`blueprint.final_note` only as an object and ignores a string.

## 4. Message only (409 `NEEDS_STORY`, `questions: []`)

`thinStopBody` (factsOnly.ts:750): `error`, `next_steps[] {kind, suggestion, where{path,label}}`,
`remedies[]`, and on the final path `stop_reason` and `missing[]`. The app shows the
message, "What was missing" (`missing[]`), and each next step with its link. There is
no free-text note box: her answers travel only under a question key (§6, card stop).

## 5. Angle choice

Angles come from `mode: 'idea_questions'` → `angles[] {kind, label, gist}`. The pick
rides the build request as `angle: {kind, gist, offered: string[]}` (IDX:17322
stores it as `blueprint.angle_choice`; IDX:9582 reads `angle.gist` into the gap step).
This already works the same in product, reference and idea modes.

## 6. Objective card (Option B / 3.E-1) and `final_writer`

- On 200, `blueprint.facts_only.final_writer === true` on the final path (IDX:18681).
- On 409, **top-level `final_writer: true` on every final-path 409**: the question
  round, the thin-script question, the message-only stop and the card stop. Every 409
  example in the fixtures carries it. **Pending: the backend must add this**, because
  9aa1a852 does not send it on 409s. The old path never sends it.
- The app stores the last value per account (localStorage `twin.finalWriter.<userId>`).
  It hides the objective card on the next product build only when the stored value is
  `true`. A response without the field clears it. With no stored value, the card shows
  exactly as today.
- **Card stop (design 3.L), `retry_asks: true`: pending backend, which lands first.**
  The would-be questions arrive in `next_steps` as
  `{kind: 'question', field, suggestion, quick?, where}`: `field` is the question key,
  `suggestion` is the question text. When `retry_asks` is true the app shows these
  steps as questions (answer boxes, quick chips) with a "Try again" button, and sends
  each answer as `readiness_answers[field]`. Steps of any other kind stay as links.
  Without `retry_asks` (or with no `field`), the steps show as plain links, as today.

## 6b. Update request ("what changed?")

An update request (what is new with X) where Twin does not know what changed ends as a
409 stop with next steps (fixture `update_stop`). It uses **the same shape as the card
stop**: `retry_asks: true`, `final_writer: true`, and the question in `next_steps` as
`{kind: 'question', field: 'mn:fo:update:what_changed', suggestion: 'What changed? …'}`,
with `stop_reason: 'update_unknown'` and `missing: ['What changed since last time']`.
The app shows it as a question with "Try again" and sends the answer as
`readiness_answers['mn:fo:update:what_changed']`. It is never a dead end.
**Pending backend:** the key `mn:fo:update:what_changed` and `stop_reason: 'update_unknown'`
are proposed here. If the backend uses other names, it changes this file first.

## 7. Loading

- The progress bar runs on a clock up to the server's 110 s guard
  (`FINAL_DELIVER_BY_MS = 110_000`, IDX:6478) and then holds at 95% until the script
  arrives. The existing 90 s "slow" note and the 300 s give-up stay.
- 10 s render fallback (design §11): if a question round cannot be rendered within
  10 s, the app sends `skip_questions: true`, so she is never stuck.

## What the backend must add (open items)

1. `final_writer: true` on every final-path 409 body (3.E-1).
2. `retry_asks: true` on the card-stop body (3.L), with each would-be question in `next_steps` as `kind: 'question'` **plus `field` (its question key)** and optional `quick`.
3. A backend test that matches its responses to `qe-response-shapes.json`.
4. Keep reading `fo_asked`. If it is renamed to `asked_so_far` on the request side, change this note first.
5. Rename the worker payload's `final_note` (request note string) to `request_note`.
6. The update-request stop (§6b): `retry_asks: true` with the 'what changed' question as a `kind: 'question'` step with its `field`.
