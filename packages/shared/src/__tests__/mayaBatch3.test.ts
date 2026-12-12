import { describe, it, expect } from 'vitest'
import { tidySubNiche } from '../nicheQuestions'
import { unsourcedFigures } from '../script/scriptIntegrity'

describe('Maya batch 3', () => {
  it('#1 drops a wrapper tail but keeps a real phrase', () => {
    expect(tidySubNiche('micro coffee roasting business')).toBe('micro coffee roasting')
    expect(tidySubNiche('custom Bible rebinding')).toBe('custom Bible rebinding')
    expect(tidySubNiche('small business')).toBe('small business')
  })
  it('#23 flags a figure nothing she gave contains', () => {
    const out = unsourcedFigures(['My cupping score is above 82.', 'I roast 2 pounds at a time.', 'Our 12oz bag is $18.'],
      'Creator note: 12oz bag costs $18. Roasting since 2019.')
    expect(out.map((o) => o.figure)).toEqual(['82', '2'])
  })
})
