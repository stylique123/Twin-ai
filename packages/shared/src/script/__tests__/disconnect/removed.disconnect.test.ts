// QE v2 lane B (design section 0): only #4, #5 and #18 are removed, and nothing calls them any more.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import * as usefulness from '../../questionUsefulness'

const ROOT = join(__dirname, '..', '..', '..', '..', '..', '..')
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f)
  if (f === 'node_modules' || f === '__tests__' || f === 'generated' || f === 'dist') return []
  return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|mjs)$/.test(f) ? [p] : []
})
const CODE = [...files(join(ROOT, 'packages/shared/src')), ...files(join(ROOT, 'supabase/functions')), ...files(join(ROOT, 'apps/web/src')), ...files(join(ROOT, 'worker/src'))]
  .map((p) => readFileSync(p, 'utf8').replace(/^\s*\/\/.*$/gm, '')).join('\n')

describe('removed in lane B: no caller left', () => {
  it('#4 the old angle ladder and problem question: neither flag is read anywhere', () => {
    expect(CODE).not.toContain("'ANGLE_LADDER_ON'")
    expect(CODE).not.toContain("'ANGLE_PROBLEM_Q_ON'")
    expect('ladderQuestion' in usefulness).toBe(false)
    expect('PROBLEM_QUESTION_KEY' in usefulness).toBe(false)
  })
  it('#5 the usefulness rule: usefulQuestions, question_necessity and question_use are gone', () => {
    for (const s of ['usefulQuestions', 'candidatesFromNeedCheck', 'questionNecessity', 'questionUse']) expect(s in usefulness).toBe(false)
    expect(CODE).not.toMatch(/\busefulQuestions\(|\bquestionUse\(|QUESTION_USEFULNESS_KILL|bp\.question_use\b|bp\.question_necessity\b/)
  })
  it('#18 storeGap is gone', () => {
    // questionDeficit.ts itself is gone (deep audit N9, 13 Dec).
    expect(CODE).not.toMatch(/from '[^']*questionDeficit'/)
    expect(CODE).not.toMatch(/\bstoreGap\(/)
  })
  it('what lane B keeps: answerFactRow, the planner and its skip rule', () => {
    expect(typeof usefulness.answerFactRow).toBe('function')
    expect(typeof usefulness.planQuestionsForAngle).toBe('function')
    expect(usefulness.isSkipAnswer('Nothing specific, keep it general.')).toBe(true)
  })
})
