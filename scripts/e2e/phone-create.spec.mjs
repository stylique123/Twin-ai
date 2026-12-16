// PHONE-SIZE CHECK OF THE CREATE FLOW (pr-checks, no sign-in, no network).
//
// Opens the harness built by apps/web/phone-check at 360×740 (the smallest phone
// the owner supports) and walks Start → Goal → Questions → Directions. On each
// screen: nothing scrolls sideways, and every visible button is thumb-size.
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
const MIN_TAP = 44 // px. Apple's minimum; our buttons are 48.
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

async function checkScreen(page, name) {
  await mkdir(SHOTS, { recursive: true })
  await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true })
  const wide = await page.evaluate(() => document.documentElement.scrollWidth)
  if (wide > 360) fail(`${name}: the page is ${wide}px wide on a 360px phone (it scrolls sideways)`)
  const small = await page.evaluate((min) => [...document.querySelectorAll('button, [role="radio"], input, textarea')]
    .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' })
    .filter((el) => !el.closest('[data-phone-check-inline]') && el.getBoundingClientRect().height < min && !(el.tagName === 'BUTTON' && el.classList.contains('underline')))
    .map((el) => `${el.getAttribute('data-testid') ?? el.textContent?.trim().slice(0, 30)} (${Math.round(el.getBoundingClientRect().height)}px)`), MIN_TAP)
  for (const s of small) fail(`${name}: tap target under ${MIN_TAP}px: ${s}`)
  console.log(`ok ${name}: width ${wide}px, ${small.length} small targets`)
}

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  page.on('pageerror', (e) => fail(`page error: ${e.message}`))
  await page.goto(`${base}?screen=create`)

  // 1. Start: four big buttons.
  await page.getByTestId('create-starts').waitFor()
  for (const s of ['idea', 'video', 'gallery', 'product']) {
    if (!(await page.getByTestId(`start-${s}`).isVisible())) fail(`start: the "${s}" button is missing`)
  }
  await checkScreen(page, '1-start')

  // 2. Goal: Sell needs a product, so Continue waits for one.
  await page.getByTestId('start-idea').tap()
  // Her own ideas sit under the box (creator_ideas); a tap fills it.
  if (!(await page.getByTestId('idea-i1').isVisible())) fail('idea: her ideas are not shown on the "My idea" start')
  await page.getByTestId('idea-i1').tap()
  if (!(await page.getByTestId('idea-box').inputValue()).startsWith('The mistake every roaster')) fail('idea: tapping an idea did not fill the box')
  await checkScreen(page, '2a-ideas')
  await page.getByTestId('idea-box').fill('Why my small-batch coffee sells out by nine')
  // Her own full screen: the length lives here, and Continue waits for it.
  if (!(await page.getByTestId('create-next').isDisabled())) fail('source: Continue should wait for a length')
  await page.getByRole('radiogroup', { name: 'How long should the video be?' }).getByRole('radio').nth(1).tap()
  if (await page.getByTestId('create-next').isDisabled()) fail('source: Continue stays off after an idea and a length')
  await checkScreen(page, '2b-source')
  await page.getByTestId('create-next').tap()

  // Goal is its own screen. Sell needs a product, so Continue waits for one.
  await page.getByTestId('goal-list').waitFor()
  await page.getByTestId('goal-list').getByRole('radio', { name: /Sell/ }).tap()
  if (!(await page.getByTestId('create-continue').isDisabled())) fail('goal: Sell without a product should not continue')
  await page.getByTestId('product-p1').tap()
  // "End this video with": her endings + "No ask", the best fit for Sell preselected.
  const ends = page.getByTestId('ending-list')
  if ((await ends.getByRole('radio').count()) !== 4) fail('ending: expected her 3 endings plus "No ask"')
  if ((await ends.getByRole('radio', { checked: true }).textContent())?.includes('link in my bio') !== true) fail('ending: Sell did not preselect her shop ending as Best fit')
  await ends.getByRole('radio', { name: /No ask/ }).tap()
  if ((await ends.getByRole('radio', { name: /No ask/ }).getAttribute('aria-checked')) !== 'true') fail('ending: tapping "No ask" did not select it')
  if (await page.getByTestId('create-continue').isDisabled()) fail('goal: Continue stays off after picking a product')
  await checkScreen(page, '2-goal')

  // 3. Questions: one per screen.
  await page.getByTestId('create-continue').tap()
  await page.getByTestId('question-count').waitFor()
  if ((await page.getByTestId('question-text').count()) !== 1) fail('questions: more than one question on the screen')
  await checkScreen(page, '3-question')
  await page.getByTestId('question-answer').fill('The queue went round the block.')
  await page.getByTestId('question-next').tap()
  await page.getByTestId('question-answer').fill('“Tastes like the beach.”')
  await page.getByTestId('question-next').tap()

  // 4. Directions: three cards, then Write.
  await page.getByTestId('direction-write').waitFor()
  const cards = await page.getByRole('radio').count()
  if (cards !== 3) fail(`directions: ${cards} cards, expected 3`)
  await page.getByTestId('direction-feeling_story').tap()
  if (await page.getByTestId('direction-write').isDisabled()) fail('directions: Write stays off after picking one')
  await checkScreen(page, '4-directions')
} finally {
  await browser.close()
  server.close()
}

if (failures.length) { console.log(`${failures.length} phone check(s) failed`); process.exit(1) }
console.log('phone check passed')
