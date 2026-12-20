import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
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
    hasTouch: true,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const song = {
    id: 12486578, // Known release group for the offline artwork check.
    trackName: 'Test track',
    artistName: '測試歌手',
    duration: 45,
    syncedLyrics:
      '[00:00.00]女孩！ oh\n[00:00.60]音樂 yeah\n[00:05.00]曾经有那一刻 回头竟然认不得\n[00:07.00]的地方和那些 走过的 yeah\n[00:08.00]曾经有那一刻回头竟然认不得\n[00:09.00]我把钱还给你',
  }
  let downloads = 0
  await page.route('https://coverartarchive.org/**', (route) => {
    if (!route.request().url().includes('/277e7c44')) return route.abort()
    downloads++
    return route.fulfill({
      path: 'public/icon-192.png',
      headers: { 'Access-Control-Allow-Origin': '*' },
    })
  })
  await page.route('https://itunes.apple.com/**', (r) =>
    r.fulfill({ json: { results: [] } }),
  )
  await page.route('https://lrclib.net/api/**', (route) =>
    route.fulfill({
      json: route.request().url().includes('search?')
        ? [{ ...song, syncedLyrics: null, hasSyncedLyrics: true }]
        : song,
    }),
  )
  await page.addInitScript(
    () =>
      !localStorage.getItem('display') &&
      localStorage.setItem(
        'display',
        JSON.stringify({
          script: 'char',
          mode: 'marks',
          size: 28,
          layout: 'both',
        }),
      ),
  )
  const launch = Promise.withResolvers()
  await page.route(
    '**/assets/index-*.js',
    async (route) => {
      await launch.promise
      await route.continue()
    },
    { times: 1 },
  )
  const fetchLyrics = Promise.withResolvers()
  await page.route('**/api/get/*', async (route) => {
    await fetchLyrics.promise
    await route.fallback()
  })
  await page.goto('http://127.0.0.1:4183/?song=888', { waitUntil: 'commit' })
  const splash = page.getByRole('status', { name: 'Loading Pinyin K' })
  await splash.waitFor()
  launch.resolve()
  await splash.waitFor({ state: 'detached' })
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.locator('.lyrics.skeleton').waitFor()
  await page.locator('.head .placeholder').waitFor()
  await page.getByRole('button', { name: 'Go back' }).click()
  const picks = page.getByRole('region', { name: 'Karaoke picks' })
  await picks.getByText('屋顶').waitFor()
  assert.equal(await picks.locator('.entry').count(), 5)
  assert.equal(
    await page.evaluate(() => localStorage.getItem('resume:888')),
    null,
  )
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('heading', { name: 'Settings' }).waitFor()
  assert.equal(new URL(page.url()).search, '?settings')
  const script = page.getByRole('combobox', { name: 'Characters' })
  assert.equal(await script.inputValue(), 'cn')
  await script.selectOption('tw')
  await page.getByRole('button', { name: 'Go back' }).click()
  await page.getByText('最長的電影', { exact: false }).waitFor()
  const footer = page.locator('footer')
  for (const [name, url] of [
    ['LRCLIB', 'https://lrclib.net/'],
    ['MusicBrainz', 'https://musicbrainz.org/'],
  ]) {
    const link = footer.getByRole('link', { name, exact: true })
    assert.equal(await link.getAttribute('href'), url)
    assert.equal(await link.getAttribute('target'), '_blank')
  }
  await footer
    .getByText('Made by Jin · © ' + new Date().getFullYear(), { exact: false })
    .waitFor()
  assert.equal(
    await footer.getByRole('link', { name: 'Jin' }).getAttribute('href'),
    'https://jinn.me',
  )
  assert.match(await footer.locator('.version').innerText(), /^[0-9a-f]{7}$/)
  assert.equal(
    await footer.locator('.version').getAttribute('href'),
    'https://github.com/jinnotgin/chinese-pinyin-karaoke',
  )
  await page.getByRole('button', { name: 'Settings' }).click()
  await script.selectOption('cn')
  await page.getByRole('button', { name: 'Go back' }).click()
  const input = page.getByRole('combobox', { name: 'Song or artist' })
  await input.focus()
  await input.dispatchEvent('compositionstart')
  await input.evaluate((el) => {
    el.value = 'zu'
    el.dispatchEvent(
      new InputEvent('input', { bubbles: true, isComposing: true }),
    )
  })
  await page.waitForTimeout(360)
  assert.equal(await input.getAttribute('aria-expanded'), 'false')
  await input.evaluate((el) => {
    el.value = '最长'
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
  })
  await page.getByRole('option', { name: /最长的电影/ }).waitFor()
  await input.press('Escape')
  await input.fill('Test track')
  await page.getByRole('option', { name: /测试歌手/ }).waitFor()
  assert.equal(new URL(page.url()).search, '')
  await input.press('ArrowDown')
  await input.press('Enter')
  await page.getByText('Loading lyrics…').waitFor()
  await page.locator('.head').getByText('Test track').waitFor()
  await page.locator('.deck[inert]').waitFor()
  const skeleton = await page.locator('.lyrics.skeleton').elementHandle()
  fetchLyrics.resolve()
  await page.locator('.deck:not([inert])').waitFor()
  assert.equal(await page.locator('.shell').count(), 0)
  assert.ok(
    await skeleton.evaluate(
      (el) => el.isConnected || !!document.querySelector('.lyrics button'),
    ),
  )
  await page.getByText('nǚ', { exact: true }).waitFor()
  async function checkAlignment() {
    const line = page.locator('.lyrics button').first()
    const topOf = (text) =>
      line
        .getByText(text, { exact: true })
        .evaluate((el) => el.getBoundingClientRect().top)
    const han = await topOf('孩')
    for (const text of ['！', 'oh']) {
      assert.ok(Math.abs((await topOf(text)) - han) < 1, text)
    }
  }
  await checkAlignment()
  const spaced = page.locator('.lyrics button').nth(2)
  const row = (char) =>
    spaced.getByText(char, { exact: true }).evaluate((el) => el.offsetTop)
  assert.ok((await row('回')) > (await row('刻')))
  assert.equal(await row('回'), await row('得'))
  const yeah = page
    .locator('.lyrics button')
    .nth(3)
    .getByText('yeah', { exact: true })
  assert.equal(
    await yeah.evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getClientRects().length
    }),
    1,
  )
  const unspaced = page.locator('.lyrics button').nth(4)
  assert.ok(await unspaced.evaluate((el) => el.scrollWidth <= el.clientWidth))
  const first = await unspaced.getByText('曾').boundingBox()
  const last = await unspaced.getByText('得').boundingBox()
  assert.ok(last.y > first.y)
  await page.getByText('Pinyin K shows lyrics only').waitFor()
  const syncTip = page.getByRole('button', { name: 'Dismiss sync tip' })
  const lyricsHeight = () =>
    page.locator('.lyrics').evaluate((el) => el.clientHeight)
  await page.locator('.lyrics').dispatchEvent('touchmove')
  const follow = page.getByRole('button', { name: 'Follow lyrics' })
  await follow.waitFor()
  assert.ok(await syncTip.isVisible())
  await follow.click()
  const initialHeight = await lyricsHeight()
  await syncTip.click()
  assert.ok((await lyricsHeight()) > initialHeight)
  const heart = page.getByLabel('Favourite', { exact: true })
  const color = () => heart.evaluate((el) => getComputedStyle(el).color)
  const unselected = await color()
  await heart.tap()
  await heart.tap()
  assert.equal(await color(), unselected)
  await heart.tap()
  const position = page.getByRole('slider', { name: 'Song position' })
  const lead = page.getByRole('combobox', { name: 'Show lyrics early' })
  await position.fill('4.5')
  await page.locator('.active').getByText('曾').waitFor()
  assert.equal(await position.inputValue(), '4.5')
  await page.getByRole('button', { name: 'Settings' }).click()
  assert.equal(await lead.inputValue(), '0.5')
  await page.getByRole('button', { name: 'Show player tip again' }).click()
  await lead.selectOption('0')
  await page.getByRole('button', { name: 'Go back' }).click()
  await page.locator('.active').getByText('乐').waitFor()
  assert.equal(await position.inputValue(), '4.5')
  await page.getByRole('button', { name: 'Restart' }).click()
  await syncTip.waitFor()
  await page.getByLabel('Start sync').click()
  await page.locator('.active').getByText('乐').waitFor()
  assert.ok(await syncTip.isVisible())
  await page.getByLabel('Pause sync').click()
  await syncTip.click()
  assert.equal(await syncTip.count(), 0)
  await page.getByRole('button', { name: 'Settings' }).click()
  await lead.selectOption('0.8')
  await page.getByRole('button', { name: 'Show player tip again' }).click()
  await page.getByText('Player tip is on.').waitFor()
  await page
    .getByRole('combobox', { name: 'Pronunciation' })
    .selectOption('keyboard')
  const location = page.getByRole('radiogroup', { name: 'Pinyin location' })
  const top = location.getByRole('radio', { name: 'Top' })
  const bottom = location.getByRole('radio', { name: 'Bottom' })
  assert.ok(await top.isChecked())
  await bottom.check()
  const pinyinBelow = (el) =>
    el.getBoundingClientRect().top >
    el.nextElementSibling.getBoundingClientRect().top
  assert.ok(await page.locator('.sample b').first().evaluate(pinyinBelow))
  await top.check()
  assert.equal(
    await page.locator('.sample b').first().evaluate(pinyinBelow),
    false,
  )
  await bottom.check()
  await page.getByText('Cobalt & lemon').click()
  const highlight = page.getByLabel('Highlight')
  await highlight.fill('#142e79')
  await page.getByText(/Choose a brighter/).waitFor()
  await highlight.fill('#ffff66')
  await page.getByRole('button', { name: 'Go back' }).click()
  await page.locator('.active').getByText('乐').waitFor()
  await syncTip.waitFor()
  const artwork = page.locator('.head img[src^="blob:"]:visible')
  await artwork.waitFor()
  await context.setOffline(true)
  await page.reload()
  await artwork.waitFor()
  assert.equal(downloads, 1)
  const savedCover = await artwork.evaluate(async (img) => {
    const blob = await (await fetch(img.src)).blob()
    return { type: blob.type, size: blob.size }
  })
  assert.equal(savedCover.type, 'image/webp')
  assert.ok(savedCover.size < statSync('public/icon-192.png').size)
  await page.getByText('nu', { exact: true }).waitFor()
  await page.getByText('huan', { exact: true }).waitFor()
  await checkAlignment()
  await syncTip.waitFor()
  const active = page.locator('.lyrics .active')
  assert.ok(await active.locator('b').first().evaluate(pinyinBelow))
  assert.deepEqual(
    await active.evaluate((el) => [
      getComputedStyle(el).color,
      getComputedStyle(el.querySelector('span > span')).fontWeight,
      getComputedStyle(el.querySelector('b')).fontWeight,
    ]),
    ['rgb(255, 255, 102)', '400', '600'],
  )
  await position.fill('4.2')
  await active.getByText('曾').waitFor()
  await position.fill('0')
  await page.getByRole('button', { name: '+0.5s' }).click()
  assert.equal(await position.inputValue(), '0.5')
  await active.getByText('乐').waitFor()
  await page.locator('.lyrics button').last().click()
  await page.locator('.lyrics .active').getByText('钱').waitFor()
  assert.ok(await syncTip.isVisible())
  await page.getByLabel('Pause sync').click()
  await syncTip.click()
  assert.equal(await syncTip.count(), 0)
  await page.getByLabel('Go back').click()
  await page
    .getByText('Sing along to Mandarin songs with pinyin lyrics.')
    .waitFor()
  const recent = page.getByRole('region', { name: 'Recent' })
  await recent.getByText('Test track').waitFor()
  await page.getByRole('button', { name: 'Favourites', exact: true }).click()
  await page.getByRole('heading', { name: 'Favourites' }).waitFor()
  const rowHeart = page.getByRole('button', { name: 'Favourite Test track' })
  const filter = page.getByRole('searchbox', { name: /Filter favourites/ })
  await filter.fill('nothing matches')
  await page.getByText('No favourites match this filter.').waitFor()
  await filter.fill('ce shi ge shou')
  await rowHeart.click()
  assert.equal(await rowHeart.getAttribute('aria-pressed'), 'false')
  await page.getByLabel('Clear favourites filter').click()
  await rowHeart.click()
  assert.equal(await rowHeart.getAttribute('aria-pressed'), 'true')
  await rowHeart.click()
  await page.getByRole('button', { name: 'Back to Home' }).click()
  await recent.getByText('Test track').waitFor()
  await page.getByRole('button', { name: 'Favourites', exact: true }).click()
  await page.getByRole('heading', { name: 'Favourites' }).waitFor()
  await page.getByText(/Tap the heart/).waitFor()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await recent.getByRole('button', { name: 'Favourite Test track' }).click()
  await recent.getByRole('button', { name: 'See all' }).click()
  await page.getByRole('heading', { name: 'Recent' }).waitFor()
  assert.equal(new URL(page.url()).search, '?recent')
  // Simulate a library saved by the previous version.
  await page.evaluate((id) => {
    localStorage.setItem('favorites', JSON.stringify([id]))
    localStorage.removeItem('favoriteSongs')
  }, song.id)
  await page.reload()
  page.on('dialog', (dialog) => {
    errors.push(dialog.message())
    return dialog.dismiss()
  })
  await page
    .getByRole('button', { name: 'Remove Test track from Recent' })
    .click()
  await recent.getByText('Songs you open will appear here.').waitFor()
  await page.reload()
  await recent.getByText('Songs you open will appear here.').waitFor()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByRole('button', { name: 'Favourites', exact: true }).click()
  await rowHeart.click()
  await rowHeart.click()
  await page.reload()
  await page.getByText('Test track').click()
  await page.getByText('nu', { exact: true }).waitFor()
  assert.equal(await syncTip.count(), 0)
  // Hold processing open, then simulate a worker failure.
  await page.addInitScript(() => {
    window.Worker = class {
      postMessage() {
        window.failPinyin = () => this.onerror()
      }
      terminate() {}
    }
  })
  await page.reload()
  await page.locator('.lyrics.skeleton').waitFor()
  assert.equal(await page.locator('.lyrics button').count(), 0)
  await page.evaluate(() => window.failPinyin())
  await page
    .getByRole('status')
    .filter({ hasText: 'Pinyin unavailable' })
    .waitFor()
  await page.locator('.lyrics button').last().click()
  await page.locator('.lyrics .active').getByText('我把钱还给你').waitFor()
  assert.ok(await page.getByLabel('Edit pronunciation').isDisabled())
  await page.evaluate(() => {
    const [song] = JSON.parse(localStorage.getItem('recent'))
    const older = [1, 2, 3, 4, 5, 6].map((id) => ({
      ...song,
      id,
      trackName: 'Older ' + id,
    }))
    localStorage.setItem('recent', JSON.stringify([song, ...older]))
  })
  await context.setOffline(false)
  await page.goto('http://127.0.0.1:4183/')
  await recent.getByText('Test track').waitFor()
  assert.equal(await picks.count(), 0)
  assert.equal(await recent.locator('.entry').count(), 6)
  assert.equal(await recent.getByText('Older 6').count(), 0)
  await recent.getByRole('button', { name: 'See all' }).click()
  await recent.getByText('Older 6').waitFor()
  assert.equal(await recent.locator('.entry').count(), 7)
  await page.getByRole('button', { name: 'Back to Home' }).click()
  await recent.getByRole('button', { name: 'See all' }).waitFor()
  assert.equal(new URL(page.url()).search, '')
  await page.getByRole('button', { name: 'Favourites', exact: true }).click()
  await page.getByText('Test track').waitFor()
  assert.equal(await page.locator('.entry').count(), 1)
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await recent.getByRole('button', { name: 'See all' }).click()
  await rowHeart.click()
  await page
    .getByRole('button', { name: 'Remove Test track from Recent' })
    .click()
  assert.equal(
    await page.evaluate(
      (id) => JSON.parse(localStorage.getItem('corrections:' + id)),
      song.id,
    ),
    null,
  )
  await page.evaluate(() => localStorage.setItem('resume:1', '25'))
  await page.getByRole('button', { name: 'Favourite Older 1' }).click()
  await page.getByRole('button', { name: 'Remove Older 1 from Recent' }).click()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByRole('button', { name: 'Favourites', exact: true }).click()
  await page.getByRole('button', { name: 'Favourite Older 1' }).click()
  const resume = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('resume:1')))
  assert.equal(await resume(), 25)
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  assert.equal(await resume(), null)
  assert.deepEqual(errors, [])
  console.log(
    'Passed search, playback, settings, offline reload, full dictionary and favourites',
  )
} finally {
  await browser?.close()
  await server.close()
}
