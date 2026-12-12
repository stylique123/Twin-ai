// Security audit #12: the admin `users` search is a partial match, so activating
// a plan on its first row could upgrade the wrong account.
import { it, expect } from 'vitest'
import { exactEmailMatch } from '../api'

const users = [
  { id: '1', email: 'ba@gmail.com' },
  { id: '2', email: 'A@Gmail.com' },
  { id: '3', email: 'a@gmail.co' },
]

it('picks only the exact, case-insensitive email', () => {
  expect(exactEmailMatch(users, ' a@gmail.com ')?.id).toBe('2')
})

it('refuses a partial match, an empty email, and a duplicate', () => {
  expect(exactEmailMatch(users, 'gmail.com')).toBeNull()
  expect(exactEmailMatch(users, '')).toBeNull()
  expect(exactEmailMatch([...users, { id: '4', email: 'a@gmail.com' }], 'a@gmail.com')).toBeNull()
})
