import { describe, expect, it } from 'vitest'
import { planRenewNote } from './Settings'

const base = { plan: 'professional', current_period_end: '2027-01-15T00:00:00Z', cancel_at_period_end: false }

describe('planRenewNote', () => {
  it('is empty for a free account', () => expect(planRenewNote(null)).toBeNull())
  it('says renews for an active plan', () => expect(planRenewNote({ ...base, status: 'active' })).toMatch(/^Renews /))
  it('says ends when set to cancel at period end', () => expect(planRenewNote({ ...base, status: 'active', cancel_at_period_end: true })).toMatch(/^Ends /))
  it('flags a failed payment and a cancel', () => {
    expect(planRenewNote({ ...base, status: 'past_due' })).toMatch(/Payment failed/)
    expect(planRenewNote({ ...base, status: 'canceled' })).toBe('Canceled')
  })
})
