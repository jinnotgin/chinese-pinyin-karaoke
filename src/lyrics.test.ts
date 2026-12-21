import { it, expect } from 'vitest'
import {
  parseLrc,
  estimate,
  current,
  pronunciation,
  lyricsMeta,
} from './lyrics'
import { convert } from './pinyin'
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
it('moves duet singer tags out of the lyric text', () => {
  expect(
    parseLrc('[00:01][周]半夜\n[00:02]【合】 擁抱\n[00:03](愛你)'),
  ).toEqual([
    { at: 1, text: '半夜', singer: '周' },
    { at: 2, text: '擁抱', singer: '合' },
    { at: 3, text: '(愛你)' },
  ])
  expect(estimate('[嵐]睡夢中', 10)).toEqual([
    { at: 0, text: '睡夢中', singer: '嵐' },
  ])
})
it('cues the first and following lyrics without changing timestamps', () => {
  const lines = parseLrc('[00:16]A\n[00:20]B')
  expect(current(lines, 15.49, 0.5)).toBe(-1)
  expect(current(lines, 15.5, 0.5)).toBe(0)
  expect(current(lines, 19.5, 0)).toBe(0)
  expect(current(lines, 19.5, 0.5)).toBe(1)
  expect(current(lines, 20, 1)).toBe(1)
  expect(lines.map((line) => line.at)).toEqual([16, 20])
})
it('limits early cues on fast lines and respects breaks and shared timestamps', () => {
  const lines = parseLrc('[00:00]A\n[00:00.4]B\n[00:02]\n[00:05]C\n[00:05]D')
  expect(current(lines, 0, 1)).toBe(0)
  expect(current(lines, 0.19, 1)).toBe(0)
  expect(current(lines, 0.2, 1)).toBe(1)
  expect(current(lines, 1.9, 1)).toBe(1)
  expect(current(lines, 2, 1)).toBe(2)
  expect(current(lines, 4.2, 0.8)).toBe(4)
  expect(current([], 0, 0.5)).toBe(-1)
})
it('weights untimed lines by length', () =>
  expect(estimate('你好\n\n你好吗呀', 60)[1].at).toBe(20))

it('simplifies Taiwanese lyric pronouns while preserving original characters', () => {
  const [line] = convert(['妳與牠'])
  expect(line.map((t) => t.cn).join('')).toBe('你与它')
  expect(line.map((t) => t.char).join('')).toBe('妳與牠')
})

it('summarizes start time and line count for timed and untimed lyrics', () => {
  expect(
    lyricsMeta({
      syncedLyrics: '[00:00.00]\n[00:23.4]第一句\n[00:28.0]第二句',
    }),
  ).toEqual({ timed: true, startsAt: 23.4, lines: 2 })
  expect(lyricsMeta({ plainLyrics: '第一句\n\n第二句\n第三句' })).toEqual({
    timed: false,
    startsAt: null,
    lines: 3,
  })
  expect(lyricsMeta({})).toEqual({ timed: false, startsAt: null, lines: 0 })
})
