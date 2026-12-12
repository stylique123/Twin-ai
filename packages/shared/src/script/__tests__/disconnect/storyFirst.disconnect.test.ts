// DISCONNECT TEST, ledger row 7: story-first (#1273, #1284). Kill switch STORY_FIRST=false.
// Fictional fixture only (a made-up potter). No model call.
import { describe, it, expect } from 'vitest'
import { restoreAskedStory, enforceStoryFirst } from '../../storyFirst'
import { EDGE, edgeAfter } from './edge'

const KILN = { id: 'k1', kind: 'experience', text: 'My first kiln load came out with every mug glued to the shelf because I glazed the bottoms.', basis: 'stated' }
const OPINION = { id: 'f1', kind: 'opinion', text: 'Beginners should test glaze on a tile first.', basis: 'stated' }
const NOTE = 'my first kiln load'
const SCRIPT = [
  { section: 'hook', line: 'Opening a kiln is the scariest part of pottery.' },
  { section: 'build', line: 'My first kiln load fused to the shelf overnight. Every glazed mug was glued to the shelf. Two glazes bubbled like melted wax.' },
  { section: 'close', line: 'Would you have opened that kiln?' },
]

/** The two edge steps under `storyFirstOn`: restore the named story (index.ts ~8100), tell it verbatim (~17066). */
function runFor(on: boolean) {
  let kept: Array<typeof KILN> = [OPINION]
  let script = SCRIPT.map((b) => ({ ...b }))
  if (on) {
    const rs = restoreAskedStory(kept, [KILN], NOTE, () => true)
    kept = rs.rows
    const story = kept.find((r) => r.id === KILN.id)
    if (story) script = enforceStoryFirst(script, story.text).script as typeof script
  }
  return { kept: kept.map((r) => r.id), script: script.map((b) => b.line) }
}

describe('STORY_FIRST disconnect', () => {
  it('one path: the switch is gone, so every account gets story-first', () => {
    expect(EDGE).not.toContain("'STORY_FIRST'")
    expect(EDGE).not.toMatch(/\bstoryFirstOn\b/)
  })
  it('her named story is restored and told word for word', () => {
    const on = runFor(true)
    expect(on).not.toEqual(runFor(false))
    expect(on.kept).toContain('k1')
    expect(on.script).toContain(KILN.text)
    expect(on.script.join(' ')).not.toMatch(/melted wax/)
  })
  it('the edge always calls both steps', () => {
    expect(edgeAfter("if (String(reference_note ?? '').trim()) {", 200)).toContain('restoreAskedStory(')
    expect(edgeAfter('if (storyFirstPick) {', 300)).toContain('enforceStoryFirst(')
  })
})
