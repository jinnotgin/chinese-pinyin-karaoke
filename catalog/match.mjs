import { readFile, writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { Converter } from 'opencc-js/t2cn'
const cn = Converter({ from: 'tw', to: 'cn' })
const file = 'catalog/matches.json'
const data = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'))
for (const line of (await readFile('catalog/songs.txt', 'utf8'))
  .trim()
  .split('\n')) {
  const [name, alias, list] = line.split('|')
  for (const title of list.split(' ')) {
    const key = name + ' ' + title
    if (key in data) continue
    await delay(450)
    try {
      const r = await fetch(
        'https://lrclib.net/api/search?q=' +
          encodeURIComponent(title + ' ' + name),
        {
          signal: AbortSignal.timeout(9000),
          headers: {
            'User-Agent':
              'PinyinK/0.1 (https://github.com/jinnotgin/chinese-pinyin-karaoke)',
          },
        },
      )
      if (r.status === 429) throw Error('rate limited')
      if (!r.ok) continue
      const hit = (await r.json())
        .filter(
          (s) =>
            !s.instrumental &&
            s.duration > 0 &&
            s.syncedLyrics?.trim() &&
            cn(s.trackName) === title &&
            [name, alias].includes(cn(s.artistName)),
        )
        .sort(
          (a, b) =>
            Number(b.albumName !== title) - Number(a.albumName !== title),
        )[0]
      data[key] = hit ? [hit.id, Math.round(hit.duration)] : null
      await writeFile(file, JSON.stringify(data, null, 2) + '\n')
    } catch (e) {
      console.warn(key, e.message)
      if (e.message === 'rate limited') process.exit(1)
    }
  }
}
