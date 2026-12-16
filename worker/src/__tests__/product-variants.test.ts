import { describe, it, expect } from 'vitest'
import { rowsFromShopProduct, rowsFromPriceLines, syncProductVariants } from '../productVariants.js'

describe('options and prices from the shop', () => {
  it('one row per variant, each with its own price, nothing invented', () => {
    const rows = rowsFromShopProduct({
      url: 'u', title: 't', description: null, options: ['Size'],
      variants: [{ title: '8 oz', price: '12.50' }, { title: '16 oz', price: '20.00' }],
    })
    expect(rows.map((r) => [r.label, r.price_amount, r.kind])).toEqual([['8 oz', 12.5, 'size'], ['16 oz', 20, 'size']])
  })
  it('a product with only the default option has no rows', () => {
    expect(rowsFromShopProduct({ url: 'u', title: 't', description: null, options: [], variants: [{ title: 'Default Title', price: '9' }] })).toEqual([])
  })
  it('page price lines need a label; a lone price is not an option', () => {
    const rows = rowsFromPriceLines(['Small — 12.5USD', '19.99USD'])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ label: 'Small', price_amount: 12.5, currency: 'USD' })
  })
})

describe('saving them', () => {
  function fakeDb(existing: { id: string; label: string; source: string }[]) {
    const calls: { upsert?: any[]; del?: string[] } = {}
    return {
      calls,
      from: () => ({
        select: () => ({ eq: async () => ({ data: existing, error: null }) }),
        upsert: async (p: any[]) => { calls.upsert = p; return { error: null } },
        delete: () => ({ in: async (_c: string, ids: string[]) => { calls.del = ids; return {} } }),
      }),
    }
  }
  const row = (label: string) => ({ kind: 'size' as const, label, price_text: '1', price_amount: 1, currency: null })
  it("never touches her own rows, never sends 'enabled', drops stale page rows", async () => {
    const db = fakeDb([{ id: 'a', label: 'Mine', source: 'user' }, { id: 'b', label: 'Gone', source: 'page' }])
    const n = await syncProductVariants(db, 'p', 'o', [row('Mine'), row('New')])
    expect(n).toBe(1)
    expect(db.calls.upsert!.map((r) => r.label)).toEqual(['New'])
    expect('enabled' in db.calls.upsert![0]).toBe(false)
    expect(db.calls.del).toEqual(['b'])
  })
})
