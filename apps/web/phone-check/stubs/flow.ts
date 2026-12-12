// The real contract helpers, with the server answering from fixed fictional replies.
export * from '../../src/lib/createFlowV1.ts'
import type { FlowCall } from '../../src/lib/createFlowV1.ts'
const questions = [
  { key: 'pc:1', ingredient: 'proof', question: 'What happened the first Saturday it sold out?', canSkip: true },
  { key: 'pc:2', ingredient: 'hook', question: 'What do people say when they taste it?', canSkip: true },
]
const directions = [
  { kind: 'result_first', label: 'Show it working', gist: 'Lead with the sell-out and work back to why.', hook: 'We sold out by nine, again.', uses: [{ id: 'u1', text: 'your sell-out story' }], needs: [] },
  { kind: 'feeling_story', label: 'Tell the moment', gist: 'The first morning the queue went round the block.', hook: null, uses: [], needs: ['one line on how it felt'] },
  { kind: 'contrarian_claim', label: 'Bust a myth', gist: 'Small batches are not slower; they are why it sells.', hook: null, uses: [], needs: [] },
]
export const callFlow = async (body: Record<string, unknown>): Promise<FlowCall> => {
  const step = (body.flow_step as string) ?? 'questions'
  if (step === 'questions' && Object.keys((body.readiness_answers as object) ?? {}).length === 0) {
    return { ok: true, reply: { step: 'questions', questions, goalResolved: 'educate' } } as FlowCall
  }
  if (step === 'write') return { ok: false, status: 402, text: 'Phone check: writing is not run here.' } as FlowCall
  return { ok: true, reply: { step: 'directions', directions, goalResolved: 'educate' } } as FlowCall
}
