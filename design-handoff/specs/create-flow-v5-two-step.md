# Create flow v5: the two-step reply (contract)

> **Superseded 10 Dec 2026.** The server shipped its own two free steps (`flow_step: 'questions' | 'directions'`, see `flowStepOf` in `supabase/functions/_shared/finalWriter.ts`), and the screens now use those for every account: Questions → Pick a direction → Write. `angle_after_answers` and `PICK_ANGLE` are not used by the server and must not be added. The client side is `apps/web/src/lib/createFlow.ts` (`angleRequestFields`, `readFlowStepReply`).


Owner decision, 2026-12-09: the creator answers the questions first, then picks a
direction, then Twin writes. Today `generate-blueprint` gets one request that
already carries the angle, so the client keeps today's order until the server
says it can do the new one. This page is what the client sends and expects.

Client code: `apps/web/src/lib/createFlow.ts` (readers, the switch) and
`apps/web/src/pages/v2/V2Building.tsx` (screens). Tests:
`apps/web/src/lib/createFlow.test.ts`, `apps/web/src/pages/v2/createFlowV5Order.test.tsx`.

## The switch

One per-account flag in the browser: `localStorage['twin.twoStep.<user id>'] = '1'`.

- It turns ON when any `generate-blueprint` 409 body carries
  `"angle_after_answers": true` (a `NEEDS_STORY` body or a `PICK_ANGLE` body).
- It turns OFF when a `NEEDS_STORY` body carries `"angle_after_answers": false`.
- A body without the field changes nothing.

The server should send `angle_after_answers: true` on every `NEEDS_STORY` it
sends once it supports the flow below. The first build after that uses the new
order. A client that already sent an angle (today's order) still works: the
server just writes with that angle, as now.

## Orders

| Switch | Order a creator sees |
|---|---|
| off (today) | Pick a direction → Write → (if `NEEDS_STORY`) Questions → Write |
| on | Write (no angle) → (if `NEEDS_STORY`) Questions → `PICK_ANGLE` → Pick a direction → Write |

With the switch off, the directions come from the client's own read
(`generate-blueprint` `mode: 'idea_questions'`, the `angles` it returns), as today.

## Requests (client → generate-blueprint)

Everything the request carries today stays the same (`goal`,
`selected_product_id`, `readiness_answers`, `skip_questions`, `fo_asked`,
`idempotency_key`, ...). Only the angle part changes:

1. **First request, switch on:** no `angle`, plus `"angle_after_answers": true`.
   Meaning: "this client can show the directions after the answers; do not write
   yet if no angle was picked."
2. **After the questions** (answered or skipped): the same request again with
   `readiness_answers` / `skip_questions: true` / `fo_asked`, still no `angle`,
   still `"angle_after_answers": true`.
3. **After she picks:** the same request again, plus
   `"angle": { "kind": "<kind>", "gist": "<gist>", "offered": ["<kind>", ...] }`
   (exactly today's shape). `angle_after_answers` is not sent.
4. **Nothing to pick** (a `PICK_ANGLE` with an empty `angles`): the same request
   with `"angle_after_answers": false` and no `angle`. Meaning: write now
   without a direction. The client never loops.

The same `idempotency_key` rides every request of one build, so nothing is charged
until a script is written.

## Replies the client expects (server → client)

- **Questions:** today's `NEEDS_STORY` 409, unchanged (`questions`, `can_skip`,
  `skip_label`, `asked_so_far`, `max_questions`, ...), plus
  `"angle_after_answers": true` once supported.
- **Answers done, pick a direction:** a new 409:

  ```json
  {
    "code": "PICK_ANGLE",
    "angle_after_answers": true,
    "angles": [
      { "kind": "feeling_story", "label": "Tell the moment it happened", "gist": "..." },
      { "kind": "result_first", "label": "Show it working", "gist": "..." }
    ],
    "error": "optional one-line lead shown under the heading"
  }
  ```

  - Send it only when the request had `angle_after_answers: true`, had no
    `angle`, and nothing else is missing (no question left to ask). Nothing is
    charged.
  - `angles`: 0 to 3 items, each `kind` + `gist` required, `label` optional
    (falls back to `kind`). The card shows only these three fields. 2 items get
    the board's thin-material note; 0 items makes the client re-send with
    `angle_after_answers: false`.
  - `error` (optional) replaces the line under "Pick a direction".
- **Script:** today's 200, unchanged.
- Every other reply (`thin stop`, `READINESS_INCOMPLETE`, `OUT_OF_REMIXES`, ...)
  is unchanged and handled as today.

## Not on the wire yet (left out of the card)

The board's "THE VIDEO OPENS LIKE THIS" line, "Uses:", "Needs:", "Feels:",
the "Twin's pick" badge and the "Needs a moment" state. If the server adds them
to `angles[]` later, the client can draw them; it does not invent them.
