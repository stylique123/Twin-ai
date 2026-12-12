// The real API module, with every network read answered by fixed fictional rows.
export * from '../../src/lib/api.ts'
const product = (id: string, name: string, relationship: string, offer: string | null) =>
  ({ id, name, relationship, offer, archivedAt: null }) as never
export const loadProductEntities = async () => [
  product('p1', 'Morning Roast, 250g bag', 'OWN_PRODUCT', 'Rs 1,800 a bag'),
  product('p2', 'Coffee tasting class', 'OWN_SERVICE', null),
  product('p3', 'A grinder I recommend', 'AFFILIATE', null),
]
export const loadBrands = async () => [{ id: 'b1', name: 'Test Roasters', confirmed: true }] as never
export const listGenerations = async () => [] as never
export const listBrandVoices = async () => [] as never
