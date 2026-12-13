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
    artistName: '測試歌手',
    duration: 45,
    syncedLyrics: '[00:00.00]女孩\n[00:00.60]音樂\n[00:09.00]我把钱还给你',
  }
  await page.route('https://lrclib.net/api/**', (route) =>
    route.fulfill({
      json: route.request().url().includes('search?') ? [song] : song,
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
  await page.goto('http://127.0.0.1:4183/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.getByText('最长的电影', { exact: false }).waitFor()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('heading', { name: 'Settings' }).waitFor()
  assert.equal(new URL(page.url()).search, '?settings')
  const script = page.getByRole('combobox', { name: 'Characters' })
  assert.equal(await script.inputValue(), 'cn')
  await script.selectOption('tw')
  await page.getByRole('button', { name: 'Go back' }).click()
  await page.getByText('最長的電影', { exact: false }).waitFor()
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
  await page.getByText('nǚ', { exact: true }).waitFor()
  await page.getByLabel('Favourite').click()
  await page.getByLabel('Start sync').click()
  await page.locator('.active').getByText('乐').waitFor()
  await page.getByLabel('Pause sync').click()
  await page.getByRole('button', { name: 'Settings' }).click()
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
  await context.setOffline(true)
  await page.reload()
  await page.getByText('nu', { exact: true }).waitFor()
  await page.getByText('huan', { exact: true }).waitFor()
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
  await page.locator('.lyrics button').last().click()
  await page.locator('.lyrics .active').getByText('钱').waitFor()
  await page.getByLabel('Pause sync').click()
  await page.getByLabel('Go back').click()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await page.getByText('Favourites', { exact: true }).click()
  await page.getByText('Test track').click()
  await page.getByText('nu', { exact: true }).waitFor()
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
  assert.deepEqual(errors, [])
  console.log(
    'Passed search, playback, settings, offline reload, full dictionary and favourites',
  )
} finally {
  await browser?.close()
  await server.close()
}
