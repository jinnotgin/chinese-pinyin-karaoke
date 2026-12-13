import { mkdir, writeFile, rename } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import artists from './artists.json' with { type: 'json' }
await mkdir('catalog/titles', { recursive: true })
async function load(path) {
  for (let attempt = 0; attempt < 5; attempt++) {
    await delay(1500 * 2 ** attempt)
    const r = await fetch('https://musicbrainz.org/ws/2/' + path, {
      headers: {
        'User-Agent':
          'PinyinK/0.1 (https://github.com/jinnotgin/chinese-pinyin-karaoke)',
      },
      signal: AbortSignal.timeout(20000),
    }).catch(() => null)
    if (r?.ok) return r.json()
    const retry = r?.headers.get('Retry-After')
    if (retry)
      await delay(
        Number(retry) * 1000 || Math.max(0, Date.parse(retry) - Date.now()),
      )
    if (r && r.status < 500 && r.status !== 429) throw Error(String(r.status))
  }
  throw Error('MusicBrainz unavailable')
}
let failed = false
for (const [id, name] of artists) {
  try {
    const tracks = []
    do {
      const data = await load(
        'recording?artist=' +
          id +
          '&limit=100&offset=' +
          tracks.length +
          '&fmt=json',
      )
      if (!data.recordings.length) throw Error('incomplete import')
      tracks.push(...data.recordings.map((r) => [r.id, r.title, r.length]))
      console.log(name, tracks.length, data['recording-count'])
      if (tracks.length >= data['recording-count']) break
    } while (tracks.length < 10000)
    if (tracks.length >= 10000) throw Error('unexpected catalogue size')
    const titles = new Map()
    for (const [, raw, length] of tracks) {
      const title = raw.trim()
      if (!/^[\p{Script=Han}]{1,22}$/u.test(title)) continue
      const lengths = titles.get(title) ?? new Set()
      if (length > 0) lengths.add(Math.round(length / 1000))
      titles.set(title, lengths)
    }
    if (!titles.size) throw Error('Empty import')
    const lines = [...titles.keys()]
      .sort()
      .map(
        (title) =>
          JSON.stringify(title) +
          ': ' +
          JSON.stringify([...titles.get(title)].sort((a, b) => a - b)),
      )
    const file = 'catalog/titles/' + id + '.json'
    await writeFile(file + '.tmp', '{\n' + lines.join(',\n') + '\n}\n')
    await rename(file + '.tmp', file)
  } catch (e) {
    console.error(name, e)
    failed = true
  }
}
if (failed) process.exitCode = 1
