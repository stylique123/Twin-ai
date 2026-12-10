// THE ONLY WRITE IN THIS PRODUCT WHERE THE CREATOR STATES A POSITION DIRECTLY.
//
// ⚠️ AN ANSWER LANDS IN TWO PLACES AND THEY MEAN DIFFERENT THINGS. The sentence
// becomes a `creator_knowledge` row — it is knowledge, and belongs where the
// writer already looks. The fact that the question was PUT becomes a
// `creator_questions_put` row, so it is never asked again. Storing the answer in
// the log as well would create two records that can disagree about what the
// creator said, and the store would lose.
//
// ⚠️⚠️ THIS HEADER USED TO SAY THE OPPOSITE OF WHAT THE CODE DOES, and it
// stated the exact reasoning that destroyed twelve creators' answers. It read:
//
//   "THE LOG IS WRITTEN EVEN WHEN THE KNOWLEDGE WRITE FAILS, AND ON PURPOSE.
//    Being asked the same question twice because an insert failed is a worse
//    experience than a lost answer, and the creator can always say it again in
//    their own words. Ordering follows from that: log first, knowledge second."
//
// #724 reversed the ordering and the header was left behind, so a reader would
// have taken the old trade-off as current policy — the same defect one layer
// up from the code: a claim that is no longer true and nothing to catch it.
//
// ⚖️ THE ORDER IS NOW KNOWLEDGE FIRST, LOG SECOND, and the trade-off is stated
// the right way round: being asked twice is an annoyance; losing the only copy
// is destruction. Marking a question answered before the answer is safe makes
// the loss silent AND permanent, because the question is never put again.
//
// ⚠️ AND "the creator can always say it again" WAS FALSE IN PRACTICE. Measured
// 2026-09-07: `creator_questions_put` held TWELVE rows marked `answered` from
// FOUR creators while `creator_knowledge` held ZERO rows with source='asked'.
// They could not say it again — they were never asked again. The insert had
// been failing on a CHECK constraint that never listed 'asked' (0189), and
// this ordering is what hid it for weeks.
import { supabase } from './supabase'
import { typedMaterialToKnowledge } from '@twinai/shared'
import type { StoreCounts } from '@twinai/shared'
import { answerToKnowledge, type CreatorQuestion, type StoredKnowledgeItem, type ScanKnowledgeRow, type ScanProduct } from '@twinai/shared'

/**
 * Record that a question was DISPLAYED.
 *
 * ⚠️ THE MEASUREMENT THAT DID NOT EXIST. Until this, "nobody answers" and
 * "nobody was asked" were the same zero: 0128 wrote a row on answer or skip
 * only, so a creator who scrolled past the card left no trace. Production on
 * 2026-08-26 held 0 rows against 22 creators who had generated 41 scripts, and
 * that number was equally consistent with the card never rendering and with
 * every creator ignoring it.
 *
 * ⚖️ BEST-EFFORT AND SILENT. An impression that fails to record must never cost
 * the creator the question itself, so this returns nothing and throws nothing.
 * Its absence understates the denominator, which is the honest direction to
 * fail: it can only make the answer rate look BETTER than it is, never worse.
 */
export async function markQuestionShown(questionId: string): Promise<void> {
  try { await markPut(questionId, 'shown') } catch { /* an unrecorded impression is not the creator's problem */ }
}

/** Every question already put to this creator — answered OR skipped.
 *
 *  ⚠️ RETURNS null, NOT [], WHEN IT CANNOT READ. An empty array means "nothing
 *  has been asked yet" and would make the UI open with question one; a failed
 *  read means we do not know, and the right move on not-knowing is to ask
 *  nothing at all. The two must not collapse. */
