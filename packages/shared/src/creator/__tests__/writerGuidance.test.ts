import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { normalizeCreatorType, CREATOR_TYPE_VALUES } from '../writerGuidance'
import { rulesForCreator } from '../creatorTypeRules'

const repo = join(__dirname, '..', '..', '..', '..', '..')

describe('legacy creator type names map onto the W12.2 types', () => {
  it('maps the names used in the repo', () => {
    expect(normalizeCreatorType('physical_product')).toBe('maker')
    expect(normalizeCreatorType('software')).toBe('maker')
    expect(normalizeCreatorType('service_coach')).toBe('coach')
    expect(normalizeCreatorType('coach_consultant')).toBe('coach')
    expect(normalizeCreatorType('Local Business')).toBe('local_business')
    for (const t of CREATOR_TYPE_VALUES) expect(normalizeCreatorType(t)).toBe(t)
    expect(normalizeCreatorType('wizard')).toBeNull()
    expect(normalizeCreatorType(7)).toBeNull()
  })
  it('every creator_type value in the repo fixtures maps to a type', () => {
    const panel = readFileSync(join(repo, 'scripts/ops/fixtures/fictional-panel.json'), 'utf8')
    const run = readFileSync(join(repo, 'eval/fixtures/live-runs/run-a.json'), 'utf8')
    const values = [...`${panel}\n${run}`.matchAll(/"creator_type":\s*"([^"]+)"/g)].map((m) => m[1])
    expect(values.length).toBeGreaterThan(5)
    for (const v of values) expect(normalizeCreatorType(v), v).not.toBeNull()
  })
  it('rulesForCreator accepts a legacy name when the flag is on', () => {
    expect(rulesForCreator('coach_consultant', { CREATOR_TYPE_RULES: 'on' })?.label).toBe('Coach or consultant')
  })
})
