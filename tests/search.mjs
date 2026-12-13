import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
const server = await preview({
  preview: { port: 4184, strictPort: true, host: '127.0.0.1' },
})
let browser
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
  })
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(6500)
  const errors = [],
    mb = [],
    lyrics = []
  page.on('pageerror', (e) => errors.push(e.message))
  const song = {
    id: 887,
    trackName: '紅豆測試',
    artistName: 'Faye Wong',
    albumName: 'Sing and Play',
    duration: 240,
    syncedLyrics: '[00:00.00]女孩',
  }
  await page.route('https://lrclib.net/api/**', (route) => {
    lyrics.push(route.request().url())
    return route.fulfill({
      json: [
        {
          ...song,
          id: 888,
          artistName: 'Other',
          albumName: 'Other album',
          syncedLyrics: null,
          plainLyrics: '女孩',
        },
        song,
      ],
    })
  })
  await page.route('https://musicbrainz.org/ws/2/**', (route) => {
    const url = new URL(route.request().url())
    mb.push([url.pathname, Date.now()])
    if (url.pathname.endsWith('/artist'))
      return route.fulfill({
        json: {
          artists: [
            { id: 'a', name: '王菲', aliases: [{ name: 'Faye Wong' }] },
          ],
        },
      })
    if (url.pathname.endsWith('/recording'))
      return route.fulfill({
        json: {
          'recording-count': 1,
          recordings: [{ title: '紅豆測試', length: 240000 }],
        },
      })
    if (url.searchParams.get('query').includes('Other album'))
      return route.fulfill({ json: { count: 0, releases: [] } })
    return route.fulfill({
      json: {
        count: 1,
        releases: [
          {
            title: song.albumName,
            'artist-credit': [
              { name: song.artistName, artist: { id: 'a', name: '王菲' } },
            ],
            'release-group': { id: 'album' },
          },
        ],
      },
    })
  })
  await page.route('https://coverartarchive.org/**', (route) =>
    route.request().url().includes('/48ec5f95')
      ? route.fulfill({ status: 404 })
      : route.fulfill({
          path: 'public/icon-192.png',
          headers: { 'Access-Control-Allow-Origin': '*' },
        }),
  )
  const url = 'http://127.0.0.1:4184/'
  await page.goto(url)
  const field = page.getByRole('combobox')
  const first = page.getByRole('option').first()
  for (const [q, title] of [
    ['long juan Feng jay Chou', '龙卷风'],
    ['lonjuanfeng', '龙卷风'],
    ['Wu ding', '屋顶'],
    ['Jj Lin', '江南'],
  ]) {
    await field.fill(q)
    await first.filter({ hasText: title }).waitFor()
  }
  await first.locator('img:visible').waitFor()
  await page
    .locator('.track')
    .first()
    .locator('svg[viewBox="0 0 100 100"]:visible')
    .waitFor()
  assert.equal(lyrics.length + mb.length, 0)
  await field.fill('Faye Wong')
  await page.getByText('More results').click()
  await page.getByText('Find more artists').click()
  await page.getByText(/Add songs/).click()
  await page.getByText(/1 titles available/).waitFor()
  await page.goto(url + '?q=hongdouceshi')
  await page.getByRole('option').filter({ hasText: '红豆测试' }).last().click()
  assert.equal(mb.filter(([p]) => p.endsWith('/recording')).length, 1)
  await page.locator('.art img:visible').first().waitFor()
  assert.equal(new URL(page.url()).search, '?song=887')
  const count = lyrics.length
  await page.goBack()
  await page
    .getByRole('option')
    .filter({ hasText: 'Sing and Play' })
    .first()
    .waitFor()
  assert.equal(lyrics.length, count)
  await page.getByText(/More results/).click()
  await page
    .getByRole('option')
    .filter({ hasText: 'Sing and Play' })
    .first()
    .waitFor()
  assert.equal(lyrics.length, count + 1)
  await page.goto(url + '?recent')
  await page.locator('.track img:visible').waitFor()
  const cover = page.locator('.track img[src^="blob:"]:visible')
  const onlineSrc = await cover.getAttribute('src')
  await context.setOffline(true)
  await page.waitForFunction((src) => {
    const img = document.querySelector('.track img')
    return (
      img?.src.startsWith('blob:') && img.src !== src && img.naturalWidth > 0
    )
  }, onlineSrc)
  for (let i = 1; i < mb.length; i++) assert.ok(mb[i][1] - mb[i - 1][1] >= 1000)
  await context.setOffline(false)
  await page.goto(url + '?q=unknownartist')
  let attempts = 0
  await page.route('https://musicbrainz.org/ws/2/artist**', (route) => {
    attempts++
    return route.fulfill({ status: 429, headers: { 'Retry-After': '60' } })
  })
  await page.getByText('Find more artists').click()
  await page.getByText(/Artist search unavailable/).waitFor()
  await page.getByText('Retry artist search').click()
  await page.getByText(/Artist search unavailable/).waitFor()
  assert.equal(attempts, 1)
  assert.deepEqual(errors, [])
  console.log(
    'Passed fuzzy queries, discovery, cached versions, direct fallback, throttling and covers',
  )
} finally {
  await browser?.close()
  await server.close()
}