export async function loadQuestionsPut(): Promise<string[] | null> {
  try {
    const { data: auth } = await supabase.auth.getUser()
    const ownerId = auth?.user?.id
    if (!ownerId) return null
    // ⚠️ 'shown' IS EXCLUDED, AND THE FEATURE DIES WITHOUT THIS FILTER.
    // `nextQuestion` retires every id in the list it is handed, so a 'shown' row
    // reaching it would retire the question the moment it was displayed -- each
    // creator would be asked exactly one question, once, forever. 'shown' means
    // seen and not acted on, which is precisely the state that SHOULD come back.
    const { data, error } = await supabase
      .from('creator_questions_put')
      .select('question_id')
      .eq('owner_id', ownerId)
      .in('outcome', ['answered', 'skipped'])
    if (error) {
      // A table that does not exist yet (0128 unapplied) is not-knowing, not empty.
      console.warn('questions-put not read', error.message)
      return null
    }
    return (data ?? []).map((r) => String((r as { question_id?: unknown }).question_id ?? ''))
  } catch (err) {
    console.warn('questions-put not read', err)
    return null
  }
}

/** Record that a question was put and declined. Never throws. */
export async function skipQuestion(questionId: string): Promise<boolean> {
  return markPut(questionId, 'skipped')
}

/** Store an answer as stated knowledge, and close the question.
 *
 *  ⚖️ RETURNS THE REFUSAL REASON RATHER THAN A BARE FALSE. "Too long" and "we
 *  could not save it" need different sentences in front of a creator who just
 *  typed three sentences, and only this layer knows which happened. */
export async function answerQuestion(
  question: CreatorQuestion,
  answer: string,
  voiceId: string | null,
): Promise<{ ok: true } | { ok: false; reason: 'empty' | 'too_short' | 'too_long' | 'not_saved' }> {
  const built = answerToKnowledge(question, answer)
  if (!built.ok) return built

  try {
    const { data: auth } = await supabase.auth.getUser()
    const ownerId = auth?.user?.id
    if (!ownerId) return { ok: false, reason: 'not_saved' }

    // ⚠️⚠️ THE ANSWER FIRST, AND THIS ORDER USED TO BE THE OTHER WAY ROUND.
    //
    // The old comment reasoned it out and picked the wrong failure to accept:
    // "if the knowledge insert fails after this, the creator has lost a
    // sentence; if it were the other way round they would be asked the same
    // question again". Being asked twice is a small annoyance. Losing what they
    // typed is destroying the only copy — and marking it `answered` first means
    // they are never asked again, so the loss is silent AND permanent.
    //
    // ⚠️ IT IS NOT HYPOTHETICAL. Measured in production 2026-09-07:
    // `creator_questions_put` holds TWELVE rows marked `answered` from FOUR
    // creators, and `creator_knowledge` holds ZERO rows with source='asked'.
    // Twelve real answers, every one marked as taken, not one stored. The
    // insert was failing on a CHECK constraint that did not list 'asked'
    // (0189), and this ordering is what made the failure invisible.
    //
    // ⚖️ SO THE MARK ONLY HAPPENS ONCE THE ANSWER IS SAFE. If the mark then
    // fails, they may see the question again with their answer already stored —
    // which is the failure worth having, because nothing is lost.
    const row = {
      owner_id: ownerId,
      voice_id: voiceId,
      kind: built.row.kind,
      text: built.row.text,
      evidence: built.row.evidence,
      basis: built.row.basis,
      source: built.row.source,
      confidence: built.row.confidence,
      times_seen: built.row.times_seen,
      source_ref: built.row.source_ref,
      // ⚖️ `last_observed_at` IS NOW, BECAUSE THEY SAID IT NOW. Leaving it null
      // would make a position stated today look older than one read off a
      // two-year-old video, and the writer ranks partly on recency.
      last_observed_at: new Date().toISOString(),
    }
    // ⚖️ THE QUESTION SHE ANSWERED TRAVELS WITH THE ANSWER (0298), so the
    // writer sees what was asked, and a scan question's topic closes that topic
    // for the writer's own questions. Until 0298 is applied the columns are
    // missing and the answer is saved without them, never lost.
    const linked = {
      ...row,
      question_text: question.ask.slice(0, 400),
      ...(question.topicKey ? { topic_key: question.topicKey.slice(0, 160) } : {}),
    }
    let { error } = await supabase.from('creator_knowledge').insert(linked)
    if (error && (error.code === '42703' || error.code === 'PGRST204' || /question_text|topic_key/.test(error.message ?? ''))) {
      ({ error } = await supabase.from('creator_knowledge').insert(row))
    }
    if (error) {
      // ⚠️ AND THE QUESTION IS NOT MARKED ANSWERED, so they will be asked
      // again rather than losing the sentence for good.
      console.warn('answer not stored as knowledge', error.message)
      return { ok: false, reason: 'not_saved' }
    }
    await markPut(question.id, 'answered')
    return { ok: true }
  } catch (err) {
    console.warn('answer not stored as knowledge', err)
    return { ok: false, reason: 'not_saved' }
  }
}

