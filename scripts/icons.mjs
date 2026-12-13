import sharp from 'sharp'
for (const n of [180, 192, 512])
  await sharp('public/icon.svg', { density: 512 })
    .resize(n)
    .flatten({ background: '#c5fb70' })
    .png()
    .toFile('public/icon-' + n + '.png')

const artwork = await sharp('public/icon.svg', { density: 288 })
  .resize(260)
  .png()
  .toBuffer()
const card = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs>
    <linearGradient id="plum" x2="1" y2="1">
      <stop stop-color="#38274f"/><stop offset="1" stop-color="#101014"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#plum)"/>
  <g stroke="#c5fb70" stroke-width="2" opacity=".11" fill="none">
    ${Array.from({ length: 12 }, (_, i) => `<circle cx="270" cy="315" r="${197 + i * 15}"/>`).join('')}
  </g>
  <g font-family="Arial, sans-serif">
    <text x="476" y="328" font-size="151" font-weight="bold" letter-spacing="-7" fill="white">Pinyin K</text>
    <text x="486" y="414" font-size="52" fill="#c5fb70">Mandarin karaoke</text>
  </g>
</svg>`
await sharp(Buffer.from(card))
  .composite([{ input: artwork, left: 140, top: 185 }])
  .png()
  .toFile('public/pinyin-k-vinyl.png')
