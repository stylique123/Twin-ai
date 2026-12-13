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
// Her endings, as the scan stores them (profile.recurring_ctas), for "End this video with".
export const listBrandVoices = async () => [{ id: 'v1', is_default: true, status: 'ready', profile: { recurring_ctas: [
  'Comment BREW and I’ll send you my brew guide', 'Follow for more coffee tips', 'Grab a bag at the link in my bio',
] } }] as never
