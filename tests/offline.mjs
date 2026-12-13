import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
const server = await preview({
  preview: { port: 4183, strictPort: true, host: '127.0.0.1' },
})
let browser
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
  })
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const song = {
    id: 777,
    trackName: 'Test track',
    artistName: 'Test singer',
    duration: 45,
    syncedLyrics: '[00:00.00]女孩\n[00:00.60]音乐\n[00:09.00]我把钱还给你',
  }
  await page.route('https://lrclib.net/api/**', (route) =>
    route.fulfill({
      json: route.request().url().includes('search?') ? [song] : song,
    }),
  )
  await page.goto('http://127.0.0.1:4183/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.getByRole('searchbox').fill('Test track')
  await page.getByRole('searchbox').press('Enter')
  await page.getByText('Test track').click()
  await page.getByText('nǚ', { exact: true }).waitFor()
  await page.getByLabel('Favourite').click()
  await page.getByLabel('Start sync').click()
  await page.locator('.active').getByText('乐').waitFor()
  await page.getByLabel('Pause sync').click()
  await page.getByLabel('Lyrics settings').click()
  await page
    .getByRole('combobox', { name: 'Pronunciation' })
    .selectOption('keyboard')
  await page.getByText('Done', { exact: true }).click()
  await page.getByLabel('Change colours').click()
  await page.getByText('Cobalt & lemon').click()
  const apply = page.getByText('Apply colours')
  const highlight = page.getByLabel('Highlight')
  await highlight.fill('#142e79')
  assert.equal(await apply.isDisabled(), true)
  await highlight.fill('#ffff66')
  await apply.click()
  await context.setOffline(true)
  await page.reload()
  await page.getByText('nu', { exact: true }).waitFor()
  await page.getByText('huan', { exact: true }).waitFor()
  const active = page.locator('.lyrics .active')
  assert.deepEqual(
    await active.evaluate((el) => [
      getComputedStyle(el).color,
      getComputedStyle(el.querySelector('span > span')).fontWeight,
      getComputedStyle(el.querySelector('b')).fontWeight,
    ]),
    ['rgb(255, 255, 102)', '400', '600'],
  )
  await page.getByLabel('Go back').click()
  await page.getByText('Library', { exact: true }).click()
  await page.getByText('Favourites', { exact: true }).click()
  await page.getByText('Test track').click()
  await page.getByText('nu', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Passed search, playback, settings, offline reload, full dictionary and favourites',
  )
} finally {
  await browser?.close()
  await server.close()
}
