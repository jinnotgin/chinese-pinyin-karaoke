import { it, expect } from 'vitest'
import { parseLrc, estimate, current, pronunciation } from './lyrics'
import { convert } from './pinyin'
import { match, rate, fingerprint } from './fingerprint'
import dict from '@pinyin-pro/data/complete'
it('preserves script, spaces and emoji while reading entire lines', () => {
  const data = convert(
    ['音樂 快乐', '女孩 努力', '我睡不着', '还钱', 'A😃銀行'],
    dict as unknown as Record<string, [string, number]>,
  )
  expect(
    data.map((row) =>
      row
        .map((t) => t.py)
        .filter(Boolean)
        .join(' '),
    ),
  ).toEqual([
    'yīn yuè kuài lè',
    'nǚ hái nǔ lì',
    'wǒ shuì bù zháo',
    'huán qián',
    'yín háng',
  ])
  expect(data[0][1]).toEqual({ char: '樂', cn: '乐', tw: '樂', py: 'yuè' })
})
it('renders 女 in all four modes', () => {
  expect(
    ['marks', 'plain', 'keyboard', 'numbers'].map((m) =>
      pronunciation('nǚ', m),
    ),
  ).toEqual(['nǚ', 'nü', 'nu', 'nü3'])
})
it('orders repeated tags, respects offset, blank breaks and boundaries', () => {
  const lines = parseLrc(
    '[offset:+200]\n[00:08.5][00:03.20]A\n[00:05.20]\n[ar:artist]',
  )
  expect(lines).toEqual([
    { at: 3, text: 'A' },
    { at: 5, text: '' },
    { at: 8.3, text: 'A' },
  ])
  expect([0, 3, 4, 5, 10].map((t) => current(lines, t))).toEqual([
    -1, 0, 0, 1, 2,
  ])
})
it('weights untimed lines by length', () =>
  expect(estimate('你好\n\n你好吗呀', 60)[1].at).toBe(20))
it('finds a noisy excerpt and rejects silence or repeated segments', () => {
  const source = Float32Array.from(
    { length: rate * 16 },
    (_, i) =>
      Math.sin(i * (0.1 + 0.045 * Math.sin(Math.floor(i / 2400) * 5))) +
      0.3 * Math.cos(i * (0.62 + 0.001 * Math.floor(i / 2000))),
  )
  const ref = fingerprint(source)
  const clip = fingerprint(
    source
      .slice(rate * 4, rate * 10)
      .map((v, i) => v * 0.4 + 0.01 * Math.sin(i * 3)),
  )
  expect(match(ref, clip)).toBe(4)
  expect(match(ref, new Float32Array(clip.length))).toBeNull()
  const double = new Float32Array(ref.length * 2)
  double.set(ref)
  double.set(ref, ref.length)
  expect(match(double, clip)).toBeNull()
})
it('round trips custom timing across a minute boundary', async () => {
  const { lrcFile } = await import('./lyrics')
  const lines = [
    { at: 59.99, text: 'A' },
    { at: 63.45, text: 'B' },
  ]
  expect(parseLrc(lrcFile(lines))).toEqual(lines)
})

it('simplifies Taiwanese lyric pronouns while preserving original characters', () => {
  const [line] = convert(['妳與牠'])
  expect(line.map((t) => t.cn).join('')).toBe('你与它')
  expect(line.map((t) => t.char).join('')).toBe('妳與牠')
})
