export interface Theme {
  name: string
  backdrop: string
  accent: string
}
export const themes: Theme[] = [
  { name: 'Plum & lime', backdrop: '#302343', accent: '#c5fb70' },
  { name: 'Cobalt & lemon', backdrop: '#142e79', accent: '#ffed46' },
  { name: 'Black & white', backdrop: '#000000', accent: '#ffffff' },
  { name: 'Rose dusk', backdrop: '#482638', accent: '#ffb4c5' },
  { name: 'Sea glass', backdrop: '#123638', accent: '#95ded1' },
  { name: 'Lavender', backdrop: '#342e52', accent: '#d3bcff' },
]
export function luminance(hex: string) {
  const rgb = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
}
// The player's gradient only gets darker away from the backdrop colour.
export function contrast({ accent, backdrop }: Theme) {
  return (luminance(accent) + 0.05) / (luminance(backdrop) + 0.05)
}
export function usable(t: Theme) {
  return (
    [t?.accent, t?.backdrop].every((c) => /^#[0-9a-f]{6}$/i.test(c)) &&
    contrast(t) >= 7 &&
    luminance(t.backdrop) <= 0.065
  )
}
