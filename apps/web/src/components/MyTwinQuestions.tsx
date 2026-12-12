import { useEffect, useState } from 'react'
import type { CreatorQuestion } from '@twinai/shared'
import { StoryInterview } from './StoryInterview'
import { loadScanQuestions } from '../lib/scanQuestions'

/**
 * "My Twin" questions in Settings, worded from HER OWN POSTS (owner, 10 Dec night: remove the old generic
 * questions; after the scan every question is specific to her). Replaces the bank card ("What does almost
 * everyone in your niche believe…"). Same write path and never-ask-twice ids as onboarding. When nothing
 * specific can be asked, it says where the questions come from instead of falling back to the bank.
 */
export function MyTwinQuestions({ voiceId }: { voiceId: string | null }) {
  const [qs, setQs] = useState<CreatorQuestion[] | null | undefined>(undefined)
  const [done, setDone] = useState(false)
  useEffect(() => {
    let alive = true
    setQs(undefined)
    void loadScanQuestions(voiceId).then((v) => { if (alive) setQs(v) })
    return () => { alive = false }
  }, [voiceId])
  if (qs === undefined) return <p className="text-sm text-stone" aria-live="polite">Reading your posts for questions…</p>
  if (!qs || !qs.length || done) {
    return (
      <p className="text-sm text-sand-muted">
        {done ? 'Saved. Twin uses these in your next scripts.' : 'Nothing to ask right now.'} Twin asks one to three questions about each video when you create it.
      </p>
    )
  }
  return <StoryInterview voiceId={voiceId} fromScan={qs} onDone={() => setDone(true)} heading="From your posts" helper="Answer what you can. Each answer goes into your next scripts." />
}
