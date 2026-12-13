// EVERY WRITER TO `creator_knowledge`, PINNED — AND NONE OF THEM IS THE WRITER.
//
// ⚠️ THE QUESTION THIS ANSWERS, FROM A REAL REPORT. "Autumn Collection" kept
// appearing in one creator's scripts (a5416d6d, 4681cffe), and it IS stored in
// `creator_knowledge` (row f26eb603: kind 'product', source 'caption', text
// "Autumn Collection scrunchie bandanas", created 2026-09-22 12:46 by the DNA
// scan). The suspicion was a loop: a script invents a name, the name is
// persisted as knowledge, the next script cites it as grounded. Audited: no such
// path exists. The row came from the scan's reading of her captions; the fix for
// that is in goalFidelity.ts (inferred product rows are unconfirmed).
//
// ⚖️ THIS TEST KEEPS THE AUDIT TRUE. It scans every TypeScript source for a
// write to `creator_knowledge` (insert / upsert / update / delete on
// `.from('creator_knowledge')`, and the `merge_creator_knowledge` RPC) and pins
// the complete list with the sources each writer may emit. A new writer — above
// all, one in `generate-blueprint` persisting writer or blueprint output —
// fails here until someone decides, in this file, that it is allowed.
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(__dirname, '..', '..', '..', '..')
const DIRS = ['apps/web/src', 'packages/shared/src', 'supabase/functions', 'worker/src', 'scripts']

function walk(dir: string, out: string[] = []): string[] {
  let entries: string[] = []
  try { entries = readdirSync(dir) } catch { return out }
  for (const e of entries) {
    if (e === 'node_modules' || e === 'dist' || e === '__tests__' || e === 'generated') continue
    const p = join(dir, e)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx|mjs)$/.test(e) && !/\.test\.(ts|tsx|mjs)$/.test(e)) out.push(p)
  }
  return out
}

const codeLines = (t: string): string[] => t.split('\n').map((l) => (/^\s*(\/\/|\*|\/\*)/.test(l) ? '' : l))

