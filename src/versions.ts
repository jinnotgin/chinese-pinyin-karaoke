import { api, type Song } from './catalog'
import { simplify } from './chinese'
import { traditional } from './preferences'
import { rankVersions, sameSong, type Title } from './search'

export const searchLyrics = (
  term: string,
  signal: AbortSignal,
): Promise<Song[]> => api('search?q=' + encodeURIComponent(term), signal)

export async function searchSummaries(
  term: string,
  signal: AbortSignal,
): Promise<Song[]> {
  try {
    return await api('v2/search?q=' + encodeURIComponent(term), signal)
  } catch {
    signal.throwIfAborted()
    return searchLyrics(term, signal)
  }
}

export async function alternate(text: string) {
  const simple = simplify(text)
  return simple === text ? (await traditional())(text) : simple
}

export async function versionsFor(
  title: Title,
  signal: AbortSignal,
  search = searchLyrics,
) {
  const rows = new Map<number, Song>()
  const name = title.trackName
  const queries = new Set([
    name + ' ' + title.artistName,
    simplify(name + ' ' + title.artistName),
    name,
  ])
  let ranked: Song[] = []
  for (const term of queries) {
    signal.throwIfAborted()
    for (const s of await search(term, signal)) rows.set(s.id, s)
    ranked = rankVersions(title, [...rows.values()])
    if (ranked[0] && sameSong(title, ranked[0])) return ranked
    if (term === name) queries.add(await alternate(name))
  }
  return ranked
}
