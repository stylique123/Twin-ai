// Phone check: two fictional ideas, no network.
export * from '../../src/lib/creatorIdeas.ts'
import type { CreatorIdea } from '../../src/lib/creatorIdeas.ts'
export async function loadOpenIdeas(): Promise<CreatorIdea[]> {
  return [
    { id: 'i1', title: 'The mistake every roaster makes once', premise: 'A light story about a scorched first batch.', why: 'Everyone has burnt something, so people tell you theirs.', goal: 'community', mode: 'entertain', product_id: null },
    { id: 'i2', title: 'Three ways to keep beans fresh for a month', premise: 'A quick how-to with a jar, a cupboard and a scale.', why: null, goal: 'authority', mode: 'teach', product_id: null },
  ]
}
export async function markIdeaUsed(): Promise<void> {}
export async function dismissIdea(): Promise<void> {}
