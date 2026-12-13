import { expect, it } from 'vitest'
import { contrast, themes, usable } from './themes'
it.each(themes)('$name keeps the active lyric legible', (theme) => {
  expect(contrast(theme)).toBeGreaterThanOrEqual(7)
  expect(usable(theme)).toBe(true)
})
it('accepts custom colours with a dark background and rejects unreadable combinations', () => {
  const custom = { name: 'Custom', backdrop: '#000000', accent: '#ffffff' }
  expect(contrast(custom)).toBe(21)
  expect(usable(custom)).toBe(true)
  expect(usable({ ...custom, accent: '#101010' })).toBe(false)
  expect(usable({ ...custom, backdrop: '#ffffff' })).toBe(false)
  expect(usable({ ...custom, accent: 'invalid' })).toBe(false)
})
