// THE PROMPT HANDED THE WRITER A BRACKETED TEMPLATE AND FORBADE BRACKETS.
//
// ⚠️⚠️ TWO INSTRUCTIONS CONTRADICTING EACH OTHER, ONE SCREEN APART. The scan is
// told to produce `hook_style` as a REUSABLE FILL-IN TEMPLATE — `dna.ts` and
// `worker/src/voice.ts` both give the example "[surprising number] + [who it is
// for] + comment [KEYWORD]" — and that string reached the writer raw, labelled
// only "Hook formula". The same prompt also says "A PLACEHOLDER IS A FAILED BEAT,
// NOT A DRAFT. Never write [Phone Model], [product name] ... or any other stand-in
// for a specific you do not have."
//
// Nothing said which rule applied to this input. A model handed a contradiction
// picks one.
//
// ⚠️ THE AUDIT'S REPORT FOR THIS DID NOT REPRODUCE, AND THE FIX IS STILL WORTH
// MAKING — which is why this file says so rather than claiming a symptom it
// cannot show. Measured on production: of 98 stored blueprints ONE contains
// '[KEYWORD]' and six contain any bracketed token, and of the 13 runs the audit
// covered, ZERO contain either; the six are June/July artifacts predating
// `normalizeHookLine`. The brackets the creator saw were most plausibly her DNA
// CARD, which renders `hook_style` verbatim as an editable field — a different
// surface, not fixed here. The contradiction is real either way.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const EDGE = readFileSync(join(root, 'supabase', 'functions', 'generate-blueprint', 'index.ts'), 'utf8')
const DNA = readFileSync(join(root, 'supabase', 'functions', '_shared', 'dna.ts'), 'utf8')
const VOICE = readFileSync(join(root, 'worker', 'src', 'voice.ts'), 'utf8')

describe('the contradiction this fixes is real, and both halves are asserted', () => {
  it('the scan is instructed to produce a bracketed template', () => {
    // ⚠️ THE PREMISE. If this ever stops being a template, the rule below becomes
    // noise and should go with it — so it is pinned in BOTH files that write it.
    for (const [name, src] of [['dna.ts', DNA], ['worker voice.ts', VOICE]] as const) {
      expect(src, name).toMatch(/reusable fill-in template/i)
      expect(src, name).toContain('[KEYWORD]')
    }
  })

  it('and the same prompt forbids writing a bracket', () => {
    expect(EDGE).toMatch(/A PLACEHOLDER IS A FAILED BEAT, NOT A DRAFT/)
  })
})

// The edge-side hook formula rule lived only in the old writer prompt (never sent on the
// final path) and was removed with it on 10 Dec. The scan-side premise above stays pinned.
