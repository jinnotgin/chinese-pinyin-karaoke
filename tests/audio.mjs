import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'
const rate = 48000
function wav(start, seconds) {
  const bytes = seconds * rate * 2
  const b = Buffer.alloc(44 + bytes)
  b.write('RIFF')
  b.writeUInt32LE(bytes + 36, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(bytes, 40)
  for (let i = 0; i < seconds * rate; i++) {
    const t = start + i / rate
    const note = Math.floor(t * 6)
    const hz = 310 + Math.sin(note * 17) * 140 + Math.cos(note * 4) * 100
    const x = 2 * Math.PI * hz * t
    b.writeInt16LE(
      Math.round(
        11000 * Math.sin(x) + 7000 * Math.sin(x * 2) + 4000 * Math.sin(x * 3),
      ),
      44 + 2 * i,
    )
  }
  return b
}

const server = await preview({
  preview: { host: '127.0.0.1', port: 4184, strictPort: true },
})
let browser
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
  })
  const page = await browser.newPage()
  // Supply a synthetic stream without requesting hardware or microphone access.
  await page.addInitScript((base64) => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext()
      const samples = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const src = ctx.createBufferSource()
      src.buffer = await ctx.decodeAudioData(samples.buffer)
      const destination = ctx.createMediaStreamDestination()
      src.connect(destination)
      await ctx.resume()
      src.start()
      return destination.stream
    }
  }, wav(9, 9).toString('base64'))
  await page.goto('http://127.0.0.1:4184/?song=0')
  await page.getByRole('button', { name: 'Find my line' }).click()
  await page
    .locator('input[type=file]')
    .setInputFiles({
      name: 'source.wav',
      mimeType: 'audio/wav',
      buffer: wav(0, 30),
    })
  await page.getByText('Listen & sync').click()
  await page
    .getByText('Listening for 6 seconds…')
    .waitFor({ timeout: 5000 })
    .catch(async () => {
      throw Error(await page.locator('dialog[open]').innerText())
    })
  await page
    .locator('dialog[open]')
    .waitFor({ state: 'hidden', timeout: 10000 })
    .catch(async () => {
      throw Error(await page.locator('dialog[open]').innerText())
    })
  const position = Number(await page.getByLabel('Song position').inputValue())
  assert.ok(Math.abs(position - 15) < 1, 'Actual position ' + position)
  console.log(
    'Synthetic microphone matched at',
    position,
    'seconds, expected about 15',
  )
} finally {
  await browser?.close()
  await server.close()
}
