// "COVERED ONCE" AND "COVERED SIX TIMES" REACHED THE WRITER AS THE SAME LINE.
//
// ⚠️ THE ALREADY-COVERED LIST RENDERED ONLY THE SUBJECT. `times_seen` — how many
// of the creator's videos carried it — has existed on every row since 0121 and
// was never rendered anywhere, so a subject they have returned to six times
// arrived indistinguishable from one they mentioned once. Those are opposite
// instructions: the first is their THESIS, the thing their audience comes for;
// the second is a topic to approach from a new angle. Treating them the same
// either wastes their strongest subject or repeats their weakest.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const EDGE = readFileSync(join(REPO, 'supabase/functions/generate-blueprint/index.ts'), 'utf8')
const code = EDGE.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')

// The ALREADY COVERED list was only rendered on the old writer path (!fwClean).
// The final writer never receives it, so it can never be spoken (Dec 10).
describe('the covered list never reaches the final writer', () => {
  it('the edge no longer pushes an ALREADY COVERED block', () => {
    expect(code).not.toContain("knowledgeParts.push('\\nALREADY COVERED")
  })
})

describe('the yield has a denominator that is written down', () => {
  const JOB = readFileSync(join(REPO, 'worker/src/jobs/voice.ts'), 'utf8')

  // ⚠️ "1.63 ROWS PER TRANSCRIPT" DIVIDES BY VIDEOS, which hides the character
  // cap that actually decides how much text the extractor read. One owner holds
  // 162,668 characters against a 60,000-character ceiling, so ~100k has never
  // been read by any extraction — and that loss was recorded nowhere.
  it('build_voice stores the characters it read, not only the video count', () => {
    expect(JOB).toMatch(/transcript_chars: transcripts\.reduce\(\(n, t\) => n \+ t\.length, 0\)/)
    expect(JOB).toMatch(/videos_used: transcripts\.length/)
  })
})
