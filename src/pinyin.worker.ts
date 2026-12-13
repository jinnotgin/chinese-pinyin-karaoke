import url from '@pinyin-pro/data/complete.json?url'
import { convert } from './pinyin'
self.onmessage = async ({ data }: { data: string[] }) => {
  let dict
  try {
    dict = await (await fetch(url)).json()
  } catch {
    /* Base dictionary is bundled. */
  }
  self.postMessage({ tokens: convert(data, dict), expanded: !!dict })
}
