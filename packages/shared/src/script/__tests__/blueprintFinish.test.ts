import { describe, expect, it } from 'vitest'
import {
  hookPromise, hookPayoff, newNumbers, payoffRepairPrompt,
  closeGoalOf, closeFits, goalCloseSentence, ensureGoalClose,
} from '../blueprintFinish'
import { shouldExtendScript } from '../scriptIntegrity'

const words = ['Signature', 'Blend']

describe('the body pays off the hook (part-3-product: 46%)', () => {
  it('reads the promise: a count, a question, a claim', () => {
    expect(hookPromise('3 mistakes killing your cold brew').count).toBe(3)
    expect(hookPromise('Why does my espresso taste sour?').kind).toBe('question')
    expect(hookPromise("Here's why the beans matter more than the machine").kind).toBe('claim')
    expect(hookPromise('Good morning from the cart.').kind).toBe('none')
  })
  it('an answered question is paid; an unanswered one names the beat to rewrite', () => {
    const paid = [
      { section: 'Hook', line: 'Why does espresso taste sour?' },
      { section: 'Answer', line: 'Sour espresso means the shot ran too fast.' },
      { section: 'CTA', line: 'Try it tomorrow.' },
    ]
    expect(hookPayoff(paid).paid).toBe(true)
    const unpaid = [paid[0], { section: 'Story', line: 'I opened my cart in March.' }, { section: 'Detail', line: 'Mornings are busy.' }, paid[2]]
    const c = hookPayoff(unpaid)
    expect(c.paid).toBe(false)
    expect(c.payoffIndex).toBe(1)
    expect(payoffRepairPrompt(unpaid, c, 'FACTS')).toContain('REWRITE ONLY: 1')
  })
  it('a count is paid by enough body beats or enumerated items', () => {
    const s = [{ line: '3 mistakes with cold brew.' }, { line: 'First, the grind. Second, the water. Third, the time.' }, { section: 'CTA', line: 'Save this.' }]
    expect(hookPayoff(s).paid).toBe(true)
    expect(hookPayoff([s[0], { line: 'The grind matters.' }, s[2]]).paid).toBe(false)
  })
  it('a repair that brings a number nothing supplied is rejected', () => {
    expect(newNumbers('It ran in 12 seconds.', 'It ran fast.', 'shots run 25 seconds')).toEqual(['12'])
    expect(newNumbers('It ran in 25 seconds.', 'It ran fast.', 'shots run 25 seconds')).toEqual([])
  })
})

describe('full length after the late guards (part-3-product: 44%)', () => {
  it('a script the guards shortened below 80% of its budget asks for the extension again', () => {
    const full = [
      { section: 'Hook', line: 'One two three four five six seven eight nine ten eleven twelve.' },
      { section: 'Body', line: Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ') + '.' },
      { section: 'Proof', line: Array.from({ length: 20 }, (_, i) => `w${i}`).join(' ') + '.' },
      { section: 'CTA', line: 'Come say hi at the cart.' },
    ]
    expect(shouldExtendScript(full, 30).extend).toBe(false)
    const guarded = full.filter((b) => b.section !== 'Body')
    expect(shouldExtendScript(guarded, 30).extend).toBe(true)
  })
})

describe('the close fits the goal (part-3-product: 56%)', () => {
  it('maps goals to closes; selling goals keep their own rule', () => {
    expect(closeGoalOf('conversations')).toBe('question')
    expect(closeGoalOf('followers')).toBe('follow_save')
    expect(closeGoalOf('entertain')).toBe('follow_save')
    expect(closeGoalOf('educate')).toBe('takeaway')
    expect(closeGoalOf('sell')).toBe(null)
  })
  it('her own CTA is used when it fits; a follow ask is never written unless allowed', () => {
    expect(goalCloseSentence('question', { herCta: 'Which roast are you drinking today?' })).toBe('Which roast are you drinking today?')
    expect(goalCloseSentence('follow_save', { herCta: 'Follow me for part two' })).toBeNull()
    expect(goalCloseSentence('follow_save', { herCta: 'Follow me for part two', followAllowed: true })).toBe('Follow me for part two.')
    expect(goalCloseSentence('takeaway', { payoffLine: 'Grind finer when the shot runs fast. It changes everything.' }))
      .toBe('So remember: grind finer when the shot runs fast.')
  })
  it('a conversations script that ends on a statement gets a question; one that ends on a question is left', () => {
    const s = [{ section: 'Hook', line: 'Cold brew is overrated.' }, { section: 'Body', line: 'It hides the bean.' }]
    const r = ensureGoalClose(s, 'conversations', {})
    expect(r.changed).toBe('added')
    expect(closeFits(String(r.script[r.script.length - 1].line), 'question')).toBe(true)
    const asked = [...s, { section: 'CTA', line: 'Which side are you on?' }]
    expect(ensureGoalClose(asked, 'conversations', {}).changed).toBe('none')
    const closeNoFit = [...s, { section: 'CTA', line: 'Link in bio' }]
    const a = ensureGoalClose(closeNoFit, 'educate', { payoffLine: 'Grind finer when the shot runs fast.' })
    expect(a.changed).toBe('appended')
    expect(a.script[2].line).toBe('Link in bio. So remember: grind finer when the shot runs fast.')
    expect(ensureGoalClose(s, 'sell', {}).changed).toBe('none')
  })
})

describe('batch part-13: a question close fits a reach video', () => {
  it('does not glue a save line after a real question', () => {
    expect(closeFits('What was the first coffee that made you taste the difference?', 'follow_save')).toBe(true)
    expect(closeFits('That is the whole story.', 'follow_save')).toBe(false)
    expect(closeFits('What was your hardest hurdle? Tell me below.', 'follow_save')).toBe(true)
  })
})

describe('batch part-14: a takeaway is never a bridge line', () => {
  it('skips "And this is the part people miss."', () => {
    const s = goalCloseSentence('takeaway', { payoffLine: 'And this is the part people miss. Permits come before the machine.' })
    expect(s).toBe('So remember: permits come before the machine.')
  })
})
