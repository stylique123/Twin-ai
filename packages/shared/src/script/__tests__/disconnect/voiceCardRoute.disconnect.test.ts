// The voice_card view/edit route (#1288). One path since 10 Dec: open to every
// account, no switch. The Settings panel half is
// apps/web/src/components/VoiceCardPanel.disconnect.test.tsx.
// Fictional panel only (scripts/ops/fixtures/fictional-panel.json). No model call.
import { describe, it, expect } from 'vitest'
import { buildCreatorVoiceCard, applyVoiceCardEdits, sanitizeVoiceCardEdits, voiceCardView, voiceMaterial } from '../../voice/voiceCard'
import { edgeAfter, readRepo } from './edge'

const panel = JSON.parse(readRepo('scripts/ops/fixtures/fictional-panel.json')) as { creators: Array<{ key: string; voice: Record<string, unknown> }> }
const samples = voiceMaterial(panel.creators.find((c) => c.key === 'mayas-coffee')!.voice)

describe('voice_card route: one path', () => {
  it('the route has no disabled branch and no switch', () => {
    const block = edgeAfter("if (specMode === 'voice_card') {", 600)
    expect(block).not.toContain('disabled: true')
    expect(block).not.toContain('VOICE_CARD_ENABLED')
  })
  it('her card view is built from her material', () => {
    const built = buildCreatorVoiceCard({ samples }, { thinFloor: false })
    const card = built.card ? applyVoiceCardEdits(built.card, sanitizeVoiceCardEdits({}), samples) : null
    expect(built.reason).toBe('ok')
    expect(voiceCardView(card!).sections.length).toBeGreaterThan(0)
  })
  it('the edge route still builds the view', () => {
    const block = edgeAfter("if (specMode === 'voice_card') {", 2400)
    expect(block).toContain('buildCreatorVoiceCard(source')
    expect(block).toContain('card: card ? voiceCardView(card) : null')
  })
})
