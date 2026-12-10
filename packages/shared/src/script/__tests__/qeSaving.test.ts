// QE v2 backend B1: saving and linking (design sections 8 and 9), fix O1, and the old path unchanged.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { closedKeysFrom } from '../factsOnly'
import { askOutcomeAfterSave, withoutLinkColumns, missingColumn, QE_LINK_COLUMNS, qeQuestionLink, qeRequestKey, emptyQuestionStep, type QeRequestCtx } from '../finalWriter'

const read = (p: string) => readFileSync(new URL(`../../../../../${p}`, import.meta.url), 'utf8')
const EDGE = read('supabase/functions/generate-blueprint/index.ts')
const MIGRATION = read('supabase/migrations/0299_question_asks_qe_v2.sql')
const ROLLBACK = read('supabase/rollbacks/0299_question_asks_qe_v2.down.sql')
const store = (() => { const i = EDGE.indexOf('async function storeAngleAnswer('); return EDGE.slice(i, EDGE.indexOf('\nasync function knownForGate(', i)) })()

describe('fix O1 (storeAngleAnswer, both paths): a question is answered only when her answer was saved', () => {
  it('the outcome rule', () => {
    expect(askOutcomeAfterSave({ answer: 'I tested it for a week.', gated: true, row: true, saved: true })).toBe('answered')
    // Insert rejected: the key stays open (not answered), so it is not in the old closedKeys.
    expect(askOutcomeAfterSave({ answer: 'I tested it for a week.', gated: true, row: true, saved: false })).toBe('shown')
    expect(askOutcomeAfterSave({ answer: 'ok', gated: true, row: false, saved: false })).toBe('filler')
    expect(askOutcomeAfterSave({ answer: '', gated: false, row: false, saved: false })).toBe('skipped')
    expect(closedKeysFrom([{ slot_id: 'mn:x', outcome: 'shown' }], [])).toEqual([])
  })
  it('the edge writes her answer first and decides the outcome from that write', () => {
    const write = store.indexOf("await sb.from('creator_knowledge').insert({ ...row")
    const decide = store.indexOf('const outcome = askOutcomeAfterSave({ answer: herAnswer, gated: !!gate, row: !!row, saved })')
    const close = store.indexOf("await sb.from('question_asks')")
    expect(write).toBeGreaterThan(0)
    expect(decide).toBeGreaterThan(write)
    expect(close).toBeGreaterThan(decide)
    // Old path: insert accepted is unchanged from today (same row, same 'mn' question row).
    expect(store).toContain("await sb.from('question_asks').insert({ owner_id: user.id, entity_key: pid ? `product:${pid}` : 'none', option_id: 'mn', slot_id: key, angle: 'first', wording: '-', outcome })")
    // angle_answer door retired (owner, 9 Dec): only the QC and final paths call storeAngleAnswer now.
    expect(EDGE).not.toContain('const { outcome, saved } = await storeAngleAnswer(sb, user, b, pid)')
  })
})