/** ⚠️ UPSERT, NOT INSERT. 0128 puts a unique index on (owner, question) so the
 *  never-ask-twice rule cannot be lost to a race — which means a creator who
 *  skipped a question and later answers it would collide. That transition is
 *  legitimate and is the one thing allowed to change about a row. */
async function markPut(questionId: string, outcome: 'answered' | 'skipped' | 'shown'): Promise<boolean> {
  try {
    const { data: auth } = await supabase.auth.getUser()
    const ownerId = auth?.user?.id
    if (!ownerId) return false
    const { error } = await supabase
      .from('creator_questions_put')
      .upsert({ owner_id: ownerId, question_id: questionId, outcome }, { onConflict: 'owner_id,question_id' })
    if (error) {
      console.warn('question-put not recorded', error.message)
      return false
    }
    return true
  } catch (err) {
    console.warn('question-put not recorded', err)
    return false
  }
}

/** Everything the scan already extracted for this creator, for the three story
 *  slots to be CONFIRMED against rather than asked for cold.
 *
 *  ⚠️ RETURNS null, NOT [], WHEN IT CANNOT READ — the same distinction
 *  `loadQuestionsPut` draws, for the same reason. An empty array means "the
 *  scan found nothing, show blank boxes", which is a true and common state; a
 *  failed read means we do not know. Both end in blank boxes here, so the
 *  creator is never worse off, but collapsing them would hide a broken read
 *  behind a legitimate-looking outcome.
 *
 *  ⚖️ READ-ONLY, AND IT WRITES NOTHING. Showing a creator their own sentence is
 *  not the creator saying it. Nothing lands in the store until they confirm. */
/**
 * How many knowledge rows of each kind this creator has, for deficit weighting.
 *
 * ⚠️ EVERY SOURCE, UNLIKE `loadExtractedKnowledge`. That one filters to spoken
 * transcript material because it feeds story SUGGESTIONS, where a caption never
 * attested anything. This counts the STORE, and an answered question fills the
 * store just as truly as an extracted one — filtering by source here would
 * report a creator who has answered five questions as having none, and ask them
 * the same kind forever.
 *
 * ⚠️ NULL MEANS UNREADABLE, NEVER EMPTY. `nextQuestionByDeficit` treats null as
 * "fall back to bank order"; returning `{}` on a failed read would claim every
 * kind is scarce and silently disable the weighting while looking like it works.
 */
export async function loadKnowledgeCounts(): Promise<StoreCounts | null> {
  try {
    const { data: auth } = await supabase.auth.getUser()
    const ownerId = auth?.user?.id
    if (!ownerId) return null
    const { data, error } = await supabase
      .from('creator_knowledge')
      .select('kind')
      .eq('owner_id', ownerId)
      .limit(1000)
    if (error) {
      console.warn('knowledge counts not read', error.message)
      return null
    }
    const counts: Record<string, number> = {}
    for (const row of data ?? []) {
      const k = String((row as { kind?: unknown }).kind ?? '').trim()
      if (k) counts[k] = (counts[k] ?? 0) + 1
    }
    return counts as StoreCounts
  } catch (err) {
    console.warn('knowledge counts not read', err)
    return null
  }
}

/** Mark an extracted row as personally confirmed by the creator.
 *
 * ⚠️⚠️ THIS IS NOT AN ANSWER, AND THE DISTINCTION IS THE WHOLE POINT (0219). The
 * row already exists, so confirming adds NO supply — what it adds is trust, on a
 * claim she has now personally vouched for. It deliberately does NOT touch
 * `creator_questions_put`: marking the question answered here would mean she is
 * never asked again, and one tap would permanently trade the story we do not
 * have for a re-label of one we do. The question stays open.
 *
 * ⚖️ BEST-EFFORT. She is mid-onboarding; losing a confirmation costs a trust
 * upgrade, and blocking her on it costs the sign-up.
 */
