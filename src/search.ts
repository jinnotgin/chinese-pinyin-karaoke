import { pinyin } from 'pinyin-pro'
import { simplify } from './chinese'
import type { Song } from './catalog'
import artists from '../catalog/artists.json'
import selections from '../catalog/songs.txt?raw'
import duets from '../catalog/duets.txt?raw'
import matches from '../catalog/matches.json'
import links from '../catalog/picks.json'

export type Artist = {
  id: string
  name: string
  aliases: string[]
  detail?: string
}
export type Discovery = Artist & {
  titles: Record<string, number[]>
  offset: number
  total: number
}
export type Title = {
  key: string
  localKey?: string
  id: null
  trackName: string
  artistName: string
  duration: null
  lengths: number[]
  aliases: string[]
  forms: string[]
  credit?: string
  known?: Song
}
export type Suggestion = Song | Title
export const compact = (s: string) =>
  simplify(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .replace(/[^a-z0-9\p{Script=Han}]/gu, '')
function forms(s: string) {
  const syllables = pinyin(simplify(s), { toneType: 'none', type: 'array' })
  return [
    ...new Set(
      [s, syllables.join(''), syllables.map((x) => x[0]).join('')]
        .map(compact)
        .filter(Boolean),
    ),
  ]
}
function index(artist: Artist, titles: Record<string, number[]>) {
  const aliases = [
    ...new Set(
      [...forms(artist.name), ...artist.aliases.map(compact)].filter(Boolean),
    ),
  ]
  const rows = new Map<string, Title>()
  function add(trackName: string, lengths: number[], known?: Song) {
    const key = artist.id + ':' + compact(trackName)
    const row = rows.get(key)
    if (row) row.lengths = [...new Set([...row.lengths, ...lengths])]
    else
      rows.set(key, {
        key,
        id: null,
        trackName,
        artistName: artist.name,
        duration: null,
        lengths,
        aliases,
        forms: forms(trackName),
        known,
      })
  }
  for (const [, name, title, id, duration, credit] of links) {
    if (name === artist.name && artists.some(([id]) => id === artist.id))
      add(String(title), [Number(duration)], {
        id: Number(id),
        trackName: String(title),
        artistName: String(credit ?? artist.aliases[0]),
        duration: Number(duration),
      })
  }
  for (const [name, lengths] of Object.entries(titles)) add(name, lengths)
  return [...rows.values()]
}
const files = import.meta.glob<Record<string, number[]>>(
  '../catalog/titles/*.json',
  { eager: true, import: 'default' },
)
const recordings: Record<string, number[] | null> = matches
const catalogue = new Map(
  artists.map(([id, name, ...aliases]) => [
    compact(name),
    {
      id,
      name,
      aliases,
      titles: { ...files['../catalog/titles/' + id + '.json'] },
    },
  ]),
)
for (const line of selections.trim().split('\n')) {
  const [name, alias, list] = line.trim().split('|')
  const key = compact(name)
  const artist = catalogue.get(key) ?? {
    id: 'local:' + name,
    name,
    aliases: [alias],
    titles: {} as Record<string, number[]>,
  }
  for (const title of list.split(' ')) {
    const match = recordings[name + ' ' + title]
    artist.titles[title] ??= match ? [match[1]] : []
  }
  catalogue.set(key, artist)
}
const guests = new Map(
  duets
    .trim()
    .split('\n')
    .map((line) => {
      const [name, title, guest, alias] = line.trim().split('|')
      return [compact(name) + ':' + compact(title), { guest, alias }]
    }),
)
// Saved songs without a catalogue key can still use the artist's own aliases.
const soloAliases = new Map<string, string[]>()
export const starter = [...catalogue.values()].flatMap((artist) => {
  const rows = index(artist, artist.titles)
  const name = simplify(artist.name)
  const artistKey = compact(artist.name)
  const aliases = rows[0]?.aliases ?? []
  for (const alias of aliases) soloAliases.set(alias, aliases)
  for (const row of rows) {
    const duet = guests.get(artistKey + ':' + compact(row.trackName))
    if (duet) {
      const { guest, alias } = duet
      row.credit = artist.name + '、' + guest
      row.aliases = [
        ...new Set([
          ...row.aliases,
          ...forms(guest),
          compact(alias),
          compact(row.credit),
          compact(guest + artist.name),
          compact(artist.aliases[0] + alias),
          compact(alias + artist.aliases[0]),
        ]),
      ]
    }
    // Saved choices from before this artist had a MusicBrainz snapshot.
    const title = simplify(row.trackName)
    const match = recordings[name + ' ' + title]
    if (!artist.id.startsWith('local:') && match !== undefined)
      row.localKey = 'local:' + name + ':' + compact(title)
    if (!match || row.known) continue
    const [id, duration] = match
    row.known = {
      id,
      duration,
      // Use the curated spelling for the linked recording, independent of snapshot order.
      trackName: title,
      artistName: artist.name,
      hasTiming: true,
    }
  }
  return rows
})

export function storeTitle(item: {
  trackId: number
  trackName: string
  artistName: string
  trackTimeMillis?: number
}): Title {
  const { artistName, trackName, trackTimeMillis } = item
  return {
    id: null,
    key: 'itunes:' + item.trackId,
    artistName,
    trackName,
    duration: null,
    lengths: trackTimeMillis ? [Math.round(trackTimeMillis / 1000)] : [],
    aliases: soloAliases.get(compact(artistName)) ?? forms(artistName),
    forms: forms(trackName),
  }
}

export function titleFor(song: Song, extra: Title[] = []) {
  const rows = [...starter, ...extra]
  return (
    (song.catalogKey ? byKey.get(song.catalogKey) : undefined) ??
    extra.find((t) => t.key === song.catalogKey) ??
    rows.find((t) => t.known?.id === song.id) ??
    rows.find((t) => sameSong(t, song)) ??
    index(
      {
        id: 'song:' + compact(song.artistName),
        name: song.artistName,
        aliases: [],
      },
      { [song.trackName]: [song.duration] },
    )[0]
  )
}

export const discoveredTitles = (artist: Discovery) =>
  index(artist, artist.titles)

// Bounded edit distance, including adjacent transpositions.
function near(a: string, b: string) {
  const limit = a.length >= 9 ? 2 : 1
  if (a.length < 5 || Math.abs(a.length - b.length) > limit || a.length > 64)
    return false
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i),
    older: number[] = []
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + Number(a[i - 1] !== b[j - 1]),
      )
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j], older[j - 2] + 1)
    }
    if (Math.min(...row) > limit) return false
    older = prev
    prev = row
  }
  return prev[b.length] <= limit
}
function score(
  q: string,
  row: Pick<Title, 'aliases' | 'forms'>,
  aliasMatches?: Map<string, boolean>,
) {
  let best = 0
  for (const alias of row.aliases) {
    if (q === alias) return 90
    if (alias.startsWith(q)) best = Math.max(best, 30)
    else {
      let match = aliasMatches?.get(alias)
      if (match === undefined) {
        match = near(q, alias)
        aliasMatches?.set(alias, match)
      }
      if (match) best = Math.max(best, 55)
    }
    const rest = q.startsWith(alias)
      ? q.slice(alias.length)
      : q.endsWith(alias)
        ? q.slice(0, -alias.length)
        : ''
    if (rest && row.forms.includes(rest)) return 110
    if (rest && row.forms.some((f) => near(rest, f))) best = Math.max(best, 85)
  }
  for (const f of row.forms) {
    if (f === q) return 100
    if (f.startsWith(q)) best = Math.max(best, 65)
    else if (near(q, f)) best = Math.max(best, 75)
    else if (q.length >= 2 && f.includes(q)) best = Math.max(best, 40)
  }
  return best
}
// Keep digits in artist names (By2) and titles (520) when stripping pinyin tones.
function normalizeQuery(query: string) {
  return compact(query).replace(/([aeioungrv])[1-5](?![0-9])/g, '$1')
}
export function lookupCatalog(query: string, extra: Title[] = []) {
  const q = normalizeQuery(query)
  if (!q) return []
  // Hundreds of songs can share a singer. Compare each alias only once per query.
  const aliasMatches = new Map<string, boolean>()
  const rows = extra.length ? [...starter, ...extra] : starter
  const ranked = rows
    .map((row) => ({ row, rank: score(q, row, aliasMatches) }))
    .filter((x) => x.rank)
    .sort(
      (a, b) =>
        b.rank - a.rank || Number(!!b.row.known) - Number(!!a.row.known),
    )
    .map((x) => x.row)
  if (!extra.length) return ranked
  const seen = new Set<string>()
  return ranked.filter((row) => {
    const key = compact(row.artistName) + ':' + compact(row.trackName)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
export function sameSong(
  title: Title,
  song: Pick<Song, 'trackName' | 'artistName'>,
) {
  return (
    compact(song.trackName) === compact(title.trackName) &&
    title.aliases.includes(compact(song.artistName))
  )
}

export function usable(s: Song) {
  return (
    !s.instrumental &&
    !!(
      s.syncedLyrics?.trim() ||
      s.plainLyrics?.trim() ||
      s.hasSyncedLyrics ||
      s.hasPlainLyrics
    )
  )
}

export function rankVersions(title: Title, rows: Song[]) {
  const score = (s: Song) => {
    const exact = compact(s.trackName) === compact(title.trackName)
    const artist = title.aliases.includes(compact(s.artistName))
    const delta = Math.min(
      ...title.lengths.map((n) => Math.abs(n - s.duration)),
    )
    return (
      Number(artist) * 32 +
      Number(exact) * 16 +
      Number(!!s.syncedLyrics?.trim() || !!s.hasSyncedLyrics) * 8 +
      Number(delta <= 2) * 4 +
      Number(delta === 0) * 2 +
      Number(s.duration > 0)
    )
  }
  return rows
    .filter(usable)
    .map((song) => ({ song, rank: score(song) }))
    .sort((a, b) => b.rank - a.rank)
    .map((x) => x.song)
}

const byKey = new Map(starter.map((row) => [row.key, row]))
for (const row of starter) if (row.localKey) byKey.set(row.localKey, row)
const byRecording = new Map(
  starter.flatMap((row) => (row.known ? [[row.known.id, row] as const] : [])),
)
const savedIndex = new WeakMap<Song, Pick<Title, 'aliases' | 'forms'>>()

export function matchesSaved(query: string, s: Song) {
  const q = normalizeQuery(query)
  if (!q) return false
  let row = savedIndex.get(s)
  if (!row) {
    const known =
      (s.catalogKey && byKey.get(s.catalogKey)) || byRecording.get(s.id)
    const artist = compact(s.artistName)
    const aliases =
      known?.aliases ??
      starter.find((t) => t.credit && sameSong(t, s))?.aliases ??
      soloAliases.get(artist) ??
      []
    row = {
      aliases: [...new Set([...forms(s.artistName), ...aliases])],
      forms: [...new Set([...forms(s.trackName), ...(known?.forms ?? [])])],
    }
    savedIndex.set(s, row)
  }
  return (
    score(q, row) > 0 ||
    row.aliases.some((a) => a.includes(q)) ||
    compact(s.trackName + s.artistName).includes(q)
  )
}

// Keep local choices first. Different artists and recording lengths remain selectable.
export function mergeResults(local: Suggestion[], more: Song[]) {
  const ids = new Set<number>()
  const recordings = new Set<string>()
  return [...local, ...more].filter((song) => {
    if (song.id === null) return true
    const key = JSON.stringify([
      compact(song.artistName),
      compact(song.trackName),
      song.duration,
    ])
    if (ids.has(song.id) || recordings.has(key)) return false
    ids.add(song.id)
    recordings.add(key)
    return true
  })
}
