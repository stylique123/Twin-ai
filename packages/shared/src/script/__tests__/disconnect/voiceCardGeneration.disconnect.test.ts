// DISCONNECT TEST, ledger row 4: VOICE_CARD in generation (#1270, #1288).
// The fictional panel only (scripts/ops/fixtures/fictional-panel.json). No model call.
import { describe, it, expect } from 'vitest'
import { buildCreatorVoiceCard, voiceCardBrief, voiceMaterial, voiceCardMisses } from '../../voice/voiceCard'
import { EDGE, readRepo } from './edge'

const panel = JSON.parse(readRepo('scripts/ops/fixtures/fictional-panel.json')) as { creators: Array<{ key: string; voice: Record<string, unknown> }> }
const maya = panel.creators.find((c) => c.key === 'mayas-coffee')!
const samples = voiceMaterial(maya.voice)

/** The edge's voice card block (index.ts ~8390): build, brief (one flow: no gate). */
function voiceCardBlockFor(env: { VOICE_CARD_THIN_FLOOR?: string }): { block: string; reason: string | null } {
  const built = buildCreatorVoiceCard({ samples }, { thinFloor: env.VOICE_CARD_THIN_FLOOR !== 'off' })
  return { block: built.card ? `\n${voiceCardBrief(built.card)}` : '', reason: built.reason }
}

describe('VOICE_CARD (generation) disconnect', () => {
  it('the writer brief carries her card (thin floor lifted for the fictional panel)', () => {
    const on = voiceCardBlockFor({ VOICE_CARD_THIN_FLOOR: 'off' })
    expect(on.block).toMatch(/Sentence length: about \d+ words/)
    expect(on.block).toContain('never uses')
  })
  it('VOICE_CARD_THIN_FLOOR both ways: thin material gets no card with the floor, a card without it', () => {
    expect(voiceCardBlockFor({})).toEqual({ block: '', reason: 'thin' })
    expect(voiceCardBlockFor({ VOICE_CARD_THIN_FLOOR: 'off' }).reason).toBe('ok')
  })
  it('on: the voice gate sees a phrase she never uses', () => {
    const card = buildCreatorVoiceCard({ samples }, { thinFloor: false }).card!
    const never = card.never_uses[0]!
    expect(never).toBeTruthy()
    expect(voiceCardMisses(card, [`Honestly this is ${never} for sure.`]).length).toBe(1)
  })
  it('the edge still gates, builds and briefs the card', () => {
    expect(EDGE).toContain('const voiceCardBlock = voiceCard ? `\\n${voiceCardBrief(voiceCard)}` : \'\'')
  })
})
