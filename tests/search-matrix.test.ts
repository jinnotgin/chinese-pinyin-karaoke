import { expect, it, vi } from 'vitest'
import { compact, lookupCatalog, usable } from '../src/search'
import { searchLyrics } from '../src/versions'
import artists from '../catalog/artists.json'

vi.mock('../src/preferences', () => ({}))

const artist = '周杰倫'
const [artistId] = artists.find(([, name]) => name === artist)!
const title = '告白氣球'
const cases = [
  ['Full', title, artist],
  ['Partial', '告白气', '周杰'],
  ['Simplified', '告白气球', '周杰伦'],
  ['Pinyin', 'Gao Bai qi Qiu', 'Zhou Jie Lun'],
  ['Typo', 'Gao Bai qi Qiuu', 'Zhou Jie Lnu'],
].flatMap(([mode, song, singer]) => [
  { mode, kind: 'recording', query: song },
  { mode, kind: 'artist', query: singer },
])

it.each(cases)('catalogue $kind $mode ($query)', ({ kind, query }) => {
  const first = lookupCatalog(query)[0]
  expect(first?.artistName).toBe(artist)
  if (kind === 'recording') expect(first.trackName).toBe(title)
})

type Row = {
  id: string
  title: string
  'artist-credit': { artist: { id: string } }[]
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
async function musicBrainz(kind: string, query: string) {
  const term =
    kind === 'artist' ? '"' + query + '"' : 'recording:"' + query + '"'
  const params = new URLSearchParams({ query: term, limit: '12', fmt: 'json' })
  for (let attempt = 0; ; attempt++) {
    await wait(5000)
    const res = await fetch(
      'https://musicbrainz.org/ws/2/' + kind + '?' + params,
      {
        headers: { 'User-Agent': 'PinyinK/1.0 (https://pinyink.itsjin.com)' },
        signal: AbortSignal.timeout(10000),
      },
    )
    if (res.ok) {
      const rows: Row[] = (await res.json())[kind + 's']
      return rows.findIndex((row) =>
        kind === 'artist'
          ? row.id === artistId
          : compact(row.title) === compact(title) &&
            row['artist-credit'].some((c) => c.artist.id === artistId),
      )
    }
    if (attempt >= 2 || ![429, 503].includes(res.status))
      throw Error('HTTP ' + res.status)
    const retry = res.headers.get('Retry-After') ?? ''
    const delay = Number(retry) * 1000 || Date.parse(retry) - Date.now() || 0
    await wait(Math.max(10000 * 2 ** attempt, delay))
  }
}

// Live probes measure provider coverage. A miss is a result, an outage is not.
it.runIf(process.env.LIVE_SEARCH === '1')(
  'reports first matching rank in the first 12 results',
  async () => {
    const errors: string[] = []
    async function rank(provider: string, run: () => Promise<number>) {
      try {
        const index = await run()
        return index < 0 ? 'miss' : index + 1
      } catch (e) {
        errors.push(provider + ' ' + String(e))
        return String(e)
      }
    }
    for (const { mode, kind, query } of cases) {
      const mb = await rank('MusicBrainz', () => musicBrainz(kind, query))
      const lrc = await rank('LRCLIB', async () => {
        const rows = await searchLyrics(query, new AbortController().signal)
        return rows
          .filter(usable)
          .sort((a, b) => Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics))
          .slice(0, 12)
          .findIndex(
            (s) =>
              [compact(artist), 'jaychou', 'zhoujielun'].includes(
                compact(s.artistName),
              ) &&
              (kind === 'artist' ||
                [compact(title), 'gaobaiqiqiu'].includes(compact(s.trackName))),
          )
      })
      console.log(kind, mode, query, 'MusicBrainz', mb, 'LRCLIB', lrc)
    }
    expect(errors).toEqual([])
  },
  900000,
)
