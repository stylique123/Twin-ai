import { describe, it, expect } from 'vitest'
import { goalForIdea, ideaText } from './creatorIdeas'

describe('creator ideas', () => {
  it('the box gets the title then the premise', () => {
    expect(ideaText({ title: 'A quiet morning at the loom.', premise: 'Throwing the shuttle on a cold day.' })).toBe('A quiet morning at the loom. Throwing the shuttle on a cold day.')
    expect(ideaText({ title: 'Just a title', premise: '' })).toBe('Just a title')
  })
  it('Sell or Get leads only when the idea names a product', () => {
    expect(goalForIdea({ goal: 'sales', mode: 'sell', product_id: 'p' })).toBe('sell')
    expect(goalForIdea({ goal: 'sales', mode: 'sell', product_id: null })).toBeNull()
    expect(goalForIdea({ goal: 'leads', mode: 'teach', product_id: null })).toBeNull()
    expect(goalForIdea({ goal: 'leads', mode: 'teach', product_id: 'p' })).toBe('leads')
  })
  it('community → conversation, teaching → teach, otherwise she picks', () => {
    expect(goalForIdea({ goal: 'community', mode: 'entertain', product_id: null })).toBe('conversation')
    expect(goalForIdea({ goal: 'authority', mode: 'teach', product_id: null })).toBe('teach')
    expect(goalForIdea({ goal: 'views', mode: 'educate', product_id: null })).toBe('teach')
    expect(goalForIdea({ goal: 'views', mode: 'inspire', product_id: null })).toBeNull()
  })
})
