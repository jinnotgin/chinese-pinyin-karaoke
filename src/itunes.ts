import { compact, storeTitle, type Title } from './search'

const cache = new Map<string, { at: number; titles: Title[] }>()
const requests: number[] = []

export async function searchITunes(term: string, signal: AbortSignal) {
  const key = term.toLowerCase()
  const now = Date.now()
  const hit = cache.get(key)
  if (hit && now - hit.at < 15 * 60_000) return hit.titles

  // Count cancelled requests too. Fall through to LRCLIB when the budget runs out.
  while (requests.length && now - requests[0] >= 60_000) requests.shift()
  if (requests.length >= 18) return []
  signal.throwIfAborted()
  requests.push(now)
  const params = new URLSearchParams({
    term,
    country: 'tw',
    entity: 'song',
    limit: '20',
  })
  const response = await fetch('https://itunes.apple.com/search?' + params, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
  })
  if (!response.ok) throw Error('iTunes unavailable')
  const { results } = await response.json()
  const titles: Title[] = []
  const seen = new Set<string>()
  for (const item of results) {
    if (
      !item?.trackName ||
      !item.artistName ||
      !Number.isSafeInteger(item.trackId)
    )
      continue
    const name = compact(item.trackName)
    const artist = compact(item.artistName)
    const identity = artist + ':' + name
    if (!name || !artist || seen.has(identity)) continue
    seen.add(identity)
    titles.push(storeTitle(item))
  }
  if (cache.size >= 60) cache.delete(cache.keys().next().value!)
  cache.set(key, { at: now, titles })
  return titles
}
