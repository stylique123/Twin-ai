// Editor report 18 Nov: an edit that completed WITHOUT a video hid the "start
// edit" button, leaving the creator stuck. She may start again whenever the last
// edit ended without a video; never while one is running or after a real video.
import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { editCanStartAgain } from '../editor/contracts'

it('the Result page decides the start button with this rule', () => {
  const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'apps', 'web', 'src', 'pages', 'Result.tsx'), 'utf8')
  expect(page).toContain('{editCanStartAgain(editProject) && (')
})

it('offers a new edit only when there is no video and nothing running', () => {
  expect(editCanStartAgain(null)).toBe(true)
  expect(editCanStartAgain({ status: 'failed', output_asset_id: null })).toBe(true)
  expect(editCanStartAgain({ status: 'cancelled', output_asset_id: null })).toBe(true)
  expect(editCanStartAgain({ status: 'completed', output_asset_id: null })).toBe(true) // the stuck case
  expect(editCanStartAgain({ status: 'completed', output_asset_id: 'a1' })).toBe(false)
  expect(editCanStartAgain({ status: 'rendering', output_asset_id: null })).toBe(false)
  expect(editCanStartAgain({ status: 'awaiting_review', output_asset_id: null })).toBe(false)
})
