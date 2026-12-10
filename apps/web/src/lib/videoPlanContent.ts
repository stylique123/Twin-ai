import { buildVideoPlan, planUseItems, type VideoPlanInput } from '@twinai/shared'

/** True when the card would draw anything at all. A wrapper (a divider, a
 *  border) around a card with nothing in it is a stray line on screen. */
export function videoPlanHasContent(input: VideoPlanInput, about: string, goal: string | null, needsProduct: boolean): boolean {
  if (planUseItems(input.knowledge as never, about, goal).length > 0) return true
  return needsProduct && buildVideoPlan(input).gaps.some((g) => g.basis === 'readyFacts')
}