export async function confirmExtractedRow(rowId: string): Promise<boolean> {
  try {
    const { data: auth } = await supabase.auth.getUser()
    const ownerId = auth?.user?.id
    if (!ownerId || !rowId) return false
    const { error } = await supabase
      .from('creator_knowledge')
      .update({ creator_confirmed_at: new Date().toISOString() })
      .eq('id', rowId)
      .eq('owner_id', ownerId)
    if (error) {
      // An unapplied 0219 is the ordinary case until it is applied, and it must
      // cost the confirmation and nothing else.
      console.warn('confirmation not recorded', error.message)
      return false
    }
    return true
  } catch (err) {
    console.warn('confirmation not recorded', err)
    return false
  }
}

/**
 * Keep what the creator typed into the idea or product boxes.
 *
 * ⚠️⚠️ THE COUNTER SAT AT "2 real stories and 1 number" THROUGH A WHOLE TEST
 * SESSION that fed it three onboarding answers, four idea-mode paragraphs and
 * several product-mode answers. `creator_knowledge` had three writers and none
 * of them was this box, so every one of those sentences reached exactly one
 * script and then existed nowhere.
 *
 * ⚖️ BEST EFFORT, AND NEVER IN FRONT OF THE SCRIPT. The creator asked for a
 * video, not for a knowledge row; a failure here must cost the row and nothing
 * else. Same posture as `recordScriptEdit`, for the same reason.
 *
 * ⚖️ ONE ROW PER (generation, field), SO A RETRY CANNOT DOUBLE-COUNT. The
 * `source_ref` carries both, and a creator who regenerates the same idea gets
 * one row rather than a pool quietly inflating with copies of one sentence.
 */
export async function storeTypedMaterial(
  typed: unknown,
  opts: { generationId: string; field: string; voiceId: string | null },
): Promise<{ ok: boolean; reason?: string }> {
  const sourceRef = `typed:${opts.field}:${opts.generationId}`
  const built = typedMaterialToKnowledge(typed, sourceRef)
  if (!built.ok) return { ok: false, reason: built.reason }
  try {
    const { data: auth } = await supabase.auth.getUser()
    const ownerId = auth?.user?.id
    if (!ownerId) return { ok: false, reason: 'not_signed_in' }
    const { error } = await supabase.from('creator_knowledge').insert({
      owner_id: ownerId,
      voice_id: opts.voiceId,
      kind: built.row.kind,
      text: built.row.text,
      basis: built.row.basis,
      // ⚠️ `asked` IS THE SOURCE, AND THAT IS NOT A LIE OF CONVENIENCE. The
      // column's CHECK lists the sources the store accepts, and this material
      // has the same provenance as an answered question: the creator typed it
      // themselves, in their own words, just now. `source_ref` carries the
      // distinction (`typed:` rather than `asked:`) for any reader that needs it
      // — including `storySuggestions`, whose `isAlreadyAsked` refuses to offer
      // back a row that came from a question, and correctly does not refuse
      // this one.
      source: 'asked',
      confidence: built.row.confidence,
      times_seen: built.row.times_seen,
      source_ref: built.row.source_ref,
      last_observed_at: new Date().toISOString(),
    })
    if (error) {
      // A duplicate is a retry, not a failure worth reporting as one.
      if (/duplicate key|unique/i.test(error.message)) return { ok: true }
      console.warn('typed material not stored', error.message)
      return { ok: false, reason: 'not_saved' }
    }
    return { ok: true }
  } catch (err) {
    console.warn('typed material not stored', err)
    return { ok: false, reason: 'not_saved' }
  }
}

