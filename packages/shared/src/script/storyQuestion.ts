// RUNNING LOW = ASK FOR ONE NEW STORY (second brain, owner 12 Dec, screens 7.8 phone / D16 laptop). ONE wording for every
// place that asks it: after the scan (scan-questions), and the My Twin page. Owner: Ask thread. Create's per-idea version is
// finalWriter.newStoryQuestion (it names the idea, not a pillar).
//
// Save the answer as creator_knowledge kind 'experience', source 'asked', source_ref `asked:${sourceRef}`
// (`mn:fo:story:<slug>`): the writer reads that prefix as a story she told, so it can lead a later script.

import { storyPrompt, type HerMemory } from './herMemory.js'
import { foSlug } from './factsOnly.js'

export interface StoryQuestion { question: string; why: string; about: string; slug: string; sourceRef: string }

/** The one story question for when she has fewer than 5 unused stories; null when she is not low or has no pillar to name. */
export function storyQuestionFor(m: HerMemory, pillars: readonly string[]): StoryQuestion | null {
  const p = storyPrompt(m, pillars.map((x) => String(x ?? '').replace(/\s+/g, ' ').trim()).filter((x) => x.length >= 3))
  if (!p || !p.about || p.about === 'her work') return null
  const about = p.about.slice(0, 60)
  const slug = foSlug(about)
  return {
    question: `Tell Twin one real moment from ${about} that you have not posted yet: what happened, and how did it end?`,
    why: `Asked because Twin has only ${m.unusedStories} unused ${m.unusedStories === 1 ? 'story' : 'stories'} of yours left.`,
    about, slug, sourceRef: `mn:fo:story:${slug}`,
  }
}
