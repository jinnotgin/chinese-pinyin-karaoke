import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
const server = await preview({
  preview: { host: '127.0.0.1', port: 4197, strictPort: true },
})
let browser
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
  })
  const page = await browser.newPage({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const url = 'http://127.0.0.1:4197/'
  const folder = process.env.SCREENSHOTS
  async function capture(name) {
    if (!folder) return
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: folder + '/' + name + '.png',
      animations: 'disabled',
    })
  }
  const song = {
    id: 15862879,
    trackName: '枫',
    artistName: '周杰伦',
    albumName: '11月的萧邦',
    syncedLyrics: '[00:01.00]测试',
    duration: 277,
  }
  let unavailable = true,
    requests = 0,
    mb = 0
  await page.route('https://musicbrainz.org/**', (r) => {
    mb++
    return r.fulfill({ status: 503 })
  })
  await page.route('https://coverartarchive.org/**', (r) => r.abort())
  await page.route('https://lrclib.net/**', async (r) => {
    requests++
    if (unavailable) return r.fulfill({ status: 503 })
    if (folder) {
      const res = await fetch(r.request().url())
      assert.ok(res.ok)
      return r.fulfill({ json: await res.json() })
    }
    return r.fulfill({
      json: r.request().url().includes('/get/')
        ? song
        : [song, { ...song, id: 999, albumName: 'Other' }],
    })
  })
  const option = page.getByRole('option').first()
  const button = (name) => page.getByRole('button', { name, exact: true })
  const ready = () => page.locator('.lyrics .part').first().waitFor()
  await page.goto(url)
  await page.getByRole('combobox').fill('Feng jay chou')
  await option.filter({ hasText: '枫' }).waitFor()
  assert.equal(await page.getByRole('option').count(), 1)
  assert.equal(requests, 0)
  await capture('search')
  await option.click()
  await button('Try again').waitFor()
  await capture('lyrics-down')
  unavailable = false
  await button('Try again').click()
  await ready()
  await page.waitForTimeout(750)
  assert.ok(mb > 0)
  await capture('player')
  await button('Song timing').click()
  await button('Change version').click()
  await page.locator('dialog .entry').first().waitFor()
  await capture('versions')
  await page.locator('dialog .entry').first().click()
  await ready()
  const changed = page.url()
  assert.notEqual(changed, url + '?song=15862879')
  const before = requests
  unavailable = true
  await page.goBack()
  await option.click()
  await ready()
  assert.equal(page.url(), changed)
  assert.equal(requests, before)
  await button('Song timing').click()
  await button('Change version').click()
  await page.getByText(/Couldn’t load other versions/).waitFor()
  await capture('versions-down')
  await page
    .locator('dialog[open]')
    .getByRole('button', { name: 'Close' })
    .click()
  await ready()
  unavailable = false
  await page.goto(url + '?q=Faye%20Wong')
  await page.getByText('More results').click()
  await page.getByText('Find more artists').click()
  await page.getByText(/Artist search unavailable/).waitFor()
  await capture('artist-down')
  if (!folder) {
    // A missing bundled ID can be replaced only with the same artist and song.
    await page.route('https://lrclib.net/api/get/**', (r) =>
      r.fulfill({ status: 404 }),
    )
    const other = { ...song, id: 785, trackName: '晴天' }
    await page.route('https://lrclib.net/api/search**', (r) =>
      r.fulfill({ json: [{ ...other, id: 784, artistName: 'Other' }, other] }),
    )
    await page.goto(url + '?q=qing%20tian%20jay%20chou')
    await option.click()
    await ready()
    assert.equal(page.url(), url + '?song=785')
    await page.route('https://lrclib.net/api/search**', (r) =>
      r.fulfill({ json: [] }),
    )
    await page.goto(url + '?q=unlistedartist')
    await page.getByText(/No matches/).waitFor()
  }
  assert.deepEqual(errors, [])
  console.log(
    'Passed one-tap search, retry, cover outage, version switch, cached choice and API failures',
  )
} finally {
  await browser?.close()
  await server.close()
}