export async function loadExtractedKnowledge(
  voiceId: string | null = null,
): Promise<StoredKnowledgeItem[] | null> {
  try {
    const { data: auth } = await supabase.auth.getUser()
    const ownerId = auth?.user?.id
    if (!ownerId) return null
    // ⚠️⚠️ `cost` AND `consensus` WERE MISSING, AND THEY ARE THE TWO FIELDS THE
    // SUGGESTER ACTUALLY DECIDES ON. `fillsExpensiveLesson` returns null unless
    // `item.cost` is recorded; `fillsContrarian` returns null unless
    // `item.consensus` is. Neither column was selected here, so both read
    // `undefined` on every row and BOTH SLOTS COULD NEVER SUGGEST ANYTHING —
    // no matter what the creator had said on camera.
    //
    // ⚠️ AND IT TYPECHECKED, which is why it survived. `StoredKnowledgeItem`
    // declares both as OPTIONAL (`cost?`, `consensus?`) because a row genuinely
    // may not have them — so a loader that never fetches them is indistinguishable
    // to the compiler from one whose rows happen to be empty.
    //
    // ⚖️ MEASURED 2026-09-20 ON THE REAL STORE: of 40 voices with usable
    // knowledge, 19 hold an opinion carrying a named consensus and 5 hold an
    // experience carrying a cost. Every one of those 24 saw three blank boxes.
    // Only `best_result` ever fired, because it reads `text`, which IS selected.
    const { data, error } = await supabase
      .from('creator_knowledge')
      .select('id, kind, text, basis, source, source_ref, cost, consensus, evidence, creator_confirmed_at, voice_id')
      .eq('owner_id', ownerId)
      // ⚠️ SPOKEN MATERIAL ONLY. A caption never attested anything — see
      // `storySuggestions.ts`. Filtering here as well as in the matcher keeps
      // the rows that cannot possibly qualify off the wire.
      .eq('source', 'transcript')
      .eq('basis', 'stated')
      .order('last_observed_at', { ascending: false, nullsFirst: false })
      .limit(200)
    if (error) {
      // ⚠️ AN UNKNOWN COLUMN REJECTS THE WHOLE SELECT (PGRST204/42703), so a
      // store without `cost`/`consensus`/`voice_id` must fall back rather than
      // cost the creator every suggestion. Narrower, never nothing.
      if (/cost|consensus|voice_id/i.test(`${error.message} ${error.details ?? ''}`)) {
        const { data: legacy } = await supabase
          .from('creator_knowledge')
          .select('id, kind, text, basis, source, source_ref, evidence, creator_confirmed_at')
          .eq('owner_id', ownerId)
          .eq('source', 'transcript')
          .eq('basis', 'stated')
          .order('last_observed_at', { ascending: false, nullsFirst: false })
          .limit(200)
        return (legacy ?? []) as StoredKnowledgeItem[]
      }
      console.warn('extracted knowledge not read', error.message)
      return null
    }
    // ⚠️ SCOPED TO THE VOICE IN MEMORY, NOT IN THE QUERY, AND ONLY WHEN IT IS
    // SAFE TO. `owner_id` alone reads one owner's TEN voices as one creator —
    // the defect 0220 fixed for transcripts and §Q found in this very table.
    // Filtering server-side would drop rows whose `voice_id` is NULL (written
    // before the column existed), so the rule mirrors 0220's: a row belonging to
    // ANOTHER voice is excluded; an UNATTRIBUTED row is kept, because
    // unattributed is not the same as foreign.
    const rows = (data ?? []) as Array<StoredKnowledgeItem & { voice_id?: string | null }>
    const scoped = voiceId === null
      ? rows
      : rows.filter((r) => !r.voice_id || r.voice_id === voiceId)
    return scoped as StoredKnowledgeItem[]
  } catch (err) {
    console.warn('extracted knowledge not read', err)
    return null
  }
}

