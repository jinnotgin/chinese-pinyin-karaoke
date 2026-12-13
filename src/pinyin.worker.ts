import url from '@pinyin-pro/data/complete.json?url'
import { convert } from './pinyin'
self.onmessage = async ({ data }: { data: string[] }) => {
  let dict
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8000)
  try {
    dict = await (await fetch(url, { signal: controller.signal })).json()
  } catch {
    /* Base dictionary is bundled. */
  } finally {
    clearTimeout(timeout)
  }
  self.postMessage({ tokens: convert(data, dict), expanded: !!dict })
}