/** file -> set of write operations found on creator_knowledge. */
function findWriters(): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>()
  const add = (f: string, op: string) => {
    const k = relative(ROOT, f)
    if (!found.has(k)) found.set(k, new Set())
    found.get(k)!.add(op)
  }
  for (const d of DIRS) {
    for (const f of walk(join(ROOT, d))) {
      if (f.includes('/scripts/ci/')) continue // guards that quote the call as test data
      const raw = readFileSync(f, 'utf8')
      if (!raw.includes('creator_knowledge')) continue
      const lines = codeLines(raw)
      lines.forEach((l, i) => {
        if (/\.rpc\(\s*['"]merge_creator_knowledge['"]/.test(l)) add(f, 'rpc:merge_creator_knowledge')
        if (!/\.from\(\s*['"]creator_knowledge['"]\s*\)/.test(l)) return
        const window = lines.slice(i, i + 4).join('\n')
        const m = window.match(/\.from\(\s*['"]creator_knowledge['"]\s*\)\s*\.(insert|upsert|update|delete)\(/)
        if (m) add(f, m[1]!)
      })
    }
  }
  return found
}

// ⚖️ THE COMPLETE, DECIDED LIST. Each entry: what it writes and why it is not
// writer output.
const ALLOWED: Record<string, { ops: string[]; sources: string[]; why: string }> = {
  'apps/web/src/lib/creatorAnswers.ts': {
    ops: ['insert', 'update'],
    sources: ['asked'],
    why: 'A creator\'s own typed answer (question card / typed material); update only stamps creator_confirmed_at.',
  },
  // 2026-12-12 second brain ("What Twin knows", owner approved): she edits her
  // own row in her own words (stamped confirmed), hides it, marks it "not me"
  // (superseded), or adds a story / answers the running-low story question.
  'apps/web/src/lib/herMemoryScreen.ts': {
    ops: ['insert', 'update'],
    sources: ['asked'],
    why: 'The creator editing, hiding or retiring her own memory rows, or typing a story herself (source asked).',
  },
  // 2026-09-30: "Not mine" on a product suggestion stamps creator_excluded_at
  // on her own row; it writes no text.
  'packages/shared/src/api.ts': {
    ops: ['update'],
    sources: [],
    why: 'The creator tapping "Not mine" on a product suggestion; stamps creator_excluded_at only.',
  },
  'supabase/functions/answer-beat-ask/index.ts': {
    ops: ['insert'],
    sources: ['asked'],
    why: 'The creator\'s typed answer to a beat ask.',
  },
  // 2026-09-24 (#990): the rotating objective question. The row is the
  // creator's TYPED answer from readiness_answers.claims, never script text.
  'supabase/functions/generate-blueprint/index.ts': {
    ops: ['insert', 'update'],
    sources: ['asked'],
    why: 'The creator\'s typed answer to the rotating objective question (objectiveAnswer.text).',
  },

  // 2026-10-04 (0279): private by meaning; can only set sensitive=true and
  // stamp privacy_checked_at; writes no text and never un-marks.
  'worker/src/nicheBrain/privacyByMeaning.ts': {
    ops: ['update'],
    sources: [],
    why: 'The privacy reader: marks rows private and stamps privacy_checked_at; writes no text.',
  },
  // 2026-10-03 (0273): her rating note rejects a fact ("the two-pound batches
  // I've excluded"); stamps creator_excluded_at only, writes no text.
  'worker/src/nicheBrain/lessons.ts': {
    ops: ['update'],
    sources: [],
    why: 'The correction pass: stamps creator_excluded_at on facts her rating note rejects; writes no text.',
  },
  // 2026-10-13: the fictional creator panel seed (owner-run, service role) writes
  // MADE-UP stories from scripts/ops/fixtures/fictional-panel.json onto the six
  // fictional test accounts only (delete + re-insert, source 'asked').
  'scripts/ops/seedFictionalPanel.mjs': {
    ops: ['delete', 'insert'],
    sources: ['asked'],
    why: 'Seeds the fictional panel accounts\' made-up stories from a committed fixture; never a real creator, never writer output.',
  },
  // 2026-12-11: the one-copy full-loop check seeds a fixture creator's answers
  // into a THROWAWAY database built inside the CI runner (never staging/prod).
  // 2026-12-12: the seed moved to the suites' shared helper (one copy).
  'scripts/full-loop/lib.mjs': {
    ops: ['insert'],
    sources: ['asked'],
    why: 'CI-only: seeds fixture answers into the throwaway full-loop database; never a real creator, never writer output.',
  },
  // 2026-12-12: the Create-edges suite stands in for a finished scan (her
  // fixture lines as 'transcript') in the throwaway database, to check
  // scan-questions builds only from her lines and writes nothing.
  'scripts/full-loop/createEdges.mjs': {
    ops: ['insert'],
    sources: ['transcript'],
    why: 'CI-only: fixture scan rows in the throwaway full-loop database; never a real creator, never writer output.',
  },
  'worker/src/knowledgeInsert.ts': {
    ops: ['rpc:merge_creator_knowledge', 'insert', 'update'],
    sources: ['caption', 'transcript'],
    why: 'The DNA scan / voice / remine jobs: a model reading HER posts, never a generated script.',
  },
}

describe('creator_knowledge writers', () => {
  const found = findWriters()

  it('the set of writers is exactly the decided list', () => {
    expect([...found.keys()].sort()).toEqual(Object.keys(ALLOWED).sort())
  })

  it('each writer performs only its decided operations', () => {
    for (const [file, ops] of found) {
      for (const op of ops) expect(ALLOWED[file]?.ops, `${file} does ${op}`).toContain(op)
    }
  })

  it('generate-blueprint never persists writer or blueprint output as knowledge', () => {
    const src = readFileSync(join(ROOT, 'supabase/functions/generate-blueprint/index.ts'), 'utf8')
    const code = codeLines(src).join('\n')
    // Its ONLY inserts are the creator's own typed answers (source 'asked'):
    // the objective answer, and a spec-question answer (2026-10-04) — never a
    // line of the generated script.
    const allInserts = [...code.matchAll(/\.from\(\s*['"]creator_knowledge['"]\s*\)\.insert\(\{([\s\S]*?)\}\)/g)].map((m) => m[1])
    // CHECK THIS LINE (backlog d, trial only): the one insert of a script line,
    // and only after HER tap says it is true for her — owner-confirmed, its own source.
    const checkLine = allInserts.filter((i) => /source:\s*'check_line'/.test(i))
    expect(checkLine).toHaveLength(1)
    expect(checkLine[0]).toMatch(/creator_confirmed_at: now/)
    expect(checkLine[0]).toMatch(/basis: 'stated'/)
    // Plan v5.1 M (trial only): her answer to an angle question, built by the
    // pure answerFactRow (source 'asked', basis 'stated', owner-confirmed).
    const mn = allInserts.filter((i) => /^\s*\.\.\.row\b/.test(i))
    // SPINE_COMPLETE (trial, default off): her answer to the missing_problem
    // question, read from readiness_answers['spine.problem'], same pure row.
    // FACTS_ONLY_WRITER (default off): the angle store's same row, with the
    // question key (0298) when the flag is on, and the plain insert if 0298 is
    // not applied yet. Still her answer, built only by answerFactRow.
    // QE v2 (design 8.1): the final path writes the same row and reads back its id to link the question (three more literal inserts).
    expect(mn).toHaveLength(7)
    expect(code).toMatch(/const row = [\s\S]{0,200}answerFactRow\(\{ ownerId: user\.id[^}]*answer: herAnswer/)
    expect(code).toMatch(/const row = answerFactRow\(\{ ownerId, [\s\S]{0,200}key: 'spine:problem'[\s\S]{0,60}answer: problemAnswer\.text/)
    expect(code).toMatch(/let problemAnswer = problemAnswerItem\(rawProblem\)/)
    expect(code).toMatch(/const rawProblem = \(body\.readiness_answers [^\n]*\[SPINE_PROBLEM_KEY\]/)
    const inserts = allInserts.filter((i) => !checkLine.includes(i) && !mn.includes(i))
    // 2026-10-05: an answer is split into what is hers now and the claim
    // sentences held for her yes — still only her own words, two rows each.
    expect(inserts.length).toBe(4)
    for (const i of inserts) expect(i).toMatch(/text:\s*(objectiveAnswer\.text|objectiveGate|clipAtSentence\((objectiveGate|gate)\.(keptText|heldText)\))/)
    for (const i of inserts) expect(i).toMatch(/source:\s*'asked'|\.\.\.base/)
    expect(code).toMatch(/const base = \{[\s\S]{0,200}source: 'asked'/)
    for (const i of inserts) expect(i).not.toMatch(/blueprint|script|bp\./)
    expect(code).not.toMatch(/\.from\(\s*['"]creator_knowledge['"]\s*\)\s*\.(upsert|delete)\(/)
    expect(code).not.toMatch(/merge_creator_knowledge/)
    // Its only write is the spend ledger (used_count / last_used_at via 0215).
    expect(code).toMatch(/rpc\('record_knowledge_use'/)
  })

  it('the typed-answer writers emit only `asked`, and the scan emits only caption/transcript', () => {
    const answers = readFileSync(join(ROOT, 'supabase/functions/answer-beat-ask/index.ts'), 'utf8')
    expect(answers).toMatch(/source:\s*'asked'/)
    const scan = [
      'worker/src/jobs/scrapeDna.ts', 'worker/src/jobs/voice.ts', 'worker/src/jobs/remineKnowledge.ts',
    ].map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n')
    const emitted = new Set([...scan.matchAll(/(?:^|[\s{,])(?:__)?source:\s*'([a-z_]+)'/gm)].map((m) => m[1]))
    for (const s of emitted) expect(ALLOWED['worker/src/knowledgeInsert.ts']!.sources).toContain(s)
  })
})
