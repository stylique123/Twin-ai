import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CTA_MECHANISMS } from '../cta.js'
import { PLAYBOOK_CTA_TYPES, PLAYBOOK_CTA_TO_MECHANISMS, mechanismsForPlaybookCta } from '../playbookCta.js'

describe('playbook CTA types map onto the writer CTA mechanisms (clash map B4)', () => {
  it('lists exactly the worker deep read CTA_TYPES', () => {
    const src = readFileSync(fileURLToPath(new URL('../../../../worker/src/learning/deepReadParse.ts', import.meta.url)), 'utf8')
    const m = src.match(/export const CTA_TYPES = \[([^\]]*)\]/)
    expect(m).not.toBeNull()
    const worker = [...(m![1].matchAll(/'([^']+)'/g))].map((x) => x[1])
    expect([...PLAYBOOK_CTA_TYPES]).toEqual(worker)
  })

  it('maps every type, only onto real mechanisms', () => {
    for (const t of PLAYBOOK_CTA_TYPES) {
      for (const mech of PLAYBOOK_CTA_TO_MECHANISMS[t]) expect(CTA_MECHANISMS).toContain(mech)
    }
    expect(mechanismsForPlaybookCta('link_or_dm')).toEqual(['link', 'book'])
    expect(mechanismsForPlaybookCta('none')).toEqual([])
    expect(mechanismsForPlaybookCta('bogus')).toEqual([])
  })
})
