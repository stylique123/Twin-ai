// Production edit 993aa2cc (6 Dec 2026) failed in 25 s, but the card said
// "Queued…" until a manual reload. The status poll ran on `[id]` alone: on a page
// with no edit its first tick stopped the timer, and pressing "Make my AI edit"
// loaded the project once and never polled again. The poll must restart when an
// edit becomes active.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const RESULT = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'pages', 'Result.tsx'), 'utf8')

describe('the AI edit card keeps watching after the edit starts', () => {
  it('the status poll restarts when an edit becomes active', () => {
    const poll = RESULT.match(/getLatestEditProject\(id\)\.then[\s\S]*?\n {2}\}, \[([^\]]*)\]\)/)
    expect(poll, 'the edit status poll effect').not.toBeNull()
    expect(poll![1].split(',').map((s) => s.trim())).toEqual(['id', 'editActive'])
    expect(RESULT).toMatch(/const editActive = editProject != null && EDIT_PROJECT_ACTIVE_STATUSES\.includes\(editProject\.status\)/)
  })
})
