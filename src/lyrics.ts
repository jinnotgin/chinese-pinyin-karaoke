import type { Song } from './catalog'
export type Line = { at: number; text: string }
export type Token = { char: string; cn: string; tw: string; py: string }
// Keep source indices stable for saved pronunciation edits.
export function lyricPhrases(tokens: Token[]) {
  type Part = Token & { index: number }
  const phrases: Part[][] = []
  let phrase: Part[] = []
  for (const [index, token] of tokens.entries()) {
    if (/\s/u.test(token.char)) {
      phrase = []
      continue
    }
    if (!phrase.length) phrases.push(phrase)
    const previous = phrase.at(-1)
    if (previous && !previous.py && !token.py) {
      previous.char += token.char
      previous.cn += token.cn
      previous.tw += token.tw
    } else {
      phrase.push({ ...token, index })
    }
  }
  return phrases
}

export function parseLrc(lrc: string) {
  const offset = Number(lrc.match(/\[offset:([+-]?\d+)\]/i)?.[1] ?? 0) / 1000
  const lines: Line[] = []
  for (const raw of lrc.split(/\r?\n/)) {
    const stamp = /\[(\d+):(\d{1,2}(?:\.\d+)?)\]/g
    const text = raw
      .replace(stamp, '')
      .replace(/<\d+:\d+(?:\.\d+)?>/g, '')
      .trim()
    for (const [, m, s] of raw.matchAll(stamp)) {
      lines.push({ at: Math.max(0, Number(m) * 60 + Number(s) - offset), text })
    }
  }
  return lines.sort((a, b) => a.at - b.at)
}
export function estimate(plain: string, duration: number) {
  const texts = plain
    .split(/\r?\n/)
    .map((t) => t.trim())
    .filter(Boolean)
  const weights = texts.map((t) =>
    Math.max(2, t.match(/\p{Script=Han}|[\p{Script=Latin}\d]+/gu)?.length ?? 0),
  )
  const total = weights.reduce((a, b) => a + b, 0)
  let elapsed = 0
  return texts.map((text, i) => {
    const at = (duration * elapsed) / total
    elapsed += weights[i]
    return { text, at }
  })
}
export function lyricsMeta(song: Pick<Song, 'syncedLyrics' | 'plainLyrics'>) {
  const synced = parseLrc(song.syncedLyrics || '').filter((l) => l.text)
  if (synced.length)
    return { timed: true, startsAt: synced[0].at, lines: synced.length }
  const lines = (song.plainLyrics || '')
    .split(/\r?\n/)
    .map((t) => t.trim())
    .filter(Boolean).length
  return { timed: false, startsAt: null as number | null, lines }
}
export function timeline(song: Song, length?: number) {
  const synced = parseLrc(song.syncedLyrics || '')
  const exact = synced.some((l) => l.text)
  const duration =
    length || Math.max(song.duration || 0, (synced.at(-1)?.at ?? -4) + 4) || 180
  return {
    duration,
    exact,
    lines: exact ? synced : estimate(song.plainLyrics || '', duration),
  }
}
export function current(lines: Line[], seconds: number, lead = 0) {
  let i = 0
  while (i < lines.length && lines[i].at <= seconds) i++
  const previous = i - 1
  if (!lead || i === lines.length || seconds + lead < lines[i].at)
    return previous

  // Keep at least half of the current line before cueing the next one.
  if (previous >= 0 && seconds < (lines[previous].at + lines[i].at) / 2)
    return previous

  // Match the last line at a shared timestamp. Never cue a blank break early.
  while (lines[i + 1]?.at === lines[i].at) i++
  return lines[i].text ? i : previous
}
export function pronunciation(py: string, mode: string) {
  if (mode === 'marks') return py
  const bare = py
    .normalize('NFD')
    .replace(/[\u0304\u0301\u030c\u0300]/g, '')
    .normalize('NFC')
  if (mode === 'keyboard') return bare.replaceAll('ü', 'u')
  if (mode === 'numbers') {
    const marks = ['\u0304', '\u0301', '\u030c', '\u0300']
    const tone = marks.findIndex((m) => py.normalize('NFD').includes(m))
    return bare + (tone >= 0 ? tone + 1 : '')
  }
  return bare
}

export function lrcFile(lines: Line[]) {
  return lines
    .map(({ at, text }) => {
      const cs = Math.round(at * 100)
      const two = (n: number) => String(n).padStart(2, '0')
      return (
        '[' +
        two(Math.floor(cs / 6000)) +
        ':' +
        two(Math.floor(cs / 100) % 60) +
        '.' +
        two(cs % 100) +
        ']' +
        text
      )
    })
    .join('\n')
}
