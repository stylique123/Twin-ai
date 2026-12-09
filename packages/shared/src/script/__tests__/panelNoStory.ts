// Owner, T41: quiet-loom was given stories in fictional-panel.json so the live 38 can show what richer material does.
// These tests are about a creator with NO story on file; they keep that case by taking her stories back out here.
type Fx = { creators: Array<{ key: string; stories: unknown[]; piece_answers?: unknown[] }>; requests: Array<{ creator: string; lacks?: string[] }> }
export function quietLoomWithoutStories<T>(fx: T): T {
  const f = fx as unknown as Fx
  for (const c of f.creators) if (c.key === 'quiet-loom') { c.stories = []; if (c.piece_answers) c.piece_answers = c.piece_answers.slice(0, 1) }
  for (const r of f.requests) if (r.creator === 'quiet-loom' && r.lacks && !r.lacks.includes('creator_truth')) r.lacks.unshift('creator_truth')
  return fx
}
