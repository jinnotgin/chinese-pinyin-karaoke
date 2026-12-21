import { openDB } from 'idb'
export interface Song {
  catalogKey?: string
  id: number
  hasTiming?: boolean
  hasSyncedLyrics?: boolean
  hasPlainLyrics?: boolean
  trackName: string
  artistName: string
  duration: number
  plainLyrics?: string
  syncedLyrics?: string
  instrumental?: boolean
  albumName?: string
}
export const picks: Song[] = [
  { id: 6126400, trackName: '童話', artistName: '光良', duration: 245 },
  { id: 7900194, trackName: '後來', artistName: '劉若英', duration: 341 },
  {
    id: 25604030,
    trackName: '屋頂',
    artistName: '吳宗憲、溫嵐',
    duration: 322,
  },
  {
    id: 27370310,
    trackName: '最長的電影',
    artistName: '周杰倫',
    duration: 235,
  },
  {
    id: 5320225,
    trackName: '月亮代表我的心',
    artistName: '鄧麗君',
    duration: 211,
  },
]
export const demo: Song = {
  id: 0,
  trackName: '夜风里',
  artistName: 'Pinyin K',
  duration: 46,
  syncedLyrics: `[00:00.00]风吹过屋顶
[00:04.50]月光落满地
[00:09.00]我还在等你
[00:14.00]听远方的雨
[00:18.00]慢慢走回去
[00:23.00]女孩轻轻唱
[00:28.00]音乐在风里
[00:33.00]我还在等你
[00:37.50]等一场春雨
[00:42.00]和你再相遇`,
}
export function time(s: number) {
  const n = Math.floor(s)
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
}
export function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
let tracksDB: ReturnType<typeof openDB> | undefined
function tracks() {
  return (tracksDB ??= openDB('pinyin-k', 1, {
    upgrade(db) {
      db.createObjectStore('tracks')
    },
  }))
}
export const cached = (id: number): Promise<Song | undefined> =>
  tracks().then((d) => d.get('tracks', id))
export const cache = (song: Song) =>
  tracks().then((d) => d.put('tracks', song, song.id))
export const remove = (id: number) =>
  tracks().then((d) => d.delete('tracks', id))
export async function api(path: string, signal: AbortSignal) {
  const res = await fetch('https://lrclib.net/api/' + path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(14000)]),
  })
  if (!res.ok)
    throw Object.assign(Error('Lyrics unavailable'), { status: res.status })
  return res.json()
}
