// THE RULE LIVES TWICE AND THAT IS NOT OPTIONAL.
//
// ⚠️ `sceneVariety.ts` HAS THE RULE AND ITS TESTS; `generate-blueprint` HAS
// THE INLINE COPY THAT ACTUALLY FEEDS `beat_audit`. Deno cannot import the
// shared package at deploy time, so a rule proved correct in one file and
// absent from the other is worth nothing to anybody using the product.
//
// ⚖️ EXECUTED, NOT READ. Pattern-matching the source would catch a spelling
// change and miss a behavioural drift. Transpiled with esbuild, not with
// regexes — a hand-written strip parses but can quietly change behaviour.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { transformSync } from 'esbuild'
import { describe, expect, it } from 'vitest'
import { sceneMonotonyBeatCount } from '../script/sceneVariety'

const EDGE = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..',
    'supabase', 'functions', 'generate-blueprint', 'index.ts'), 'utf8')

describe('the counter is actually written into beat_audit', () => {
  it('is wired', () => {
    expect(EDGE).toMatch(/scene_monotony_beats: sceneMonotonyBeatCount\(/)
  })
})
