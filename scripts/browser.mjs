import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', headless: true })
const url = process.env.TEST_URL || 'http://127.0.0.1:4193/'
assert.equal(new URL(url).hostname, '127.0.0.1')
const c = await browser.newContext(),
  page = await c.newPage(),
  errors = []
page.setDefaultTimeout(9000)
page.on('pageerror', (e) => errors.push(e.message))
page.on('requestfailed', (r) => console.log('Missed resource', r.url(), r.failure()?.errorText))
page.on('response', (r) => {
  if (r.status() >= 400 && !(r.status() === 401 && r.url().endsWith('/api/me')))
    errors.push(r.url() + ' ' + r.status())
})
page.on('console', (e) => {
  if (e.type() === 'error' && !e.text().includes('ERR_INTERNET_DISCONNECTED'))
    console.log(e.text().slice(0, 110))
})
try {
  await page.goto(url)
  await page.getByLabel('Username', { exact: true }).fill('manager')
  await page.getByLabel('Password', { exact: true }).fill(readFileSync('.cloudflare/local-password', 'utf8'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()

  await page.getByText('Synthetic season', { exact: true }).first().waitFor()
  await page.waitForFunction(() => navigator.serviceWorker?.controller)
  const feed = page.locator('.feed')
  await feed.locator('button').first().waitFor()
  const total = async () => Number((await page.locator('.all').innerText()).match(/\d+/)?.[0])
  const initial = await total()
  await c.setOffline(true)
  await page.getByTitle('Shot', { exact: true }).click()
  await page.locator('.banner').getByText('Retry').waitFor()
  await page.waitForFunction(() => document.querySelector('.banner')?.textContent.includes('1 pending'))
  console.log('Queued one event offline')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.querySelector('.banner')?.textContent.includes('1 pending'))
  assert.equal(await total(), initial + 1)
  await c.setOffline(false)
  await page.waitForFunction(() => document.querySelector('.sync')?.textContent.includes('Synced'))
  await page.reload()
  await feed.locator('button').first().waitFor()
  assert.equal(await total(), initial + 1)
  console.log('Survived offline reload and replayed once')
  await page.getByTitle('Undo latest event').click()
  await page.waitForFunction(
    (n) => document.querySelector('.all')?.textContent.includes(n + ' events'),
    initial,
  )
  await page.waitForFunction(() => document.querySelector('.sync')?.textContent.includes('Synced'))
  await page.reload()
  await feed.locator('button').first().waitFor()
  assert.equal(await total(), initial)
  console.log('Correction persisted across reload')
  for (const width of [1440, 820, 390]) {
    await page.setViewportSize({ width, height: 890 })
    for (const tab of [
      'Live Tracker',
      'Roster',
      'Dashboard',
      'Games',
      'Analytics',
      'Video',
      'Coaching',
      'Research',
      'Settings',
    ]) {
      await page.evaluate((s) => (location.hash = s.replaceAll(' ', '-')), tab)
      await page.waitForTimeout(190)
      assert.ok(await page.locator('main .panel').count(), tab + ' empty')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      if (overflow > 1) errors.push(tab + ' overflow by ' + overflow + 'px at ' + width)
      if (tab === 'Analytics' && width === 1440) {
        await page.getByRole('button', { name: 'Season', exact: true }).click()
        await page.getByText('Game comparisons').waitFor()
        const pdf = await page.pdf({ format: 'A4' })
        assert.ok(pdf.length > 10000)
        console.log('Season report printed', pdf.length)
      }
    }
    console.log(width + 'px validated')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
