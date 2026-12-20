import { ref, watch, shallowRef } from 'vue'
import { read, save } from './catalog'
import { simplify } from './chinese'
import { themes, usable, type Theme } from './themes'

const defaults = {
  mode: 'marks',
  script: 'cn' as 'char' | 'tw' | 'cn',
  size: 28,
  lyricLead: 0.5,
  layout: 'both',
  chineseFirst: false,
  syncTipDismissed: false,
}
const { musicTipDismissed, ...savedDisplay } = read<
  Partial<typeof defaults> & { musicTipDismissed?: boolean }
>('display', {})
export const prefs = ref({
  ...defaults,
  ...savedDisplay,
  syncTipDismissed: !!(musicTipDismissed || savedDisplay.syncTipDismissed),
})
// The old player saved "original" even when only the text size was edited.
if (!read('scriptChosen', false) && prefs.value.script === 'char')
  prefs.value.script = 'cn'
watch(prefs, (v) => save('display', v), { deep: true })
let converter: Promise<(text: string) => string> | undefined
export function traditional() {
  return (converter ??= import('opencc-js/cn2t')
    .then(({ Converter }) => Converter({ from: 'cn', to: 't' }))
    .catch((e) => {
      converter = undefined
      throw e
    }))
}
const toTraditional = shallowRef<(text: string) => string>()
watch(
  () => prefs.value.script,
  async (script) => {
    if (script === 'tw')
      toTraditional.value = await traditional().catch(() => undefined)
  },
  { immediate: true },
)
export function display(text: string) {
  if (prefs.value.script === 'tw') return toTraditional.value?.(text) ?? text
  return prefs.value.script === 'cn' ? simplify(text) : text
}
const saved = read<Theme>('theme', themes[0])
export const theme = ref(usable(saved) ? saved : themes[0])
watch(
  theme,
  (t) => {
    const root = document.documentElement
    root.style.setProperty('--backdrop', t.backdrop)
    root.style.setProperty('--accent', t.accent)
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', getComputedStyle(root).backgroundColor)
  },
  { immediate: true },
)
