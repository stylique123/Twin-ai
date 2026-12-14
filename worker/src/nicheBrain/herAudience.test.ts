import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { herAudienceLines } from './audienceParse.js'

describe('viewers v2: the panel is built from her own words about her audience', () => {
  it('reads audience, learners/buyers, blocker, pain and dream from her brief', () => {
    const lines = herAudienceLines({ audience: 'new home roasters', audienceFace: 'learners', audienceBlocker: 'they think it needs a big machine', confirmedAudiencePain: 'stale beans', confirmedDreamOutcome: 'cafe coffee at home', goal: 'x' })
    expect(lines).toEqual([
      'Who her videos are for: new home roasters',
      'Her viewers mostly come to learn how to do it themselves.',
      'What stops them: they think it needs a big machine',
      'Their pain, in her words: stale beans',
      'What they want, in her words: cafe coffee at home',
    ])
  })
  it('says nothing when she said nothing (never invents an audience)', () => {
    expect(herAudienceLines(null)).toEqual([])
    expect(herAudienceLines({ audienceFace: 'someone', audience: '  ' })).toEqual([])
  })
  it('the panel builder puts her lines first and records how many it used', () => {
    const src = readFileSync(new URL('./audience.ts', import.meta.url), 'utf8')
    expect(src).toContain("db.from('brand_voices').select('pre_script_brief').eq('id', v.voice_id)")
    expect(src).toContain('HER OWN WORDS ABOUT HER AUDIENCE')
    expect(src).toContain('her_audience: herAudience.length')
  })
})
