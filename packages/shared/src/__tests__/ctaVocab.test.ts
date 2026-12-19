import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CTA_MECHANISMS } from '../cta'
import { CTA_TYPE_MECHANISM, MECHANISM_JOB, ctaJobOf, ctaMechanismOf } from '../ctaVocab'

// Parity with the producer: read CTA_TYPES straight from the worker's deep-read parser.
const parser = readFileSync(new URL('../../../../worker/src/learning/deepReadParse.ts', import.meta.url), 'utf8')
const CORPUS_CTA_TYPES = [...(parser.match(/export const CTA_TYPES = \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1])

describe('CTA vocab map (B4)', () => {
  it('found the worker list', () => { expect(CORPUS_CTA_TYPES.length).toBeGreaterThan(3) })
  it('maps every corpus cta_type and every mechanism', () => {
    expect(Object.keys(CTA_TYPE_MECHANISM)).toEqual(CORPUS_CTA_TYPES)
    expect(Object.keys(MECHANISM_JOB).sort()).toEqual([...CTA_MECHANISMS].sort())
  })
  it('reads a playbook cta_type as a mechanism and a writer job', () => {
    expect(ctaMechanismOf('link_or_dm')).toBe('link')
    expect(ctaJobOf('buy')).toBe('shop')
    expect(ctaJobOf('none')).toBeNull()
    expect(ctaJobOf(undefined)).toBeNull()
  })
})
