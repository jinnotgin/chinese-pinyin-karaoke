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
    covers = [],
    mb = []
  page.on('pageerror', (e) => errors.push(e.message))
  const song = {
    id: 887,
    trackName: '紅豆測試',
    artistName: 'Faye Wong',
    albumName: 'Sing and Play',
    duration: 240,
    syncedLyrics: '[00:00.00]女孩',
  }
  const delayed = Promise.withResolvers()
  await page.route('https://itunes.apple.com/**', (r) =>
    r.fulfill({ json: { results: [] } }),
  )
  await page.route('https://lrclib.net/api/**', async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q')
    if (q === '告白气') await delayed.promise
    if (q === 'unknownartist') return route.fulfill({ json: [] })
    if (q === 'lonjuanfeng') return route.fulfill({ status: 503 })
    return route.fulfill({
      json: [
        song,
        { ...song, id: 889, trackName: '红豆测试' },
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
    mb.push(url.pathname)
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
  await page.route('https://coverartarchive.org/**', (route) => {
    covers.push(route.request().url())
    return route.fulfill({
      path: 'public/icon-192.png',
      headers: { 'Access-Control-Allow-Origin': '*' },
    })
  })
  const url = 'http://127.0.0.1:4184/'
  await page.goto(url)
  const field = page.getByRole('combobox')
  const first = page.getByRole('option').first()
  for (const [q, title] of [
    ['Fish Leong 給未來的自己', '给未来的自己'],
    ['david tao hei se liu ding', '黑色柳丁'],
    ['long juan Feng jay Chou', '龙卷风'],
    ['lonjuanfeng', '龙卷风'],
    ['Wu ding', '屋顶'],
    ['Charlene Choi 小酒窝', '林俊杰、蔡卓妍'],
    ['Jolin Tsai 今天你要嫁给我', '陶喆、蔡依林'],
    ['大颖 在加纳共和国离婚', '菲道尔、大颖'],
    ['Jj Lin', '江南'],
  ]) {
    await field.fill(q)
    await first.filter({ hasText: title }).waitFor()
  }
  await page.getByRole('link', { name: 'Cover Art Archive' }).waitFor()
  const options = page.getByRole('option')
  const pending = page.waitForRequest(
    (r) => new URL(r.url()).searchParams.get('q') === '告白气',
  )
  await field.fill('告白气')
  await pending
  await first.filter({ hasText: '告白气球' }).waitFor()
  const skeleton = page.getByRole('status', { name: 'Loading results' })
  await skeleton.waitFor()
  assert.equal((await skeleton.innerText()).trim(), '')
  assert.equal(await skeleton.locator('span:visible').count(), 3)
  await field.press('ArrowDown')
  assert.equal(await first.getAttribute('aria-selected'), 'true')
  const localCount = await options.count()
  delayed.resolve()
  await options.filter({ hasText: 'Faye Wong' }).waitFor()
  await skeleton.waitFor({ state: 'detached' })
  assert.equal(await first.getAttribute('aria-selected'), 'true')
  assert.equal(await options.count(), localCount + 2)
  assert.equal(await options.filter({ hasText: /Synced|Plain/ }).count(), 0)
  assert.equal(await options.filter({ hasText: '4:00' }).count(), 2)
  assert.match(await first.innerText(), /告白气球/)
  assert.equal(await options.filter({ hasText: 'Sing and Play' }).count(), 0)
  assert.equal(
    await page.getByText(/More results|Find more artists/).count(),
    0,
  )
  await page.waitForTimeout(550)
  assert.equal(mb.length + covers.length, 0)
  await options.filter({ hasText: 'Faye Wong' }).click()
  await page.locator('.head .art img:visible').waitFor()
  assert.equal(new URL(page.url()).search, '?song=887')
  assert.deepEqual(mb, ['/ws/2/release'])
  assert.equal(covers.length, 1)
  await page.goBack()
  await first.filter({ hasText: '告白气球' }).waitFor()
  await options
    .filter({ hasText: 'Faye Wong' })
    .locator('img:visible')
    .waitFor()
  assert.equal(covers.length, 1)
  const failed = page.waitForResponse((r) => r.status() === 503)
  await field.fill('lonjuanfeng')
  await failed
  await skeleton.waitFor({ state: 'detached' })
  await first.filter({ hasText: '龙卷风' }).waitFor()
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
  await context.setOffline(false)
  // Titles imported by the retired artist search remain usable across upgrades.
  await page.evaluate(async () => {
    const { promise, resolve, reject } = Promise.withResolvers()
    const request = indexedDB.open('pinyin-k-metadata')
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('artists', 'readwrite')
      tx.objectStore('artists').put(
        {
          id: 'old',
          name: '測試歌手',
          aliases: [],
          titles: { 星光測試: [200] },
          offset: 1,
          total: 1,
        },
        'old',
      )
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onabort = () => reject(tx.error)
    }
    request.onerror = () => reject(request.error)
    await promise
  })
  await page.goto(url + '?q=xingguangceshi')
  await first.filter({ hasText: '星光测试' }).waitFor()
  // The old local key should select a saved version even with a translated title.
  await page.evaluate(() => {
    const catalogKey = 'local:田馥甄:小幸运'
    localStorage.setItem(
      'catalogChoices',
      JSON.stringify({ [catalogKey]: 900 }),
    )
    localStorage.setItem(
      'recent',
      JSON.stringify([
        {
          id: 900,
          trackName: 'A Little Happiness',
          artistName: 'Hebe Tien',
          catalogKey,
          duration: 266,
        },
      ]),
    )
  })
  await page.goto(url + '?q=xiaoxingyun')
  await first.filter({ hasText: 'A Little Happiness' }).waitFor()
  await page.goto(url + '?q=unknownartist')
  await page.getByText(/No matches/).waitFor()
  assert.equal(mb.length, 1)
  assert.equal(covers.length, 1)
  assert.deepEqual(errors, [])
  console.log(
    'Passed local-first search, merged results, provider failure, player-only artwork and offline covers',
  )
} finally {
  await browser?.close()
  await server.close()
}