/**
 * The rows the PLAN SCREEN needs — THE SAME ROWS THE WRITER WILL SEE.
 *
 * ⚠️ `kind, text, source` — NOT `kind` ALONE. Counts can answer "no story" (no
 * `experience` row) and CANNOT answer "no numbers": `carriesFigure` tests the
 * TEXT. A plan built from counts would state the numbers gap as a guess.
 *
 * ⚠️⚠️ AND IT MIRRORS `generate-blueprint`'s TWO READS EXACTLY, BECAUSE A
 * PANEL THAT READS DIFFERENT ROWS IS PREDICTING RATHER THAN REPORTING. The
 * first draft of this function filtered by `voice_id`, took 500 rows and
 * imposed no ordering. The server does none of those things, so the two would
 * have answered from different data and the third line could have named a gap
 * the writer did not have — the same class as a refusal screen predicting a
 * refund instead of reading `credit_events`.
 *
 * The writer's input is a UNION of two queries (index.ts:4062 and :4079):
 *
 *   owner_id only, ORDER BY times_seen DESC, LIMIT 40
 *   owner_id + source='asked', ORDER BY created_at DESC, LIMIT 20
 *
 * ⚖️ THE SECOND EXISTS BECAUSE THE FIRST CANNOT SEE AN ANSWERED QUESTION.
 * `times_seen` counts how many videos carried a position, so a row the creator
 * STATED once is a 1, and on a caption-derived store forty rows of 2-and-3 sit
 * above it. Dropping that half here would re-open the bug it was added to
 * close, one surface over — and the plan would tell a creator their own answer
 * is not there.
 *
 * ⚠️ NO `voice_id` FILTER, DELIBERATELY, EVEN THOUGH IT LOOKS LIKE AN
 * IMPROVEMENT. The server reads across the owner; narrowing here would hide
 * rows the writer will still use.
 *
 * ⚠️ null IS NOT AN EMPTY STORE. A failed read must not render as "I have
 * nothing from you" — that is a claim about the creator made out of our own
 * outage. The caller shows no plan at all on null.
 */
export async function loadKnowledgeForPlan(): Promise<
  Array<{ id: string; kind: string; text: string; source: string | null; creator_excluded_at: string | null; serves: string[] | null }> | null
