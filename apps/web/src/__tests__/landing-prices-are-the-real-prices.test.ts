// THE LANDING PAGE MAY ONLY SHOW PRICES THE APP REALLY CHARGES.
//
// The landing pricing cards are generated from the Landing/MLanding boards, so
// their numbers are literal text. PLANS in @twinai/shared is what billing uses.
// If either moves without the other, a visitor is quoted a price that is not
// the one they pay. This pins every card to its plan: price, videos a month,
// the sign-up link's plan id, and the "3 free videos" promise.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PLANS } from '@twinai/shared'

const dir = resolve(__dirname, '../pages/landing')
const flat = (s: string) => s.replace(/\s+/g, ' ')
const desk = flat(readFileSync(resolve(dir, 'LandingDesktop.tsx'), 'utf8'))
const phone = flat(readFileSync(resolve(dir, 'LandingPhone.tsx'), 'utf8'))
const state = readFileSync(resolve(dir, 'useLandingState.ts'), 'utf8')
const shown = PLANS.filter((p) => !p.hidden)
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b)

describe('landing pricing matches PLANS', () => {
  it('shows exactly the paid plans, each at its real monthly price', () => {
    for (const src of [desk, phone]) {
      const prices = [...src.matchAll(/\$(\d+) <span[^>]*> \/mo/g)].map((m) => Number(m[1]))
      expect(sorted(prices)).toEqual(sorted(shown.map((p) => p.price)))
    }
  })

  it('names each plan with its price, its advertised videos a month and its sign-up plan id', () => {
    for (const p of shown) {
      const i = desk.indexOf(`> ${p.name} <`)
      expect(i, p.name).toBeGreaterThan(-1)
      const card = desk.slice(i, i + 3000)
      expect(card).toContain(`$${p.price} <span`)
      expect(card).toContain(`${p.videos} videos a month`)
      expect(card).toContain(`/auth?plan=${p.id}&mode=signup`)
      const j = phone.indexOf(`$${p.price} <span`)
      expect(j, `phone ${p.name}`).toBeGreaterThan(-1)
      expect(phone.slice(j, j + 400)).toContain(`> ${p.videos} videos`)
    }
  })

  it('the free promise is the free plan, and the FAQ quotes the cheapest paid plan', () => {
    const free = PLANS.find((p) => p.id === 'free')!
    expect(desk).toContain(`${free.videos} free videos, no card`)
    expect(state).toContain(`plans start at $${Math.min(...shown.map((p) => p.price))} a month`)
  })
})
