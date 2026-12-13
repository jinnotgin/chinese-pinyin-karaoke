import { Converter } from 'opencc-js/t2cn'

// Use the compact Traditional-to-Simplified dictionary on the main thread.
const toSimplified = Converter({ from: 'tw', to: 'cn' })

// OpenCC preserves these pronouns, which are common in Taiwanese lyrics.
export function simplify(text: string) {
  return toSimplified(text).replaceAll('妳', '你').replaceAll('牠', '它')
}
