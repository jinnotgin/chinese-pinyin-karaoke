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
  let downloads = 0,
    unavailable = true,
    mb = 0
  await page.route('https://musicbrainz.org/**', (r) => {
    mb++
    return r.fulfill({ status: 503 })
  })
  await page.route('https://coverartarchive.org/**', (r) => r.abort())
  await page.route('https://itunes.apple.com/**', (r) =>
    r.fulfill({ json: { results: [] } }),
  )
  await page.route('https://lrclib.net/**', async (r) => {
    if (r.request().url().includes('/get/')) downloads++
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
  const versions = () => page.getByRole('button', { name: /Change version/ })
  const versionMenu = () => page.getByRole('dialog', { name: 'Change version' })
  const otherVersion = () =>
    versionMenu().locator('.entry:not(.current):not(.skeleton)').first()
  await page.goto(url)
  await page.getByRole('combobox').fill('Feng jay chou')
  await option.filter({ hasText: '枫' }).waitFor()
  assert.equal(await page.getByRole('option').count(), 1)
  assert.equal(downloads, 0)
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
  await versions().click()
  await otherVersion().waitFor()
  await versionMenu()
    .getByText(/Starts 0:01 · 1 line/)
    .first()
    .waitFor()
  await capture('versions')
  await otherVersion().click()
  await ready()
  const changed = page.url()
  assert.notEqual(changed, url + '?song=15862879')
  const before = downloads
  unavailable = true
  await page.goBack()
  await option.click()
  await ready()
  assert.equal(page.url(), changed)
  assert.equal(downloads, before)
  await versions().click()
  await page.getByText(/Couldn’t load other versions/).waitFor()
  await capture('versions-down')
  await versions().click()
  await versionMenu().waitFor({ state: 'hidden' })
  await ready()
  unavailable = false
  if (!folder) {
    // Apple IDs are discovery keys only. Resolve a new title with v2, then
    // download the chosen LRCLIB ID and preserve the choice across a switch.
    const apple = {
      trackId: 123456,
      trackName: '夏日測試曲',
      artistName: '新歌手',
      trackTimeMillis: 201400,
    }
    const recording = {
      id: 701,
      trackName: '夏日测试曲',
      artistName: '新歌手',
      duration: 201,
      hasSyncedLyrics: true,
    }
    let appleCalls = 0
    await page.route('https://itunes.apple.com/**', (r) => {
      const params = new URL(r.request().url()).searchParams
      if (params.get('term') !== '夏日测') return r.fallback()
      assert.equal(params.get('country'), 'tw')
      appleCalls++
      return r.fulfill({
        json: { results: [apple, { ...apple, trackId: 456789 }] },
      })
    })
    await page.route('https://lrclib.net/api/v2/search**', (r) => {
      assert.equal(
        new URL(r.request().url()).searchParams.get('q'),
        '夏日測試曲 新歌手',
      )
      return r.fulfill({
        json: [{ ...recording, id: 702, duration: 250 }, recording],
      })
    })
    await page.route('https://lrclib.net/api/get/701', (r) =>
      r.fulfill({
        json: { ...recording, syncedLyrics: song.syncedLyrics },
      }),
    )
    await page.route('https://lrclib.net/api/search**', (r) =>
      r.fulfill({
        json: [
          {
            ...recording,
            id: 702,
            albumName: 'Other',
            duration: 250,
            syncedLyrics: song.syncedLyrics,
          },
        ],
      }),
    )
    await page.goto(url + '?q=' + encodeURIComponent('夏日测'))
    await option.filter({ hasText: '夏日测试曲' }).waitFor()
    assert.equal(await page.getByRole('option').count(), 1)
    await option.click()
    await ready()
    assert.equal(page.url(), url + '?song=701')
    await versions().click()
    await otherVersion().getByText('+49s').waitFor()
    await otherVersion().click()
    await ready()
    assert.equal(page.url(), url + '?song=702')
    await page.goBack()
    await option.filter({ hasText: '夏日测试曲' }).click()
    await ready()
    assert.equal(page.url(), url + '?song=702')
    assert.equal(appleCalls, 1)
    await page.route('https://lrclib.net/api/v2/search**', (r) =>
      r.fulfill({ json: [] }),
    )
    await page.route('https://itunes.apple.com/**', (r) => {
      if (new URL(r.request().url()).searchParams.get('term') !== '無歌詞')
        return r.fallback()
      return r.fulfill({
        json: {
          results: [{ ...apple, trackId: 999999, trackName: '無歌詞測試' }],
        },
      })
    })
    await page.goto(url + '?q=' + encodeURIComponent('無歌詞'))
    await option.filter({ hasText: '无歌词测试' }).click()
    await page.getByText(/No lyrics found for/).waitFor()
    await button('← Back to results').click()
    await option.filter({ hasText: '无歌词测试' }).waitFor()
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
