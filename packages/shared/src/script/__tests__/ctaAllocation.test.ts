import { describe, it, expect } from 'vitest'
import { ctaJob, looksLikeCta, pickHerCta, ctaFitsTopic, isHedgedCta, closeDescribesOffer, offerClose, offerIsSpeakable, isHerAsk } from '../ctaAllocation.js'

const HERS = [
  "If you're just here for the beans, you'll find a link to my website in my bio.",
  'I would absolutely love if you checked out my beans with free shipping on my site.',
  'If starting a coffee cart is your dream, stick around.',
]

describe('her CTAs, each in its place', () => {
  it('names the job of each of her CTAs', () => {
    expect(HERS.map(ctaJob)).toEqual(['shop', 'shop', 'follow'])
    expect(ctaJob('Book a call through the link')).toBe('lead')
    expect(ctaJob('What would you pick? Tell me below')).toBe('comment')
  })
  it('a price list is not a CTA (test account defaultCta)', () => {
    expect(looksLikeCta('12oz bag — $18\n5lb bulk bag — $65\nIncludes: one 12oz bag')).toBe(false)
    expect(looksLikeCta('Try Twin free')).toBe(true)
    expect(looksLikeCta('Order from the link in my bio')).toBe(true)
  })
  it('a sell video gets her shop CTA, a follow video her stick-around line', () => {
    expect(pickHerCta('sell', { recurring: HERS })?.text).toBe(HERS[1]) // HERS[0] is hedged (owner 2026-10-05)
    expect(pickHerCta('followers', { recurring: HERS })?.text).toBe(HERS[2])
    expect(pickHerCta('entertain', { recurring: HERS })?.job).toBe('follow')
  })
  it('her pick in Create ends the video, whatever the goal; "No ask" ends it on none (owner, 13 Dec)', () => {
    expect(pickHerCta('sell', { chosen: 'Try Twin free', recurring: HERS })?.text).toBe('Try Twin free')
    expect(pickHerCta('teach', { chosen: 'Book a planning call from my bio', recurring: HERS })?.text).toBe('Book a planning call from my bio')
    expect(pickHerCta('sell', { chosen: null, recurring: HERS })).toBeNull()
  })
  it('nothing invented when none of hers fits', () => {
    expect(pickHerCta('sell', { recurring: [] })).toBeNull()
    expect(pickHerCta('conversations', { recurring: HERS })).toBeNull()
  })
})

describe('batch part-14: a CTA about one subject never closes a video about another', () => {
  it('the coffee-cart stick-around line does not close a roasting video', () => {
    expect(ctaFitsTopic(HERS[2]!, 'why I roast in small batches instead of buying pre-roasted beans')).toBe(false)
    expect(ctaFitsTopic(HERS[2]!, 'what nobody tells you about starting a coffee cart')).toBe(true)
    expect(ctaFitsTopic(HERS[0]!, 'anything at all')).toBe(true)
    expect(pickHerCta('followers', { recurring: HERS, topic: 'my morning routine at the roastery' })).toBeNull()
  })
  it('a sign-off with no ask in it closes only a video about what it names (test account, 6 Dec)', () => {
    const signOff = 'Go clean your machine, okay?'
    const craftFair = 'I bring these 5 craft fair essentials to every single market. A prepared booth gives you an easy, profitable day.'
    // Its "?" reads as a comment ask, so a comment-goal video took it as the close.
    expect(pickHerCta('conversations', { recurring: [signOff], topic: craftFair })).toBeNull()
    expect(pickHerCta('conversations', { recurring: [signOff], topic: 'descaling my espresso machine every Sunday' })?.text).toBe(signOff)
  })
})

describe('closing-ask fixes (owner 2026-10-05, blind set 2)', () => {
  const name = 'Brew Bar Setup Call'
  const offer = 'A 60-minute 1:1 video call for $75 to plan your equipment, menu, and first market.'
  it('does not reuse a hedged recurring CTA', () => {
    expect(isHedgedCta(HERS[0])).toBe(true)
    expect(pickHerCta('sell', { recurring: [HERS[0]!] })).toBeNull()
  })
  it('a selling close must describe the offer', () => {
    expect(closeDescribesOffer('Book my Brew Bar Setup Call through the link in my bio and let us build your setup.', name, offer)).toBe(false)
    expect(closeDescribesOffer("DM me and I'll help you pick the right brew bar setup call.", name, offer)).toBe(false)
    expect(closeDescribesOffer('I offer a Brew Bar Setup Call: a 60-minute one-on-one video call for $75 to plan your equipment, menu, and first market.', name, offer)).toBe(true)
  })
  it('rewrites the close from her offer', () => {
    expect(offerClose(name, offer, 'DM me to book it.')).toBe('Brew Bar Setup Call: a 60-minute 1:1 video call for $75 to plan your equipment, menu, and first market. DM me to book it.')
  })
})

describe('a price list is never spoken as the close (blind set 3 #1, #3)', () => {
  it('only a one-sentence offer is speakable', () => {
    expect(offerIsSpeakable('12oz bag — $18\n5lb bulk bag — $65\nIncludes: 12oz bag: one 12oz bag, whole bean or ground.')).toBe(false)
    expect(offerIsSpeakable('A 60-minute 1:1 video call for $75 to plan your coffee cart: equipment, menu, and first market.')).toBe(true)
  })
})

describe('real creators (Apify, 13 Dec): only real asks are her CTAs', () => {
  it('keeps pointers to her link, app, channel or text line; drops advice, jokes and template blanks', () => {
    for (const c of ['Find my Best of series down below.', 'Text join Hyram to HH79.', 'Comment below with what you think.', 'Check out the kit at compassrosetools.com', 'If you want more personalized help, check out my app at builtwithscience.com.']) expect(isHerAsk(c)).toBe(true)
    for (const c of ['Comment [KEYWORD] and I\'ll send it to you.', 'Get in a bigger room.', 'If you can\'t get it working in a day, buy it.', 'Make sure you check your pump before you drive off', 'You can stop watching the short, I already got credit for the view.']) expect(isHerAsk(c)).toBe(false)
  })
})
