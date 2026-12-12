// HER STRONGEST STORY FIRST (owner, 11 Dec). Built on the fictional panel's own stories.
import { describe, it, expect } from 'vitest'
import { storyStrength, strongerStory, competesOnFit, namesInRequest, namesWhatRequestNames } from '../finalWriter'
import { chooseStrongStory as chooseStory } from '../finalWriter'

const CLEAN = 'Our first paying customer found a bug in the first hour, and I fixed it on a call with her while she watched.'
const RAMBLE = 'Our first paying customer, um, she found a bug in like the first hour, no wait, first forty minutes, and I fixed it on a call with her just, like, watching.'
const PILLED = 'I wove my first scarf in bright dyed yarn. It pilled within a month. Now I only use undyed wool.'
const SETUP = 'Before Calm Cream, I patch-tested each new version on my inner arm for three days and kept a simple chart of any redness.'
const THOUGHT = 'I thought weaving would be the calm part. It was the warping. Hours of threading before a single row.'

describe('storyStrength', () => {
  it('a moment with a feeling, a turn and a result beats a setup line', () => {
    expect(storyStrength(PILLED).score).toBeGreaterThan(storyStrength(SETUP).score)
    expect(storyStrength(PILLED).turn).toBeGreaterThan(0)
    expect(storyStrength(PILLED).result).toBeGreaterThan(0)
  })
  it('the clean telling of an event beats the rambling one', () => {
    expect(strongerStory(RAMBLE, CLEAN)).toBeGreaterThan(0)
    expect(storyStrength(RAMBLE).ramble).toBeGreaterThan(0)
  })
  it('"I thought X. It was Y." is a turn', () => {
    expect(storyStrength(THOUGHT).turn).toBeGreaterThan(0)
  })
  it('a clipped telling counts against the story', () => {
    expect(storyStrength('Look. Week one, a bug. Fixed it live. She signed up for a year that afternoon.').ramble).toBeGreaterThan(0)
  })
})

describe('competesOnFit', () => {
  it('within one point, and three quarters of a strong best fit', () => {
    expect(competesOnFit(5, 6)).toBe(true)
    expect(competesOnFit(2, 3)).toBe(false)
    expect(competesOnFit(1, 2)).toBe(true)
    expect(competesOnFit(0, 1)).toBe(false)
  })
})

describe('names in the request', () => {
  it('"Calm Cream launch" names Calm Cream; a story that names it competes first', () => {
    expect(namesInRequest('Calm Cream launch')).toEqual(['calm', 'cream'])
    expect(namesWhatRequestNames(SETUP, ['calm', 'cream'])).toBe(true)
    expect(namesWhatRequestNames(PILLED, ['calm', 'cream'])).toBe(false)
    expect(namesInRequest('how I started weaving')).toEqual([])
  })
})

describe('chooseStory leads with the strongest story that fits', () => {
  it('two equally fitting tellings: the clean one leads', () => {
    expect(chooseStory([{ id: 'ramble', text: RAMBLE }, { id: 'clean', text: CLEAN }], 'our first paying customer found a bug')?.id).toBe('clean')
  })
  it('a story that says exactly the request keeps the lead over a stronger, looser one', () => {
    expect(chooseStory([{ id: 'thought', text: THOUGHT }, { id: 'pilled', text: PILLED }], 'what I thought weaving would be like')?.id).toBe('thought')
  })
  it('a request naming her product is led by a story that names it', () => {
    const friend = 'A friend with eczema tried a rose-scented cream someone had given me, and her eyelids swelled within the hour. That was the day I stopped putting fragrance in anything.'
    expect(chooseStory([{ id: 'friend', text: friend }, { id: 'setup', text: SETUP }], 'Calm Cream launch')?.id).toBe('setup')
  })
  it('a story she used recently still gives way first', () => {
    expect(chooseStory([{ id: 'ramble', text: RAMBLE }, { id: 'clean', text: CLEAN }], 'our first paying customer found a bug', new Map([['clean', 1]]))?.id).toBe('ramble')
  })
})
