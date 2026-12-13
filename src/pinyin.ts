import { addDict, customPinyin, pinyin } from 'pinyin-pro'
import { Converter } from 'opencc-js'
const simplify = Converter({ from: 'tw', to: 'cn' })
const traditional = Converter({ from: 'cn', to: 't' })
type Dict = Record<string, [string, number]>
function aligned(text: string, convert: (line: string) => string) {
  const result = [...convert(text)]
  return result.length === [...text].length
    ? result
    : [...text].map((c) => convert(c))
}
export function convert(lines: string[], dict: Dict = {}) {
  const simplified = lines.map((t) => aligned(t, simplify))
  // Only index dictionary entries that can occur in this song.
  const relevant: Dict = {}
  for (const chars of simplified) {
    for (let i = 0; i < chars.length; i++) {
      let phrase = ''
      for (let j = i; j < chars.length && j < i + 32; j++) {
        if (!/\p{Script=Han}/u.test(chars[j])) break
        phrase += chars[j]
        if (dict[phrase]) relevant[phrase] = dict[phrase]
      }
    }
  }
  addDict(relevant)
  customPinyin({ 还钱: 'huán qián', 睡不着: 'shuì bù zháo' })
  return lines.map((text, index) => {
    const cn = simplified[index],
      tw = aligned(text, traditional)
    const py = pinyin(cn.join(''), { type: 'array', nonZh: 'spaced' })
    return [...text].map((char, i) => ({
      char,
      cn: cn[i],
      tw: tw[i],
      py: /\p{Script=Han}/u.test(char) && py[i] !== cn[i] ? py[i] || '' : '',
    }))
  })
}
