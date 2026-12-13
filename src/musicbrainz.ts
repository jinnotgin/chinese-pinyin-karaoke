import { openDB } from 'idb'
import type { Artist, Discovery } from './search'
import { simplify } from './chinese'
import seeds from '../catalog/artists.json'
import type { Song } from './catalog'

const storage = Promise.resolve()
  .then(() =>
    openDB('pinyin-k-metadata', 1, {
      upgrade(db) {
        db.createObjectStore('artists')
        db.createObjectStore('albums')
      },
    }),
  )
  .catch(() => undefined)
export async function discoveries(): Promise<Discovery[]> {
  return (await storage)?.getAll('artists').catch(() => []) ?? []
}

let queue = Promise.resolve()
let next = 0
function rememberNext(time: number) {
  next = time
  try {
    localStorage.setItem('musicbrainzNext', String(time))
  } catch {
    /* Private browsing can disable storage. */
  }
}
function request(
  path: string,
  signal: AbortSignal,
  alreadyLoaded?: () => boolean,
) {
  const run = async () => {
    signal.throwIfAborted()
    if (alreadyLoaded?.()) return null
    try {
      next = Math.max(
        next,
        Number(localStorage.getItem('musicbrainzNext')) || 0,
      )
    } catch {
      /* Use the per-tab queue. */
    }
    if (next - Date.now() > 1500 || !navigator.onLine)
      throw Error('Unavailable')
    if (next > Date.now())
      await new Promise((resolve) => setTimeout(resolve, next - Date.now()))
    signal.throwIfAborted()
    rememberNext(Date.now() + 1500)
    const response = await fetch(
      'https://musicbrainz.org/ws/2/' + path + '&fmt=json',
      {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      },
    )
    rememberNext(Date.now() + 1500)
    if (!response.ok) {
      if (response.status === 429 || response.status >= 500) {
        const wait = response.headers.get('Retry-After') ?? ''
        rememberNext(
          Math.max(
            Date.now() + 30000,
            Date.now() + Number(wait || 0) * 1000 || Date.parse(wait) || 0,
          ),
        )
      }
      throw Error('MusicBrainz unavailable')
    }
    return response.json()
  }
  const task = queue.then(() =>
    navigator.locks
      ? navigator.locks.request('pinyin-k-musicbrainz', { signal }, run)
      : run(),
  )
  queue = task.then(
    () => {},
    () => {},
  )
  return task
}
const quote = (text: string) => '"' + text.replace(/["\\]/g, '\\$&') + '"'
type Credit = {
  name: string
  artist: { id: string; name: string; aliases?: { name: string }[] }
}
export async function findArtists(
  q: string,
  signal: AbortSignal,
): Promise<Artist[]> {
  const data = await request(
    'artist?limit=8&query=' + encodeURIComponent(quote(q)),
    signal,
  )
  return data.artists
    .filter((a: Artist) => !seeds.some(([id]) => id === a.id))
    .map(
      (
        a: Credit['artist'] & { country?: string; disambiguation?: string },
      ) => ({
        id: a.id,
        name: a.name,
        aliases: [...new Set([q, ...(a.aliases ?? []).map((x) => x.name)])],
        detail: [a.country, a.disambiguation].filter(Boolean).join(' · '),
      }),
    )
}
export async function moreTitles(
  artist: Artist,
  previous: Discovery | undefined,
  signal: AbortSignal,
) {
  const offset = previous?.offset ?? 0
  const data = await request(
    'recording?limit=100&artist=' +
      encodeURIComponent(artist.id) +
      '&offset=' +
      offset,
    signal,
  )
  const titles = new Map(Object.entries(previous?.titles ?? {}))
  for (const r of data.recordings) {
    const title = r.title.trim()
    if (!title || r.video || title.length > 100) continue
    const lengths = titles.get(title) ?? []
    const length = Math.round(r.length / 1000)
    titles.set(title, length > 0 ? [...new Set([...lengths, length])] : lengths)
  }
  const result: Discovery = {
    ...artist,
    titles: Object.fromEntries(titles),
    offset: offset + data.recordings.length,
    total: data['recording-count'],
  }
  if (!data.recordings.length) result.total = offset
  await (await storage)?.put('artists', result, artist.id).catch(() => {})
  return result
}

const groups: Record<number, string> = {
  10662462: '877e9870-1b55-3153-8875-139cfe468679',
  17787: 'ac2b0f62-9139-351c-8639-c5bac2a31a30',
  26324226: 'f13d05fa-0e8d-3731-be94-2ca5cfaf5dc0',
  12486578: '277e7c44-0b3b-3349-b280-1ca1b29491d2',
  7912648: 'ac2b0f62-9139-351c-8639-c5bac2a31a30',
  27370310: '48ec5f95-6378-3dc1-bab0-d7275124b935',
  32247725: '5d098f9b-9f0c-3ca0-89aa-dfdecf551a4d',
  35921560: 'ba8cde9b-466c-45f2-a3a9-701a08ea4b04',
  14430448: 'c4ddcf74-6552-4d81-b19b-d03dbc6a98c1',
  28365641: 'f80be2c4-7d47-475e-9c6c-02b1fbd26d11',
}
type Release = {
  title: string
  'artist-credit': Credit[]
  'release-group': { id: string }
}
const normalize = (s: string) =>
  simplify(s).trim().toLowerCase().replace(/\s+/g, ' ')
export function matchGroup(releases: Release[], artist: string, album: string) {
  const matches = new Set<string>()
  for (const release of releases) {
    const credits = release['artist-credit']
    if (normalize(release.title) !== normalize(album) || credits?.length !== 1)
      continue
    const { name, artist: a } = credits[0]
    const names = [
      name,
      a.name,
      ...(a.aliases ?? []).map((x) => x.name),
      ...(seeds.find(([id]) => id === a.id)?.slice(1) ?? []),
    ]
    if (names.some((n) => normalize(n) === normalize(artist)))
      matches.add(release['release-group'].id)
  }
  return matches.size === 1 ? [...matches][0] : null
}
const albums = new Map<string, string | null>()
export async function coverGroup(song: Song, signal: AbortSignal) {
  if (groups[song.id]) return groups[song.id]
  const { artistName, albumName } = song
  if (!albumName?.trim() || !artistName.trim()) return null
  const key = JSON.stringify([normalize(artistName), normalize(albumName)])
  const db = await storage
  const cached = await db?.get('albums', key).catch(() => undefined)
  if (cached?.expires > Date.now()) return cached.group
  // Check again inside the queue so simultaneous instances share the result.
  if (albums.has(key)) return albums.get(key)
  const query =
    'release:' + quote(albumName) + ' AND artist:' + quote(artistName)
  const data = await request(
    'release?limit=25&query=' + encodeURIComponent(query),
    signal,
    () => albums.has(key),
  )
  if (!data) return albums.get(key)
  const group =
    data.count > 25 ? null : matchGroup(data.releases, artistName, albumName)
  albums.set(key, group)
  await db
    ?.put(
      'albums',
      { group, expires: Date.now() + (group ? 30 : 1) * 86400000 },
      key,
    )
    .catch(() => {})
  return group
}
