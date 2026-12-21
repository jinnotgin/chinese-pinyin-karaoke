import { expect, it } from 'vitest'
import {
  starter,
  titleFor,
  compact,
  matchesSaved,
  lookupCatalog,
  discoveredTitles,
  rankVersions,
  storeTitle,
  usable,
} from './search'
import artists from '../catalog/artists.json'
import duets from '../catalog/duets.txt?raw'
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
  expect(lookupCatalog('Wu ding')[0].known?.id).toBe(25604030)
  expect(lookupCatalog('Jacky Wu 屋顶')[0].credit).toBe('吴宗宪、温岚')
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

it.each([
  ['蔡卓妍 小酒窝', '林俊傑', '小酒窝'],
  ['Charlene Choi xiao jiu wo', '林俊傑', '小酒窝'],
  ['今天你要嫁給我 Jolin Tsai', '陶喆', '今天你要嫁给我'],
  ['大穎 在加納共和國離婚', '菲道尔', '在加纳共和国离婚'],
  ['Cole先生 海屿你', '马也_Crabbit', '海屿你'],
  ['By2 有点甜', '汪苏泷', '有点甜'],
  ['萧秉治 520', '萧秉治', '520'],
  ['Mayday 任性', '五月天', '任性'],
  ['LBI 跳楼机', 'LBI利比', '跳楼机'],
])('finds the intended recording for %s', (query, artist, title) => {
  const first = lookupCatalog(query)[0]
  expect(first.artistName).toBe(artist)
  expect(compact(first.trackName)).toBe(title)
})

it('searches saved duets by either artist without affecting solo songs', () => {
  const duet = lookupCatalog('小酒窝 JJ Lin')[0]
  expect(duet.credit).toBe('林俊傑、蔡卓妍')
  const song = {
    id: -1,
    duration: 230,
    trackName: '小酒窝',
    artistName: 'JJ Lin',
  }
  expect(matchesSaved('Charlene Choi', song)).toBe(true)
  expect(matchesSaved('蔡卓妍', { ...song, trackName: '江南' })).toBe(false)
  expect(lookupCatalog('蔡卓妍').some((t) => t.trackName === '江南')).toBe(
    false,
  )
})

it('applies every duet credit to exactly one catalogue entry', () => {
  const lines = duets.trim().split('\n')
  const credited = starter.filter((row) => row.credit)
  expect(credited).toHaveLength(lines.length)
  for (const line of lines) {
    const [artist, title, guest, alias] = line.split('|')
    const row = credited.find(
      (t) =>
        compact(t.artistName) === compact(artist) &&
        compact(t.trackName) === compact(title),
    )
    expect(row?.aliases, line).toEqual(
      expect.arrayContaining([compact(guest), compact(alias)]),
    )
  }
})

it('normalizes iTunes titles and ranks LRCLIB v2 summaries', () => {
  const title = storeTitle({
    trackId: 123456,
    trackName: '告白氣球',
    artistName: '周杰倫',
    trackTimeMillis: 215400,
  })
  expect(title.id).toBeNull()
  expect(title.key).toBe('itunes:123456')
  expect(title.lengths).toEqual([215])
  expect(title.aliases).toContain('jaychou')
  const synced = {
    id: 28796317,
    trackName: '告白气球',
    artistName: 'Jay Chou',
    duration: 215,
    hasSyncedLyrics: true,
    hasPlainLyrics: true,
  }
  const plain = {
    ...synced,
    id: 28796318,
    hasSyncedLyrics: false,
    hasPlainLyrics: true,
  }
  const empty = {
    ...synced,
    id: 28796319,
    hasSyncedLyrics: false,
    hasPlainLyrics: false,
  }
  const instrumental = {
    ...synced,
    id: 28796320,
    instrumental: true,
  }
  expect(usable(synced)).toBe(true)
  expect(usable(plain)).toBe(true)
  expect(usable(empty)).toBe(false)
  expect(usable(instrumental)).toBe(false)
  expect(
    rankVersions(title, [empty, instrumental, plain, synced]).map((s) => s.id),
  ).toEqual([28796317, 28796318])
})