describe('closedKeysFrom: the old path is byte-identical; the final path closes only what design 8.1 says', () => {
  const now = Date.parse('2026-12-05T12:00:00Z')
  const day = 86_400_000
  const hist = [
    { slot_id: 'mn:fo:a', outcome: 'answered', created_at: new Date(now - 90 * day).toISOString() },
    { slot_id: 'mn:fo:b', outcome: 'skipped', created_at: new Date(now - 5 * day).toISOString() },
    { slot_id: 'mn:fo:c', outcome: 'skipped', created_at: new Date(now - 45 * day).toISOString() },
    { slot_id: 'mn:fo:d', outcome: 'filler', created_at: new Date(now - 1 * day).toISOString() },
    { slot_id: 'mn:fo:e', outcome: 'skipped', created_at: new Date(now - 60 * day).toISOString() },
    { slot_id: 'mn:fo:e', outcome: 'skipped', created_at: new Date(now - 40 * day).toISOString() },
    { slot_id: 'mn:fo:f', outcome: 'shown', created_at: new Date(now - 1 * day).toISOString() },
  ]
  const saved = [{ source_ref: 'asked:mn:fo:g' }, { source_ref: 'transcript:x' }]
  it('without the option: exactly today (answered, skipped and filler close; saved keys close)', () => {
    expect(closedKeysFrom(hist, saved)).toEqual(['mn:fo:a', 'mn:fo:b', 'mn:fo:c', 'mn:fo:d', 'mn:fo:e', 'mn:fo:g'])
    expect(JSON.stringify(closedKeysFrom(hist, saved))).toBe(JSON.stringify(closedKeysFrom(hist, saved, undefined)))
  })
  it('final path: answered for good, a skip for 30 days, a second skip for good, filler never', () => {
    expect(closedKeysFrom(hist, saved, { now })).toEqual(['mn:fo:a', 'mn:fo:b', 'mn:fo:e', 'mn:fo:g'])
  })
  it('only the final path passes the option', () => {
    expect(EDGE).toContain('savedRows, { now: Date.now() })')
    expect(EDGE.match(/closedKeysFrom\(/g)).toHaveLength(1)
  })
})

describe('final-path saving (design 8.1)', () => {
  it('the final path saves through the repaired store, with a voice always attached, and updates the shown row', () => {
    expect(EDGE).toContain("{ topicKey: key }, { voiceId: (voice as { id?: string } | null)?.id ?? null })")
    expect(store).toContain('const voiceId = gate ? ((await readyVoiceId(sb, user.id)) ?? final?.voiceId ?? null) : null')
    expect(store).toContain(".eq('slot_id', key).eq('outcome', 'shown').order('created_at', { ascending: false }).limit(1).maybeSingle()")
    expect(store).toContain("const upd = { outcome, answered_at: outcome === 'shown' ? null : nowIso, knowledge_id: knowledgeId }")
    expect(store).toContain("if (failed) console.log(JSON.stringify({ event: 'answer_save_failed', piece }))")
  })
  it('QC answers are saved at the start of a final-path request, and not again after the build', () => {
    const start = EDGE.indexOf('{\n        for (const qa of qcAnswersToStore(')
    const gap = EDGE.indexOf('const closedKeys = closedKeysFrom(')
    expect(start).toBeGreaterThan(0)
    expect(start).toBeLessThan(gap)
    // The old after-build save (old path only) is gone: one save path.
    expect(EDGE.match(/for \(const qa of qcAnswersToStore\(/g)).toHaveLength(1)
  })
  it('every final-path generation records the question step, and the 200 says final_writer', () => {
    expect(EDGE.match(/bpo\.question_step = \{ \.\.\.fwQStep, asked: fwAskedHere \}/g)).toHaveLength(2)
    expect(Object.keys(emptyQuestionStep()).sort()).toEqual(['answered', 'asked', 'failed', 'nag_guard', 'objective_asked_here', 'saved', 'skipped', 'tier'])
    expect(EDGE).toContain("return json({ ...(gen as Record<string, unknown>), final_writer: true, flow_step: 'write' })")
  })
  it("saveAnswer disconnect: the only other source 'asked' writes are the allowed exceptions (design 8.3)", () => {
    // Spec answers (asked:spec), the objective answer and its hold row. The angle panel and the final path go through storeAngleAnswer.
    expect(EDGE.match(/source: 'asked'/g)).toHaveLength(3)
    expect(EDGE).toContain("owner_id: user.id, kind: slot.type === 'moment' ? 'experience' : 'claim', source: 'asked',")
    expect(EDGE).toContain("basis: 'inferred', source: 'asked', confidence: 0.9, times_seen: 1, source_ref: `asked:hold:${objectiveAnswer.sourceRef}`")
    // 10 Dec: the old after-build QC save (never ran on the final path) is gone, so two.
    expect(EDGE.match(/await storeAngleAnswer\(/g)).toHaveLength(2)
  })
})

describe('linking (design 9): works with and without the migration', () => {
  const ctx: QeRequestCtx = { ownerId: 'u1', mode: 'product', note: 'Harbor Fog Scarf drop', productId: 'p1', referenceUrl: null, angle: 'Your story' }
  it('the link columns for a question; source_item is an id or slug, never her text', () => {
    const l = qeQuestionLink({ key: 'mn:fo:piece:s1:when', kind: 'story' }, ctx, 'deepen')
    expect(l).toMatchObject({ source_kind: 'gap', source_item: 's1', mode: 'product', tier: 'deepen', question_kind: 'story', topic_key: 'product:story:s1' })
    expect(l.request_key).toBe(qeRequestKey(ctx))
    expect(qeRequestKey({ ...ctx, angle: 'your story ' })).toBe(qeRequestKey(ctx))
    expect(qeRequestKey({ ...ctx, mode: 'idea' })).not.toBe(qeRequestKey(ctx))
    expect(qeQuestionLink({ key: 'mn:fo:product:p1:moment', kind: 'story' }, ctx, 'gaps')).toMatchObject({ source_kind: 'product', source_item: 'p1' })
  })
  it('columns rejected: the write is retried once without the six new columns; accepted: written as is', () => {
    const row = { owner_id: 'u1', slot_id: 'k', outcome: 'shown', request_key: 'rq', topic_key: 't', source_kind: 'gap', source_item: 's1', mode: 'idea', tier: 'gaps', question_kind: 'story', knowledge_id: null }
    expect(Object.keys(withoutLinkColumns(row)).sort()).toEqual(['outcome', 'owner_id', 'request_key', 'slot_id', 'topic_key'])
    expect(missingColumn({ code: '42703' })).toBe(true)
    expect(missingColumn({ code: 'PGRST204' })).toBe(true)
    expect(missingColumn({ code: '23505' })).toBe(false)
    expect(missingColumn(null)).toBe(false)
    expect(EDGE).toContain('if (missingColumn(error)) ({ error } = await sb.from(\'question_asks\').insert(rows.map((r) => withoutLinkColumns(r))))')
  })
  it('the migration adds exactly the six columns and the index, and the rollback drops exactly them', () => {
    for (const c of QE_LINK_COLUMNS) {
      expect(MIGRATION).toMatch(new RegExp(`add column if not exists ${c} `))
      expect(ROLLBACK).toContain(`drop column if exists ${c};`)
    }
    expect(MIGRATION).toContain('on public.question_asks (owner_id, request_key)')
    expect(ROLLBACK).toContain('drop index if exists public.question_asks_owner_request_key_idx;')
    // Additive only: no not-null column, no drop, no data change (the foreign key's "on delete set null" is not a data change).
    const code = MIGRATION.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n').replace(/on delete set null/gi, '')
    expect(code).not.toMatch(/not null|drop |delete |update /i)
  })
  it('a stop records one shown row with tier stop (angle facts_only:stop before the migration)', () => {
    expect(EDGE).toContain("slot_id: `mn:fo:stop:${qeQuestionLink({ key: 'mn:fo:stop', kind: 'stop' }, qc, 'stop').request_key}`, angle: 'facts_only:stop'")
  })
})
