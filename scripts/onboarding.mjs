import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ hasTouch: true, viewport: { width: 1200, height: 850 } })
page.setDefaultTimeout(7000)
const issues = []
page.on('pageerror', (e) => issues.push(e.message))
page.on('response', (r) => {
  if (r.status() >= 400 && !(r.status() === 401 && r.url().endsWith('/api/me')))
    issues.push(r.url() + ' ' + r.status())
})
const btn = (name) => page.getByRole('button', { name, exact: true })
const field = (name) => page.getByLabel(name, { exact: true })
try {
  await page.goto('http://127.0.0.1:4193/')
  await page.getByLabel('Username', { exact: true }).fill('manager')
  await page.getByLabel('Password', { exact: true }).fill(readFileSync('.cloudflare/local-password', 'utf8'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()

  await field('Team name').fill('Local Test Team')
  await btn('Create team').click()
  await btn('Add players').click()
  await btn('Add player').click()
  await field('Full name').fill('Test Skater')
  await field('Jersey number').fill('19')
  await btn('Save player').click()
  await page.locator('.roster button').filter({ hasText: 'Test Skater' }).first().waitFor()
  await btn('Import').click()
  await field('Roster link or copied player list').fill(
    'Player\t#\tPosition\tClass\nTest Skater\t19\tC\tJr.\nSam Example\t19\tD\tSr.\nLee, Jamie\t32\tGoalie\tSo.',
  )
  await page.getByText('Number in use').waitFor()
  assert.equal(await field('Include row 1').isChecked(), false)
  await field('Jersey 2').fill('21')
  await btn('Import 2 players').click()
  await page.locator('.roster').getByText('Jamie Lee').waitFor()
  await btn('Games').click()
  await btn('Add game').click()
  await field('Opponent').fill('Lakeview')
  await btn('Save game').click()
  await btn('Open').click()
  await page.getByTitle('Shot', { exact: true }).waitFor()
  await btn('Shifts').click()
  await page.getByText('+ #19 Test Skater').click()
  await page.locator('.bench button').filter({ hasText: '00:00' }).first().waitFor()
  await btn('Timeline').click()
  await field('Player').selectOption({ label: '#19 Test Skater' })
  const rink = page.locator('.map .rink')
  const spot = async (x, y = 0.5) => {
    const { width, height } = await rink.boundingBox()
    return { x: Math.round(width * x), y: Math.round(height * y) }
  }
  const shots = async (a, b) =>
    page.waitForFunction(
      ([a, b]) => {
        const scores = [...document.querySelectorAll('.score .club span')].map((el) => el.textContent)
        return scores.join(',') === a + ' SOG,' + b + ' SOG'
      },
      [a, b],
    )
  await rink.dblclick({ position: await spot(0.85) })
  await shots(1, 0)
  await page.locator('.feed').getByText('Goal', { exact: true }).waitFor()
  assert.equal(
    await page
      .locator('.all')
      .innerText()
      .then((s) => s.match(/\d+/)[0]),
    '2',
  )
  await page.locator('.sync').click()
  await page
    .locator('dialog')
    .getByText(/^0 pending/)
    .waitFor()
  await btn('Close').click()
  await page.reload()
  await page.locator('.feed').getByText('Goal', { exact: true }).waitFor()
  assert.equal(await page.locator('.score .club>b').first().innerText(), '1')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.quick').waitFor()
  await page.locator('.receipt button').first().click()
  await page.locator('.picker button').filter({ hasText: 'Example' }).click()
  await btn('Save credits').click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  const shot = page.getByTitle('Shot', { exact: true })
  const y = await shot.evaluate((el) => el.getBoundingClientRect().top)
  assert.ok(
    (await page.locator('.receipt').boundingBox()).y + 44 < (await page.locator('.mobile').boundingBox()).y,
  )
  await page.evaluate(() => {
    window.captureShift = false
    const watcher = new MutationObserver(() => {
      if (document.querySelector('.banner') || /Synchronizing|Syncing|pending/.test(document.body.innerText))
        window.captureShift = true
    })
    watcher.observe(document.body, { childList: true, subtree: true, characterData: true })
    window.watcher = watcher
  })
  await page.getByTitle('#19 Test Skater').click()
  await shot.click()
  await page.getByTitle('FO won').click()
  await btn('Pause').waitFor()
  await page.locator('.receipt').getByText('Faceoff · Won').waitFor()
  await page.getByTitle('Undo latest event').click()
  await page.locator('.receipt').getByText('Shot', { exact: true }).waitFor()
  assert.ok((await page.locator('.receipt').innerText()).includes('#19'))
  assert.equal(await shot.evaluate((el) => el.getBoundingClientRect().top), y)
  assert.equal(
    await page.evaluate(() => {
      window.watcher.disconnect()
      return window.captureShift
    }),
    false,
  )
  await page.getByTitle('More', { exact: true }).click()
  await page.getByTitle('Entry', { exact: true }).click()
  await btn('Controlled').click()
  await page.locator('.receipt').getByText('Entry · Controlled').waitFor()
  await page.context().setOffline(true)
  await page.getByTitle('#19 Test Skater').click()
  const left = await spot(0.12)
  await rink.tap({ position: left })
  await shots(2, 1)
  assert.ok((await page.locator('.receipt').innerText()).includes('Lakeview'))
  await rink.tap({ position: await spot(0.76) })
  await shots(3, 1)
  const screen = await rink.boundingBox()
  const touch = (x, y) => page.touchscreen.tap(screen.x + x * screen.width, screen.y + y * screen.height)
  await touch(0.14, 0.65)
  await touch(0.15, 0.66)
  await page.locator('.receipt').getByText('Goal', { exact: true }).waitFor()
  await shots(3, 2)
  assert.equal(await page.locator('.score .away > b').innerText(), '1')
  await btn('Start clock').waitFor()
  await page.getByTitle('Undo latest event').click()
  await shots(3, 1)
  await page.getByTitle('Redo', { exact: true }).click()
  await shots(3, 2)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await shots(3, 2)
  await page.context().setOffline(false)
  await page.locator('.sync').click()
  await page
    .locator('dialog')
    .getByText(/^0 pending/)
    .waitFor()
  await btn('Close').click()
  await page.reload()
  await shots(3, 2)
  await page.getByTitle('Edit game clock').click()
  await field('Period').selectOption('2')
  await btn('Set clock').click()
  await page.locator('.rink-ends span').first().filter({ hasText: 'Local Test Team' }).waitFor()
  await rink.tap({ position: left })
  await shots(4, 2)
  await page.getByTitle('Switch ends').click()
  await rink.tap({ position: left })
  await shots(4, 3)
  await field('Rink input').selectOption('Use team')
  await page.getByTitle('#19 Test Skater').click()
  await rink.tap({ position: left })
  await shots(5, 3)
  await field('Rink input').selectOption('Mark only')
  await rink.tap({ position: left })
  await page.getByTitle('Clear location').waitFor()
  await page.getByTitle('Miss', { exact: true }).click()
  await page.locator('.receipt').getByText('Miss', { exact: true }).waitFor()
  await shots(5, 3)
  await field('Rink input').selectOption('Auto team')
  await rink.click({ position: left, delay: 525 })
  await page.getByTitle('Clear location').waitFor()
  await page.getByTitle('Block', { exact: true }).click()
  await page.locator('.receipt').getByText('Block', { exact: true }).waitFor()
  assert.ok((await page.locator('.receipt').innerText()).includes('Lakeview'))
  await shots(5, 3)
  await page.getByTitle('Edit game clock').click()
  await page.locator('.auto-clock input').uncheck()
  await btn('Close').click()
  await page.getByTitle('FO lost').click()
  await page.locator('.receipt').getByText('Faceoff · Lost').waitFor()
  await btn('Start clock').waitFor()
  console.log(
    'Direct touch and mouse capture, one-event goals, clock, offline replay and team overrides passed',
  )
  await page.setViewportSize({ width: 1200, height: 850 })
  await page.locator('.capture:not(.quick)').waitFor()
  await btn('Dashboard').click()
  await page
    .locator('.highlights')
    .getByText(/#21 Sam Example/)
    .waitFor()
  await page.locator('.highlights summary').click()
  await page.locator('.fixes button').filter({ hasText: 'Location' }).first().click()
  await page.locator('dialog .rink').click()
  await btn('Save event').click()
  await page.locator('.fixes button').filter({ hasText: 'Location' }).waitFor({ state: 'detached' })
  await btn('Coaching').click()
  await btn('Team').click()
  await page.locator('svg.rink').click()
  page.once('dialog', async (d) => await d.accept('Neutral zone'))
  await btn('Save').click()
  await page.waitForFunction(
    () => document.querySelector('[aria-label="Saved diagrams"]')?.options.length === 2,
  )
  await btn('Research').click()
  await page.getByText('Research dataset', { exact: true }).waitFor()
  await btn('Import').click()
  await field('Paste a table with column headings').fill(
    'Period,Time,Team,Event,Player\n1,18:09,us,Shot,#19\n1,18:09,us,Shot,#19',
  )
  await page.getByText('1 ready · 1 duplicates skipped · 0 errors').waitFor()
  await btn('Close').click()
  assert.deepEqual(issues, [])
  console.log('First team, roster, schedule, shift, goal, reload, coaching board and research passed.')
} catch (e) {
  console.log(issues, (await page.locator('body').innerText()).slice(-620))
  throw e
} finally {
  await browser.close()
}
