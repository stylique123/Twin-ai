// GENERATED FROM packages/shared/src/corpus/nicheBucket.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// WHICH COARSE BUCKET A FREE-TEXT NICHE FALLS IN — the rule alone.
//
// ⚖️ MOVED HERE UNCHANGED FROM nicheQuestions.ts (2026-12-10) so the worker can
// carry a GENERATED copy (scripts/ci/generate_shared_pilot_core.mjs) instead of
// a hand copy: the worker now precomputes the niche vocabulary per bucket, and a
// second author of these patterns is how buckets would drift. No imports, on
// purpose — a generated module must stand alone. `nicheQuestions.nicheBucket`
// still answers every existing caller, typed to its NicheBucket union.

/**
 * ⚠️ ORDER MATTERS AND COMMERCE COMES FIRST. "ai tools for founders and business
 * idea validation" is both, and reading it as tech loses the fact that the
 * audience is founders — which is what changes the question.
 *
 * ⚖️ A KEYWORD RULE IS A GUESS WRITTEN DOWN, so it is kept small, visible, and
 * beaten by measurement: every pattern below matched at least one real stored
 * niche on 2026-09-09.
 */
export const BUCKET_PATTERNS: ReadonlyArray<{ bucket: string; test: RegExp }> = [
  // ⚠️ `viral products?|product ideas?` ADDED 2026-09-20 FOR 50 CORPUS CARDS and
  // ZERO creators — measured, because widening an EXISTING pattern (rather than
  // appending a new one) is the one edit here that could re-bucket somebody who
  // is already answering business questions. None does.
  { bucket: 'business', test: /\b(entrepreneur\w*|business\w*|startups?|founders?|scal\w+|hustles?|wealth|sales|b2b|saas|marketing|real estate|investing|property|resale|e-?commerce|viral products?|product ideas?)\b/i },
  { bucket: 'tech', test: /\b(ai|artificial intelligence|tech\w*|coding|software|develop\w*|android|ios|apps?)\b/i },
  { bucket: 'beauty_fashion', test: /\b(beauty|skincare|fashion|makeup|style|grooming)\b/i },
  { bucket: 'food', test: /\b(food|bak\w+|cook\w*|recipes?|kitchen|micro-?bakery|coffee|roast\w*|espresso|caf(e|é)s?|barista\w*|brew\w*)\b/i },
  { bucket: 'health', test: /\b(fitness|health\w*|physio\w*|training|wellness|rehab)\b/i },
  { bucket: 'creator', test: /\b(content creation|creators?|youtube|tiktok|short-?form|videography)\b/i },
  { bucket: 'entertainment', test: /\b(entertainment|humou?r|comedy|challenges?|dubbing|music|skits?|illusions?|magic)\b/i },
  // ⚠️⚠️ THE FOUR NICHES NOTHING CLASSIFIED, AND THEY WERE ALL ONE KIND OF
  // PERSON. Measured 2026-09-15 over the 47 distinct stored niches: exactly four
  // returned null, and every one of them makes or repairs a physical thing by
  // hand — "Leathercraft & Custom Bible Rebinding", "Handmade Soy Candles &
  // Personal Lifestyle Storytelling", "Mobile Auto Repair & Mechanic Storytime",
  // "Women's Empowerment & Trades". A bucket of four beats `beauty_fashion`'s
  // zero and `food`'s two, so this clears the bar this file sets for itself.
  //
  // ⚖️ LAST, SO COMMERCE AND FOOD STILL WIN. "Luxury resale" is business and
  // "micro-bakery" is food even though both involve making something; putting
  // this ahead of them would re-bucket creators whose questions are already
  // right. Every keyword below matched a real stored niche.
  { bucket: 'making', test: /\b(leather\w*|bookbind\w*|rebind\w*|handmade|hand-made|craft\w*|maker|makers|woodwork\w*|candles?|sewing|pottery|ceramics?|jewel\w*|basketry|trades?|tradie|mechanic\w*|repair\w*|restorations?|welding|carpent\w*|plumb\w*|electrician)\b/i },
  // ⚠️⚠️ APPENDED, NEVER REORDERED, AND THAT IS THE WHOLE SAFETY ARGUMENT.
  // `find` returns the FIRST match, so anything added below cannot move a
  // creator who already matches a pattern above. Measured before writing: of 53
  // ready voices, ZERO change bucket because of these four — they only catch
  // creators who matched nothing at all, whose questions were already the
  // generic bank. The gain is in the CORPUS, where 181 of the 183 unbucketed
  // classified cards now land somewhere.
  //
  // ⚖️ EVERY KEYWORD BELOW MATCHED A REAL STORED NICHE on 2026-09-20 — the bar
  // this file already sets for itself. `Education` 78 cards, `Lifestyle` 18,
  // `mindset and patience` + `feel-good productivity` + `Psychology` +
  // `Mindset and motivation` 13, `Automotive` 4.
  { bucket: 'education', test: /\b(education|educational|learning|teach\w*|tutorials?|stud(y|ies)|students?|exams?|school|university)\b/i },
  { bucket: 'mindset', test: /\b(mindset|motivation\w*|productivity|discipline|psychology|self-?improvement|patience|habits?|success)\b/i },
  { bucket: 'lifestyle', test: /\b(lifestyle|daily life|vlogs?|vlogging|routines?)\b/i },
  { bucket: 'automotive', test: /\b(automotive|cars?|auto|vehicles?|driving|motorcycles?)\b/i },
]

/** The bucket a stored niche falls in, or null when nothing matches. */
export function nicheBucketOf(niche: unknown): string | null {
  const t = typeof niche === 'string' ? niche.trim() : ''
  if (t === '') return null
  const first = BUCKET_PATTERNS.find((b) => b.test.test(t))?.bucket ?? null
  // ⚠️ AUDIT 2026-09-30: "micro coffee roasting business" landed in the broad
  // business bucket on the word "business" alone, so her niche page and her
  // writer were fed dropshipping and Prime Day. When "business" is only the
  // generic suffix and a specific bucket also matches, the specific one wins.
  if (first === 'business') {
    const bare = t.replace(/\b(small |micro |home |local )?business(es)?\b/gi, ' ')
    if (!BUCKET_PATTERNS[0].test.test(bare)) {
      const specific = BUCKET_PATTERNS.find((b) => ['food', 'beauty_fashion', 'health', 'making', 'automotive'].includes(b.bucket) && b.test.test(bare))
      if (specific) return specific.bucket
    }
  }
  return first
}
