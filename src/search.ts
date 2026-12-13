import { pinyin } from 'pinyin-pro'
import { simplify } from './chinese'
import type { Song } from './catalog'
import artists from '../catalog/artists.json'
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
  id: null
  trackName: string
  artistName: string
  duration: null
  lengths: number[]
  aliases: string[]
  forms: string[]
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
const starter = artists.flatMap(([id, name, ...aliases]) =>
  index({ id, name, aliases }, files['../catalog/titles/' + id + '.json']),
)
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
function score(q: string, row: Title) {
  let best = 0
  for (const alias of row.aliases) {
    if (q === alias) return 90
    if (alias.startsWith(q)) best = Math.max(best, 30)
    else if (near(q, alias)) best = Math.max(best, 55)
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
export function lookupCatalog(query: string, extra: Title[] = []) {
  const q = compact(query).replace(/([a-z])[1-5]/g, '$1')
  if (!q) return []
  return [...starter, ...extra]
    .map((row) => ({ row, rank: score(q, row) }))
    .filter((x) => x.rank)
    .sort(
      (a, b) =>
        b.rank - a.rank || Number(!!b.row.known) - Number(!!a.row.known),
    )
    .map((x) => x.row)
}
export function rankVersions(title: Title, rows: Song[]) {
  const score = (s: Song) => {
    const name = compact(s.trackName)
    const exact = name === compact(title.trackName)
    const artist = compact(s.artistName)
    const matches = title.aliases.some(
      (a) => artist === a || (a.length >= 3 && artist.includes(a)),
    )
    const length = title.lengths.some((n) => Math.abs(n - s.duration) <= 2)
    return (
      Number(matches) * 8 +
      Number(exact) * 4 +
      Number(length) * 2 +
      Number(!!s.syncedLyrics)
    )
  }
  return [...rows].sort((a, b) => score(b) - score(a))
}

export function matchesSaved(query: string, s: Song) {
  const q = compact(query)
  return (
    !!q &&
    (compact(s.trackName + s.artistName).includes(q) ||
      forms(s.trackName).some((f) => f === q || near(q, f)))
  )
}
