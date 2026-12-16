// The invite link is built in ONE place. Home and Settings used to each build
// their own copy; this pins the format the Auth page reads (?mode=signup&ref=).
import { describe, expect, it } from 'vitest'
import { inviteLink } from '../api'

describe('inviteLink', () => {
  it('opens sign-up with the code', () => {
    expect(inviteLink('https://twin.example', 'AB12CD34')).toBe('https://twin.example/auth?mode=signup&ref=AB12CD34')
  })
  it('keeps an odd code from breaking the link', () => {
    expect(inviteLink('https://twin.example', 'a b&c')).toBe('https://twin.example/auth?mode=signup&ref=a%20b%26c')
  })
})
