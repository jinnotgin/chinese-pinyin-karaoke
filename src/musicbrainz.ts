import { openDB } from 'idb'
import type { Artist, Discovery } from './search'
import { simplify } from './chinese'
import seeds from '../catalog/artists.json'
import { read, type Song } from './catalog'

const storage = Promise.resolve()
  .then(() =>
    openDB('pinyin-k-metadata', 2, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('artists')
          db.createObjectStore('albums')
        }
        db.createObjectStore('covers')
        // Keep eviction scans and access updates independent of image bytes.
        db.createObjectStore('coverUsage')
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
        aliases: [...new Set((a.aliases ?? []).map((x) => x.name))],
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
function albumKey({ artistName, albumName }: Song) {
  if (!albumName?.trim() || !artistName.trim()) return null
  return JSON.stringify([normalize(artistName), normalize(albumName)])
}

export async function coverGroup(song: Song, signal: AbortSignal) {
  if (groups[song.id]) return groups[song.id]
  const { artistName, albumName } = song
  const key = albumKey(song)
  if (!key || !albumName) return null
  const db = await storage
  const cached = await db?.get('albums', key).catch(() => undefined)
  if (!navigator.onLine || cached?.expires > Date.now()) return cached?.group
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

type CoverUsage = { group: string; size: number; lastAccessed: number }
const coverLimit = 50 * 1024 * 1024
const downloads = new Map<string, Promise<Blob | string>>()

async function cachedCover(group: string): Promise<Blob | undefined> {
  const db = await storage
  if (!db) return
  const tx = db.transaction(['covers', 'coverUsage'], 'readwrite')
  try {
    const image: Blob | undefined = await tx.objectStore('covers').get(group)
    if (image)
      await tx
        .objectStore('coverUsage')
        .put({ group, size: image.size, lastAccessed: Date.now() }, group)
    return image
  } finally {
    await tx.done
  }
}

// Resolve current favourites only under storage pressure, without network lookups.
async function favoriteGroups(
  lookup: (key: string) => Promise<string | undefined>,
) {
  const ids = new Set(read<number[]>('favorites', []))
  const protectedGroups = new Set<string>()
  const keys = new Set<string>()
  for (const id of ids) if (groups[id]) protectedGroups.add(groups[id])
  for (const song of read<Song[]>('recent', [])) {
    if (!ids.has(song.id) || groups[song.id]) continue
    const key = albumKey(song)
    if (key) keys.add(key)
  }
  for (const group of await Promise.all(Array.from(keys, lookup)))
    if (group) protectedGroups.add(group)
  return protectedGroups
}

// A null result leaves the cache intact and displays the new image only.
export function coverEvictions(
  entries: CoverUsage[],
  favorites: Set<string>,
  incoming: string,
  bytesNeeded: number,
) {
  const removals: string[] = []
  entries.sort(
    (a, b) =>
      Number(favorites.has(a.group)) - Number(favorites.has(b.group)) ||
      a.lastAccessed - b.lastAccessed,
  )
  for (const entry of entries) {
    if (favorites.has(entry.group) && !favorites.has(incoming)) return null
    removals.push(entry.group)
    bytesNeeded -= entry.size
    if (bytesNeeded <= 0) return removals
  }
  return null
}

async function saveCover(group: string, image: Blob) {
  const db = await storage
  if (!db || image.size > coverLimit) return
  const tx = db.transaction(['covers', 'coverUsage', 'albums'], 'readwrite')
  const covers = tx.objectStore('covers')
  const usage = tx.objectStore('coverUsage')
  try {
    const entries: CoverUsage[] = (await usage.getAll()).filter(
      (entry) => entry.group !== group,
    )
    const total = entries.reduce((sum, entry) => sum + entry.size, image.size)
    if (total > coverLimit) {
      const favorites = await favoriteGroups(
        async (key) => (await tx.objectStore('albums').get(key))?.group,
      )
      const removals = coverEvictions(
        entries,
        favorites,
        group,
        total - coverLimit,
      )
      if (!removals) return
      await Promise.all(
        removals.flatMap((key) => [covers.delete(key), usage.delete(key)]),
      )
    }
    await Promise.all([
      covers.put(image, group),
      usage.put({ group, size: image.size, lastAccessed: Date.now() }, group),
    ])
  } finally {
    await tx.done
  }
}

async function compressCover(image: Blob) {
  const bitmap = await createImageBitmap(image)
  try {
    if (image.type === 'image/webp') return image
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return image
    ctx.drawImage(bitmap, 0, 0)
    const webp = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.85),
    )
    return webp?.type === 'image/webp' &&
      webp.size > 0 &&
      webp.size < image.size
      ? webp
      : image
  } catch {
    return image
  } finally {
    bitmap.close()
  }
}

async function loadCover(group: string) {
  const cached = await cachedCover(group).catch(() => undefined)
  if (cached) return cached
  if (!navigator.onLine) throw Error('Offline')
  const url =
    'https://coverartarchive.org/release-group/' + group + '/front-250'
  const response = await fetch(url, {
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(12000),
  }).catch(() => null)
  // A redirect may allow an ordinary image but block cross-origin fetch.
  if (!response) return url
  if (!response.ok) throw Error('Cover unavailable')
  const image = await response.blob()
  if (!image.size || !image.type.startsWith('image/')) return url
  const thumbnail = await compressCover(image)
  await saveCover(group, thumbnail).catch(() => {})
  return thumbnail
}

export function coverImage(group: string) {
  let pending = downloads.get(group)
  if (!pending) {
    pending = loadCover(group).finally(() => downloads.delete(group))
    downloads.set(group, pending)
  }
  return pending
}
