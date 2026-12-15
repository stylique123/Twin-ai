import { describe, it, expect } from 'vitest'
import { joinRoleModels, roleModelLabel, roleModelLine } from '../roleModels'

describe('role model card words', () => {
  it('labels handles and profile links without inventing', () => {
    expect(roleModelLabel('@samroasts')).toBe('@samroasts')
    expect(roleModelLabel('samroasts')).toBe('@samroasts')
    expect(roleModelLabel('https://www.tiktok.com/@sam.roasts?lang=en')).toBe('@sam.roasts')
    expect(roleModelLabel('https://instagram.com/samroasts/')).toBe('@samroasts')
    expect(roleModelLabel('whatever', 'realhandle')).toBe('@realhandle')
  })
  it('a saved name with no worker row yet reads as queued (fail-open)', () => {
    const [r] = joinRoleModels(['@Sam'], [])
    expect(r.status).toBe('queued')
    expect(roleModelLine(r)).toBe("Reading @Sam's best videos… (a few minutes)")
  })
  it('matches rows case-insensitively and shows each status line', () => {
    const rows = joinRoleModels(['@sam', '@lee'], [
      { raw: '@SAM', handle: 'sam', status: 'ready', match: 'far', summary: 'fast hooks, story first' },
      { raw: '@lee', handle: null, status: 'not_found', match: null, summary: null },
    ])
    expect(roleModelLine(rows[0])).toBe('fast hooks, story first')
    expect(roleModelLine(rows[1])).toBe("Couldn't find @lee. Check the handle or paste their profile link.")
    expect(roleModelLine({ raw: '@x', handle: null, status: 'not_enough', summary: null })).toBe('@x has too few talking-head videos to learn from.')
    expect(roleModelLine({ raw: '@x', handle: null, status: 'failed', summary: null })).toBe("Couldn't read @x yet. Twin will try again.")
  })
})
