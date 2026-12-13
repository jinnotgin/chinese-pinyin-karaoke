import sharp from 'sharp'
for (const n of [180, 192, 512])
  await sharp('public/icon.svg', { density: 512 })
    .resize(n)
    .flatten({ background: '#c5fb70' })
    .png()
    .toFile('public/icon-' + n + '.png')
