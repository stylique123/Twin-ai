import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { renderContentHistory } from '../contentHistory'

/**
 * TWO COPIES, AND THE PROMPT ONLY EVER SEES THE INLINE ONE.
 *
 * ⚠️ FOUND BY WALKING THE CALL GRAPH, NOT BY GREPPING NAMES. `generate-blueprint
 * /index.ts` carries 83 inline mirrors of shared code, because an edge function
 * cannot import `@twinai/shared`. A name-mention grep says 15 of them have no
 * test. That number is wrong: 9 are exercised THROUGH a caller that is tested —
 * `asksForBrollInline` has no test naming it, but `unsupplyableShotCountInline`'s
 * parity test evaluates the source slice containing it. Resolving the call graph
 * and taking the transitive closure leaves SIX that no test reaches, and only
 * these two of the six have a shared original they can drift from. The other
 * four are edge-only: untested, but with no second copy, so not a parity risk.
 *
 * ⚖️ DRIFT HERE IS NOT HYPOTHETICAL. #644 shipped a fix that was HALF APPLIED
 * because the edge mirror had diverged and production reads the edge copy. The
 * shared copy being correct is worth nothing on its own.
 */

const EDGE = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..',
    'supabase', 'functions', 'generate-blueprint', 'index.ts'), 'utf8')

/** Evaluate one inline function out of the edge source, with the TypeScript
 *  annotations the parity harness cannot run stripped exactly as the existing
 *  parity tests strip them. */
function loadInline(startMarker: string, endMarker: string, exportName: string): unknown {
  const start = EDGE.indexOf(startMarker)
  const end = EDGE.indexOf(endMarker)
  expect(start).toBeGreaterThan(-1)
  expect(end).toBeGreaterThan(start)
  const src = EDGE.slice(start, end)
    .replace(/: ReadonlySet<string>/g, '')
    .replace(/: RegExp\[\]/g, '')
    .replace(/: string\[\]/g, '')
    // ⚠️ ONE LEVEL OF NESTING, BECAUSE THE MIRRORS NOW HAVE IT. `[^}]*` stops at
    // the FIRST `}`, so a parameter type containing an inline object — such as
    // `hookChoice?: { source: ...; index: ... } | null` — left a dangling brace
    // and the harness died with `SyntaxError: Unexpected token ':'` instead of
    // reporting a parity result. A guard that cannot load the thing it guards
    // reports nothing, which is worse than reporting a failure.
    .replace(/interface \w+Inline \{(?:[^{}]|\{[^{}]*\})*\}/g, '')
    .replace(/: Array<\{(?:[^{}]|\{[^{}]*\})*\}>/g, '')
    .replace(/\)\s*:\s*\{[^}]*\}\s*\{/g, ') {')
    .replace(/: unknown\b/g, '')
    .replace(/: string \| null \| undefined/g, '')
    .replace(/: boolean\b/g, '')
    .replace(/: string\b/g, '')
  // eslint-disable-next-line no-new-func
  return new Function(`${src}; return ${exportName}`)()
}

describe('renderContentHistoryInline matches the shared original', () => {
  const inline = loadInline(
    'const MIN_PRIOR_VIDEOS = 2',
    '// ── PREMISE COMPATIBILITY',
    'renderContentHistoryInline',
  ) as (p: unknown[]) => string

  const cases: Array<[string, Array<Record<string, string>>]> = [
    ['below the floor, one video', [{ formatLabel: 'listicle', hook: 'Three things' }]],
    ['exactly at the floor', [
      { formatLabel: 'listicle', hook: 'Three things', premise: 'What I stopped doing' },
      { formatLabel: 'story', hook: 'I quit at 3am', premise: 'The night it broke' },
    ]],
    ['over the display cap', Array.from({ length: 11 }, (_, i) => ({
      formatLabel: `format ${i}`, hook: `hook ${i}`, premise: `premise ${i}`,
    }))],
    ['rows that are entirely blank', [
      { formatLabel: '', hook: '', premise: '' },
      { formatLabel: '  ', hook: '  ', premise: '  ' },
      { formatLabel: 'real', hook: 'real hook', premise: 'real premise' },
    ]],
    ['whitespace that must collapse', [
      { formatLabel: '  a   b  ', hook: '\n\nopened\there\n', premise: 'x   y' },
      { formatLabel: 'second', hook: 'second hook', premise: 'second premise' },
    ]],
    ['text past the truncation points', [
      { formatLabel: 'f', hook: 'h'.repeat(200), premise: 'p'.repeat(300) },
      { formatLabel: 'f2', hook: 'h2', premise: 'p2' },
    ]],
  ]

  for (const [name, prior] of cases) {
    it(name, () => {
      expect(inline(prior)).toBe(renderContentHistory(prior as never))
    })
  }
})


// ⚠️ A MIRROR NOBODY GUARDS IS THE DEFECT THIS FILE IS NAMED FOR. The regenerate
// classifier now exists twice — shared and inlined in generate-blueprint — and
// the rule it encodes (a prior row carrying none of the compared fields is
// `unknown`, never `without_edit`) is exactly the kind that rots silently in
// one copy while the other keeps telling the truth.
