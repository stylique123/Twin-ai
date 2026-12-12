// Suite 6 - a creator drives Create in a real browser (Chromium via
// Playwright) against the throwaway stack and the local web build:
// sign in -> My idea -> goal -> length -> questions -> direction -> write ->
// her script on the Result page, charged once. Runs on whatever serve is
// live: with an invalid Gemini key the writer-down fallback must still reach
// a script (0 Gemini spend); with a real key it is the real writer.
// Env: WEB_URL (vite), PW_MODULE (path to an installed `playwright`).
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { admin, check, chk, finish, seedCreator, credits, creditEvents } from './lib.mjs'

const require = createRequire(process.env.PW_MODULE || import.meta.url)
const { chromium } = require('playwright')
const WEB = process.env.WEB_URL || 'http://127.0.0.1:5173'
const shots = process.env.PW_SHOTS || '/tmp/pw-shots'

console.log('Suite 6 - Create in a real browser')
const c = await seedCreator({ tag: 'browser' })
const password = `Fl-${randomUUID()}`
chk('password', await admin.auth.admin.updateUserById(c.owner, { password }))
chk('tour', await admin.from('profiles').update({ tour_seen_at: new Date().toISOString() }).eq('id', c.owner))
const before = await credits(c.owner)

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
const consoleErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)) })
const step = async (name, fn) => {
  try { await fn(); check(name, true) } catch (e) {
    check(name, false, (e instanceof Error ? e.message : String(e)).split('\n')[0].slice(0, 300))
    const need = await page.getByTestId('still-needed').innerText({ timeout: 1000 }).catch(() => null)
    const body = (await page.locator('body').innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ').slice(0, 700)
    console.log(`  info  at ${page.url()}${need ? ` | still needed: ${need}` : ''}\n  info  page: ${body}`)
    await page.screenshot({ path: `${shots}/${name.replace(/[^a-z0-9]+/gi, '-')}.png`, fullPage: true }).catch(() => {})
    throw e
  }
}
let resultId = null
let putBack = false
try {
  await step('sign in through /auth', async () => {
    await page.goto(`${WEB}/auth`)
    // Desktop shows Start free / Sign in tabs; the phone layout a toggle link.
    await page.locator('input[type=email]').first().waitFor({ timeout: 30_000 })
    const tab = page.getByRole('tab', { name: /^sign in$/i })
    if (await tab.isVisible().catch(() => false)) await tab.click()
    else {
      const toggle = page.getByText(/already have an account\? sign in/i)
      if (await toggle.isVisible().catch(() => false)) await toggle.click()
    }
    await page.locator('input[type=email]').fill(c.email)
    await page.locator('input[type=password]').first().fill(password)
    await page.locator('form button[type=submit]').first().click()
    await page.waitForURL(/\/v2(\/|$|\?)/, { timeout: 30_000 })
  })
  await step('Create shows the four starts', async () => {
    await page.getByTestId('create-starts').waitFor({ timeout: 20_000 })
  })
  await step('My idea + goal + length enables Continue', async () => {
    await page.getByTestId('start-idea').click()
    await page.getByTestId('idea-box').fill('Why your coffee beans go flat in the fridge and where to keep them instead.')
    await page.getByTestId('goal-list').getByRole('radio', { name: 'Teach' }).click()
    await page.getByRole('radio', { name: '30s' }).click()
    const cont = page.getByTestId('create-continue')
    await cont.scrollIntoViewIfNeeded()
    if (await cont.isDisabled()) throw new Error('Continue is still disabled after idea, goal and length')
    const covered = await cont.evaluate((el) => {
      const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return top && top !== el && !el.contains(top) ? `${top.tagName.toLowerCase()}.${String(top.className).slice(0, 60)}` : null
    })
    // A real thumb cannot press a button another layer sits on: this is a
    // product check, not a harness detail. Report it, then press it by event
    // so the rest of the loop is still tested.
    check('Continue is tappable on a 390x844 phone (nothing on top of it)', !covered, `covered by ${covered}`)
    if (covered) await cont.dispatchEvent('click')
    else await cont.click({ timeout: 10_000 })
  })
  await step('questions or directions appear', async () => {
    await page.locator('[data-testid=question-text], [role=radiogroup][aria-label="Pick a direction"], [data-testid=flow-problem]').first().waitFor({ timeout: 120_000 })
    if (await page.getByTestId('flow-problem').count()) throw new Error(`flow problem: ${await page.getByTestId('flow-problem').innerText()}`)
  })
  let asked = 0
  for (let i = 0; i < 3 && await page.getByTestId('question-text').count(); i++) {
    asked++
    await page.getByTestId('question-answer').fill('I once kept a bag on my counter for five weeks and the smell went from chocolate to cardboard.')
    await page.getByTestId('question-next').click()
    await page.locator('[data-testid=question-text], [role=radiogroup][aria-label="Pick a direction"]').first().waitFor({ timeout: 120_000 })
    await page.waitForTimeout(500)
  }
  console.log(`  info  questions answered: ${asked}`)
  await step('pick a direction and write', async () => {
    const group = page.getByRole('radiogroup', { name: 'Pick a direction' })
    await group.waitFor({ timeout: 120_000 })
    const n = await group.locator('[data-testid^=direction-]').count()
    console.log(`  info  directions offered: ${n}`)
    await group.locator('[data-testid^=direction-]').first().click()
    await page.getByTestId('direction-write').click()
  })
  await step('the write ends on her script (or an honest refunded stop)', async () => {
    // The writer may stop once for "one more thing from you" (409 + a story
    // question). A creator answers it and the write goes on: so does the test.
    for (let round = 0; round < 3 && !/\/result\//.test(page.url()); round++) {
      const done = page.waitForURL(/\/result\//, { timeout: 300_000 }).then(() => 'result')
      const asked = page.getByTestId('question-text').waitFor({ timeout: 300_000 }).then(() => 'question')
      const dir = page.getByRole('radiogroup', { name: 'Pick a direction' }).waitFor({ timeout: 300_000 }).then(() => 'direction')
      const what = await Promise.race([done, asked, dir])
      if (what === 'result') break
      if (what === 'question') {
        console.log(`  info  writer asked one more thing: ${(await page.getByTestId('question-text').innerText()).slice(0, 120)}`)
        await page.getByTestId('question-answer').fill('A regular kept her Harbor Blend in the fridge next to the onions and said it tasted flat after a week, so I told her to keep it in a jar on the counter.')
        await page.getByTestId('question-next').click()
      } else {
        await page.getByRole('radiogroup', { name: 'Pick a direction' }).locator('[data-testid^=direction-]').first().click()
        await page.getByTestId('direction-write').click()
      }
      await page.waitForTimeout(1000)
      if (await page.getByText('Your video was put back').isVisible().catch(() => false)) { putBack = true; return }
    }
    if (await page.getByText('Your video was put back').isVisible().catch(() => false)) { putBack = true; return }
    await page.waitForURL(/\/result\//, { timeout: 300_000 })
    resultId = page.url().split('/result/')[1].split(/[?#/]/)[0]
    await page.locator('#script-section').waitFor({ timeout: 30_000 })
    const words = (await page.locator('#script-section').innerText()).split(/\s+/).filter(Boolean).length
    console.log(`  info  script words on screen: ${words}`)
    if (words < 20) throw new Error(`script too short on screen (${words} words)`)
  })
} catch { /* reported by step() */ } finally {
  await browser.close()
}
if (putBack) {
  // The write stopped and her credit went back. Honest only when the writer
  // was really down (no live Gemini in this run); on a live writer it is a
  // dead end and fails.
  const degraded = (await admin.from('ops_events').select('id', { count: 'exact', head: true }).eq('kind', 'writer_degraded').eq('user_id', c.owner)).count ?? 0
  const after = await credits(c.owner)
  check('a stopped write gives her credit back (balance unchanged)', after === before, { before, after })
  if (degraded) console.log('::warning::SKIPPED-GEMINI browser write: the writer was down, so the write stopped and refunded instead of reaching her script. NOT green for the Result page.')
  else check('a live writer reaches her script (no put-back stop)', false, 'stopped with "Your video was put back" while the writer was up')
}
if (resultId) {
  const g = chk('generation', await admin.from('generations').select('id,user_id').eq('id', resultId).single())
  check('the Result row is hers', g.user_id === c.owner, g)
  const after = await credits(c.owner)
  const ev = (await creditEvents(c.owner)).filter((e) => e.delta < 0)
  const degraded = (await admin.from('ops_events').select('id', { count: 'exact', head: true }).eq('kind', 'writer_degraded').eq('user_id', c.owner)).count ?? 0
  console.log(`  info  writer: ${degraded ? 'writer-down fallback (no live Gemini)' : 'real writer'}`)
  check('never charged twice (<= 1 debit)', ev.length <= 1, { debits: ev.length })
  if (!degraded) check('real write charged once (1 debit)', ev.length === 1 && after < before, { before, after, debits: ev.length })
}
if (consoleErrors.length) console.log(`  info  browser console errors (${consoleErrors.length}): ${consoleErrors.slice(0, 5).join(' | ')}`)
finish('Suite 6 - Create in a real browser')
