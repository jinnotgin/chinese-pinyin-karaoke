import { mkdir, writeFile, rename } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import artists from './artists.json' with { type: 'json' }
// A targeted refresh avoids re-downloading every other artist's recordings.
const requested = process.argv.slice(2)
const selected = artists.filter(
  (row) => !requested.length || requested.some((name) => row.includes(name)),
)
for (const name of requested) {
  if (!selected.some((row) => row.includes(name)))
    throw Error('Unknown catalogue artist: ' + name)
}
await mkdir('catalog/titles', { recursive: true })
async function load(path) {
  for (let attempt = 0; attempt < 5; attempt++) {
    await delay(5000 * 2 ** attempt)
    const r = await fetch('https://musicbrainz.org/ws/2/' + path, {
      headers: {
        'User-Agent':
          'PinyinK/0.1 (https://github.com/jinnotgin/chinese-pinyin-karaoke)',
      },
      signal: AbortSignal.timeout(20000),
    }).catch(() => null)
    if (r?.ok) return r.json()
    const retry = r?.headers.get('Retry-After')
    if (retry) {
      const ms = Number(retry) * 1000 || Date.parse(retry) - Date.now()
      if (ms > 0) await delay(ms)
    }
    if (r && r.status < 500 && r.status !== 429) throw Error(String(r.status))
  }
  throw Error('MusicBrainz unavailable')
}
let failed = false
for (const [id, name] of selected) {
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
      const title = raw.trim().normalize('NFKC')
      // Releases can include promotional footage and making-of documentaries.
      if (/花絮|專輯錄音紀實|专辑录音纪实|廣播電台$|广播电台$/.test(title))
        continue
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
