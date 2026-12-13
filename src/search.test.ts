import { expect, it } from 'vitest'
import {
  starter,
  titleFor,
  compact,
  matchesSaved,
  lookupCatalog,
  discoveredTitles,
  rankVersions,
} from './search'
import artists from '../catalog/artists.json'
import { coverEvictions, matchGroup } from './musicbrainz'

it.each([
  'long juan Feng jay Chou',
  'lonjuanfeng',
  'lóng juǎn fēng',
  'long2juan3feng1',
  'Jay Chou ljf',
  '龍捲風',
  '龙卷风',
  'ljf',
  'longjaunfeng',
])('finds Tornado for %s', (q) => {
  expect(lookupCatalog(q)[0]?.known?.id).toBe(10662462)
})
it('uses known duets and stage names', () => {
  expect(lookupCatalog('Wu ding')[0].known?.id).toBe(35821409)
  expect(lookupCatalog('Jj Lin')[0].known?.id).toBe(32247725)
  expect(lookupCatalog('Jj Lin').length).toBeGreaterThan(100)
  expect(lookupCatalog('G.E.M. 泡沫')[0].known?.id).toBe(28365641)
  expect(lookupCatalog('xyzunknown')).toEqual([])
})
it.each([
  ['Gary Cao 掌纹', 'Gary Chaw', '掌紋'],
  ['Bei pan', 'Gary Chaw', '背叛'],
  ['Faye Wong 天空', 'Faye Wong', '天空'],
  ['梁静茹 燕尾蝶', 'Fish Leong', '燕尾蝶'],
  ['Stefanie Sun 眼泪成诗', 'Stefanie Sun', '眼淚成詩'],
  ['黑色柳丁', 'David Tao', '黑色柳丁'],
  ['tian fu zhen bu zui bu hui', 'Hebe Tien', '不醉不会'],
  ['Yoga Lin 神秘嘉宾', 'Yoga Lin', '神秘嘉賓'],
  ['ji mo de ji jei', 'David Tao', '寂寞的季节'],
])('finds imported songs for %s', (query, artist, title) => {
  const first = lookupCatalog(query)[0]
  expect(first?.aliases).toContain(compact(artist))
  expect(compact(first.trackName)).toBe(compact(title))
})

it('keeps saved choices when an artist gains a snapshot', () => {
  const row = titleFor({
    catalogKey: 'local:田馥甄:小幸运',
    id: 987654321,
    trackName: 'A Little Happiness',
    artistName: 'Hebe Tien',
    duration: 266,
  })
  expect(row.known?.id).toBe(35326194)
  expect(row.aliases).toContain('hebetien')
})

it('ships a nonempty snapshot for every registered MusicBrainz artist', () => {
  const files = import.meta.glob<Record<string, number[]>>(
    '../catalog/titles/*.json',
    { eager: true, import: 'default' },
  )
  expect(new Set(artists.map(([id]) => id)).size).toBe(artists.length)
  expect(new Set(artists.map(([, name]) => compact(name))).size).toBe(
    artists.length,
  )
  for (const [id, name] of artists) {
    const titles = files['../catalog/titles/' + id + '.json']
    expect(titles, name).toBeDefined()
    expect(Object.keys(titles).length, name).toBeGreaterThan(0)
    expect(
      starter.some((row) => row.key.startsWith(id + ':')),
      name,
    ).toBe(true)
  }
})

it('ranks discoveries by artist, title, length and timing', () => {
  const extra = discoveredTitles({
    id: 'a',
    name: '王菲',
    aliases: ['Faye Wong'],
    titles: { 紅豆: [240], 红豆: [242] },
    offset: 2,
    total: 2,
  })
  const title = extra[0]
  expect(title.lengths).toEqual([240, 242])
  const song = {
    id: 1,
    trackName: '红豆',
    artistName: 'Faye Wong',
    duration: 241,
    syncedLyrics: 'line',
  }
  expect(
    rankVersions(title, [
      { ...song, id: 2, artistName: 'Other' },
      { ...song, id: 3, duration: 300 },
      { ...song, id: 4, syncedLyrics: '' },
      song,
    ])[0],
  ).toEqual(song)
})
it('requires a single release group matching both artist and album', () => {
  const release = {
    title: '紅豆',
    'artist-credit': [
      {
        name: '王菲',
        artist: { name: '王菲', id: 'a', aliases: [{ name: 'Faye Wong' }] },
      },
    ],
    'release-group': { id: 'b' },
  }
  expect(matchGroup([release, release], 'Faye Wong', '红豆')).toBe('b')
  expect(
    matchGroup(
      [release, { ...release, 'release-group': { id: 'c' } }],
      '王菲',
      '紅豆',
    ),
  ).toBeNull()
  expect(matchGroup([release], 'Other', '紅豆')).toBeNull()
  expect(matchGroup([release], '王菲', '紅豆 Live')).toBeNull()
})

it('finds curated songs with stage names and prefers synced matches', () => {
  expect(lookupCatalog('feng jay chou')[0].known?.id).toBe(15862879)
  expect(lookupCatalog('hong dou Faye Wong')[0].known?.trackName).toBe('红豆')
  const title = lookupCatalog('feng jay chou')[0]
  const song = {
    id: 1,
    trackName: '枫',
    artistName: '周杰伦',
    duration: 277,
    syncedLyrics: 'timed',
  }
  expect(
    rankVersions(title, [
      { ...song, id: 2, artistName: 'Other' },
      { ...song, id: 3, instrumental: true },
      { ...song, id: 4, syncedLyrics: ' ' },
      { ...song, id: 5, plainLyrics: 'plain', syncedLyrics: '' },
      song,
    ]).map((s) => s.id),
  ).toEqual([1, 5, 2])
})

it('ships unique song keys and usable recording links', () => {
  const links = starter.filter((row) => row.known)
  expect(new Set(starter.map((t) => t.key)).size).toBe(starter.length)
  expect(new Set(starter.map((t) => t.artistName)).size).toBeGreaterThanOrEqual(
    200,
  )
  expect(links.length).toBeGreaterThan(300)
  expect(
    links.every((row) => row.known!.duration > 0 && row.known!.id > 0),
  ).toBe(true)
})

it('evicts non-favourites first and only displaces favourites for another favourite', () => {
  const entries = [
    { group: 'saved', size: 5, lastAccessed: 1 },
    { group: 'recent', size: 4, lastAccessed: 3 },
    { group: 'older', size: 3, lastAccessed: 2 },
  ]
  const favorites = new Set(['saved', 'new favorite'])
  expect(coverEvictions([...entries], favorites, 'search', 3)).toEqual([
    'older',
  ])
  expect(coverEvictions([...entries], favorites, 'search', 8)).toBeNull()
  expect(coverEvictions([...entries], favorites, 'new favorite', 8)).toEqual([
    'older',
    'recent',
    'saved',
  ])
})

it('filters saved songs by fuzzy artist and title forms', () => {
  const song = {
    id: 123,
    trackName: '龍捲風',
    artistName: '周杰倫',
    duration: 200,
  }
  for (const q of [
    'longjaunfeng',
    'zhou jielnu',
    'Jay Chou ljf',
    'ljf zjl',
    '周杰伦',
    'long2juan3feng1',
  ])
    expect(matchesSaved(q, song), q).toBe(true)
  expect(matchesSaved('unrelated', song)).toBe(false)
})
