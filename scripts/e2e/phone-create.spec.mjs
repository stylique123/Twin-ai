// PHONE-SIZE CHECK OF THE CREATE FLOW (pr-checks, no sign-in, no network).
//
// Opens the harness built by apps/web/phone-check at 360, 390, 768 and 1440 wide
// and walks Start → Goal → Questions → Directions. On each screen: nothing
// scrolls sideways, every visible button is thumb-size, and there is exactly one
// gradient element (handoff A, owner 10 Dec).
// Screenshots go to phone-check-shots/ (fictional data only).
//
//   npx vite build --config apps/web/phone-check/vite.config.ts   (from apps/web)
//   node scripts/e2e/phone-create.spec.mjs
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DIST = join(ROOT, 'apps/web/phone-check/dist')
const SHOTS = join(ROOT, 'phone-check-shots')
const MIN_TAP = 44 // px. Apple's minimum.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' }

const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  const file = join(DIST, path === '/' ? 'index.html' : path)
  try { res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file)) }
  catch { res.writeHead(404).end() }
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}/`

const failures = []
const fail = (msg) => { failures.push(msg); console.log(`::error::${msg}`) }

async function checkScreen(page, name, width) {
  await mkdir(SHOTS, { recursive: true })
  await page.screenshot({ path: join(SHOTS, `${width}-${name}.png`), fullPage: true })
  const wide = await page.evaluate(() => document.documentElement.scrollWidth)
  if (wide > width) fail(`${width}px ${name}: the page is ${wide}px wide (it scrolls sideways)`)
  const small = await page.evaluate((min) => [...document.querySelectorAll('button, [role="radio"], input, textarea')]
    .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' })
    .filter((el) => el.getBoundingClientRect().height < min && !(el.tagName === 'BUTTON' && el.classList.contains('underline')))
    .map((el) => `${el.getAttribute('data-testid') ?? el.textContent?.trim().slice(0, 30)} (${Math.round(el.getBoundingClientRect().height)}px)`), MIN_TAP)
  for (const s of small) fail(`${width}px ${name}: tap target under ${MIN_TAP}px: ${s}`)
  // Handoff rule: exactly one gradient element per screen (a sheet counts on its own).
  const grads = await page.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"]')
    return [...document.querySelectorAll('.btn-gradient')].filter((el) => el.getBoundingClientRect().width > 0 && (!dlg || dlg.contains(el))).length
  })
  if (grads !== 1) fail(`${width}px ${name}: ${grads} gradient elements, expected exactly 1`)
  console.log(`ok ${width}px ${name}: width ${wide}px, ${small.length} small targets, ${grads} gradient`)
}

const SIZES = [[360, 740], [390, 844], [768, 1024], [1440, 900]]
const browser = await chromium.launch()
try {
  for (const [width, height] of SIZES) {
    const phone = width < 768
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone })
    const press = (loc) => (phone ? loc.tap() : loc.click())
    page.on('pageerror', (e) => fail(`${width}px page error: ${e.message}`))
    await page.goto(`${base}?screen=create`)

    // A1 Start: four tiles.
    await page.getByTestId('create-starts').waitFor()
    for (const s of ['idea', 'video', 'gallery', 'product']) {
      if (!(await page.getByTestId(`start-${s}`).isVisible())) fail(`start: the "${s}" tile is missing`)
    }
    await checkScreen(page, '1-start', width)

    // A2: the idea sheet opens first; Sell needs a product, so Continue waits for one.
    await press(page.getByTestId('start-idea'))
    await page.getByTestId('idea-box').fill('Why my small-batch coffee sells out by nine')
    await checkScreen(page, '2a-idea-sheet', width)
    await press(page.getByTestId('text-done'))
    await press(page.getByTestId('goal-list').getByRole('radio', { name: /Sell/ }))
    await press(page.getByTestId('length-60'))
    if (!(await page.getByTestId('create-continue').isDisabled())) fail('goal: Sell without a product should not continue')
    await press(page.getByTestId('product-row'))
    await press(page.getByTestId('product-p1'))
    if (await page.getByTestId('create-continue').isDisabled()) fail('goal: Continue stays off after picking a product')
    if (width === 390) {
      const scrolls = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 1)
      if (scrolls) fail('390x844 goal screen scrolls (the handoff says it fits)')
    }
    await checkScreen(page, '2-goal', width)

    // A3 Questions: one per screen.
    await press(page.getByTestId('create-continue'))
    await page.getByTestId('question-count').waitFor()
    if ((await page.getByTestId('question-text').count()) !== 1) fail('questions: more than one question on the screen')
    await checkScreen(page, '3-question', width)
    await page.getByTestId('question-answer').fill('The queue went round the block.')
    await press(page.getByTestId('question-next'))
    await page.getByTestId('question-answer').fill('“Tastes like the beach.”')
    await press(page.getByTestId('question-next'))

    // A4 Directions: three cards, the first picked, then Write.
    await page.getByTestId('direction-write').waitFor()
    const cards = await page.getByRole('radio').count()
    if (cards !== 3) fail(`directions: ${cards} cards, expected 3`)
    await press(page.getByTestId('direction-feeling_story'))
    if (await page.getByTestId('direction-write').isDisabled()) fail('directions: Write is off after picking one')
    await checkScreen(page, '4-directions', width)
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}

if (failures.length) { console.log(`${failures.length} phone check(s) failed`); process.exit(1) }
console.log('phone check passed')