> {
  try {
    const { data: auth } = await supabase.auth.getUser()
    const ownerId = auth?.user?.id
    if (!ownerId) return null

    const [top, asked] = await Promise.all([
      supabase.from('creator_knowledge')
        .select('id, kind, text, source, creator_excluded_at, serves')
        .eq('owner_id', ownerId)
        .order('times_seen', { ascending: false })
        .limit(40),
      supabase.from('creator_knowledge')
        .select('id, kind, text, source, creator_excluded_at, serves')
        .eq('owner_id', ownerId)
        // Her confirmed comment questions ride the same second read as her answers,
        // exactly as the writer reads them (generate-blueprint `askedRead`).
        .in('source', ['asked', 'comment'])
        .order('created_at', { ascending: false })
        .limit(20),
    ])
    // ⚖️ EITHER FAILING MEANS WE DO NOT KNOW THE SET. Rendering the half that
    // arrived would show a gap that only exists because a query failed.
    if (top.error || asked.error) {
      console.warn('[plan] knowledge not read', top.error?.message ?? asked.error?.message)
      return null
    }
    const rows = [...(top.data ?? []), ...(asked.data ?? [])].map((r) => ({
      id: String((r as { id?: unknown }).id ?? ''),
      kind: String((r as { kind?: unknown }).kind ?? ''),
      text: String((r as { text?: unknown }).text ?? ''),
      source: ((r as { source?: unknown }).source ?? null) as string | null,
      // 0253: she left it out of an earlier video. Shown, switched off.
      creator_excluded_at: ((r as { creator_excluded_at?: unknown }).creator_excluded_at ?? null) as string | null,
      // 0268: what the fact is for; the screen holds back exactly what the writer does.
      serves: (Array.isArray((r as { serves?: unknown }).serves) ? (r as { serves: unknown[] }).serves.map(String) : null),
    }))
    // The two queries overlap; the writer sees each row once and so must this.
    const seen = new Set<string>()
    return rows.filter((r) => {
      const k = `${r.kind}\u0000${r.text}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  } catch (e) {
    console.warn('[plan] knowledge read threw', e)
    return null
  }
}

/**
 * Every objective-question answer this creator has given, for rotation.
 *
 * ⚖️ READS ROWS THAT ALREADY EXIST. `generate-blueprint` stores each answer
 * with `source_ref = asked:objective:<product>:<question id>`, so "which of the
 * pool has she answered for this product" needs no new table. A failed read
 * returns [] — the first question in the pool, which is what she saw before
 * rotation existed — never a blocked card.
 */
export async function loadObjectiveAnswers(): Promise<Array<{ source_ref: string; last_observed_at: string | null; created_at: string | null }>> {
  try {
    const { data: auth } = await supabase.auth.getUser()
    const ownerId = auth?.user?.id
    if (!ownerId) return []
    const { data, error } = await supabase
      .from('creator_knowledge')
      .select('source_ref, last_observed_at, created_at')
      .eq('owner_id', ownerId)
      .eq('source', 'asked')
      .like('source_ref', 'asked:objective:%')
      .limit(500)
    if (error || !Array.isArray(data)) return []
    return data as Array<{ source_ref: string; last_observed_at: string | null; created_at: string | null }>
  } catch {
    return []
  }
}

/**
 * ⚠️ AUDIT 2026-09-29 (THE BRAZIL CASE): a fact she tapped off on the plan card
 * reached the writer anyway — the tap lived only in page state and the request
 * that carried it did not arrive intact. The tap is now written to her row the
 * moment she makes it (0253), so the writer's view leaves it out whatever the
 * request says. Switching it back on clears it. Fire-and-forget: a failed
 * write costs the memory, never the screen.
 */
export async function rememberLeftOut(ids: readonly string[], leftOut: boolean): Promise<void> {
  if (!ids.length) return
  try {
    await supabase.from('creator_knowledge')
      .update({ creator_excluded_at: leftOut ? new Date().toISOString() : null })
      .in('id', [...ids])
  } catch (e) {
    console.warn('[plan] left-out not saved', e)
  }
}

/**
 * What the scan found, for `scanQuestionsFor` to build the after-scan questions.
 *
 * ⚠️ null MEANS "WE COULD NOT READ", NEVER "THE SCAN FOUND NOTHING". The caller
 * falls back to the niche bank on either, but only an empty result is a fact
 * about her account.
 *
 * ⚖️ SCOPED TO THIS VOICE IN MEMORY (another voice's rows are dropped, an
 * unattributed row is kept), the same rule as `loadExtractedKnowledge`. Columns
 * from later migrations (0216 evidence, 0252 sensitive, 0253 excluded, 0298
 * topic_key) fall back to the narrower select rather than to nothing.
 */
export async function loadScanMaterial(voiceId: string | null): Promise<{
  rows: ScanKnowledgeRow[]
  products: ScanProduct[]
  answeredTopics: string[]
} | null> {
  try {
    const { data: auth } = await supabase.auth.getUser()
    const ownerId = auth?.user?.id
    if (!ownerId) return null
    const read = (cols: string) => supabase
      .from('creator_knowledge')
      .select(cols)
      .eq('owner_id', ownerId)
      .in('source', ['transcript', 'caption'])
      .order('last_observed_at', { ascending: false, nullsFirst: false })
      .limit(200)
    let res = await read('id, kind, text, basis, source, evidence, topic_key, sensitive, creator_excluded_at, voice_id')
    if (res.error) res = await read('id, kind, text, basis, source, voice_id')
    if (res.error) {
      console.warn('scan material not read', res.error.message)
      return null
    }
    const all = (res.data ?? []) as unknown as Array<ScanKnowledgeRow & { voice_id?: string | null }>
    const rows = voiceId === null ? all : all.filter((r) => !r.voice_id || r.voice_id === voiceId)

    let products: ScanProduct[] = []
    try {
      let pq = supabase.from('product_entities').select('id, name')
        .eq('owner_id', ownerId).is('archived_at', null)
      if (voiceId) pq = pq.or(`voice_id.eq.${voiceId},voice_id.is.null`)
      const { data } = await pq.limit(40)
      products = ((data ?? []) as Array<{ id?: unknown; name?: unknown }>)
        .filter((p) => typeof p.id === 'string' && typeof p.name === 'string')
        .map((p) => ({ id: String(p.id), name: String(p.name) }))
    } catch { /* no products is a legal state; the topic and opinion questions remain */ }

    let answeredTopics: string[] = []
    try {
      const { data, error } = await supabase.from('creator_knowledge').select('topic_key')
        .eq('owner_id', ownerId).eq('source', 'asked').not('topic_key', 'is', null).limit(500)
      if (!error) answeredTopics = ((data ?? []) as Array<{ topic_key?: unknown }>).map((r) => String(r.topic_key ?? '')).filter(Boolean)
    } catch { /* 0298 unapplied: question ids still stop a re-ask */ }

    return { rows, products, answeredTopics }
  } catch (err) {
    console.warn('scan material not read', err)
    return null
  }
}
