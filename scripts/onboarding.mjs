import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1200, height: 850 } })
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
  await page.locator('svg.rink').click({ position: { x: 425, y: 120 } })
  await page.getByTitle('Goal', { exact: true }).click()
  // Goals now commit directly. Details remain editable from the timeline.
  await page.locator('.feed').getByText('Goal', { exact: true }).waitFor()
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
  await page.setViewportSize({ width: 1200, height: 850 })
  await page.locator('.capture:not(.quick)').waitFor()
  await btn('Dashboard').click()
  await page
    .locator('.highlights')
    .getByText(/#21 Sam Example/)
    .waitFor()
  await page.locator('.highlights summary').click()
  await page.locator('.fixes button').first().click()
  await page.locator('dialog .rink').click()
  await btn('Save event').click()
  await page.locator('.highlights details').waitFor({ state: 'detached' })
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
