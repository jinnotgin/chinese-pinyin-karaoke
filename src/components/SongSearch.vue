<script setup lang="ts">
import { computed, ref, watch, nextTick, onUnmounted } from 'vue'
import { Search, X } from '@lucide/vue'
import { api, picks, time, type Song } from '../catalog'
import { simplify } from '../chinese'
import { display, traditional } from '../preferences'
import Cover from './Cover.vue'

const props = defineProps<{ recent: Song[]; online: boolean }>()
const query = defineModel<string>({ required: true })
const emit = defineEmits<{ select: [song: Song] }>()
const field = ref<HTMLInputElement>()
const lookup = ref<HTMLElement>()
function dismiss(e: PointerEvent) {
  if (!lookup.value?.contains(e.target as Node)) open.value = false
}
document.addEventListener('pointerdown', dismiss)
onUnmounted(() => document.removeEventListener('pointerdown', dismiss))
const open = ref(!!query.value.trim())
const visible = computed(() => open.value && !!query.value.trim())
const selected = ref(-1)
const remote = ref<Song[]>([])
const loading = ref(false)
const failed = ref(false)
const normalize = (s: string) => simplify(s).toLowerCase().trim()
const suggestions = computed(() => {
  const q = normalize(query.value)
  if (!q) return []
  const local = [...props.recent, ...(props.online ? picks : [])].filter((s) =>
    normalize(s.trackName + ' ' + s.artistName).includes(q),
  )
  const candidates = [...local, ...remote.value]
  const seen = new Set<number>()
  return candidates.filter((s) => {
    if (s.instrumental || seen.has(s.id)) return false
    seen.add(s.id)
    return true
  })
})
watch(
  [() => query.value.trim(), visible, () => props.online],
  ([q, show, online], _, cleanup) => {
    selected.value = -1
    remote.value = []
    failed.value = false
    loading.value = show && online
    if (!show || !online) return
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(async () => {
      try {
        const search = (term: string): Promise<Song[]> =>
          api('search?q=' + encodeURIComponent(term), signal)
        let matches = await search(q)
        if (!matches.length && !signal.aborted && /\p{Script=Han}/u.test(q)) {
          const alternate =
            simplify(q) === q ? (await traditional())(q) : simplify(q)
          if (alternate !== q && !signal.aborted)
            matches = await search(alternate)
        }
        if (!signal.aborted)
          remote.value = matches.sort(
            (a, b) => Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics),
          )
      } catch {
        if (!signal.aborted) failed.value = true
      } finally {
        if (!signal.aborted) loading.value = false
      }
    }, 300)
    cleanup(() => {
      clearTimeout(timer)
      controller.abort()
    })
  },
  { immediate: true },
)

function keys(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key === 'Escape') {
    e.preventDefault()
    open.value = false
    return
  }
  if (!query.value.trim()) return
  if (e.key === 'Enter') {
    e.preventDefault()
    const item = suggestions.value[selected.value]
    if (visible.value && item) emit('select', item)
    else open.value = true
    return
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  e.preventDefault()
  open.value = true
  const n = suggestions.value.length
  if (!n) return
  selected.value =
    e.key === 'ArrowDown'
      ? (selected.value + 1) % n
      : selected.value <= 0
        ? n - 1
        : selected.value - 1
  nextTick(() =>
    document
      .getElementById('suggestion-' + selected.value)
      ?.scrollIntoView({ block: 'nearest' }),
  )
}
function clear() {
  query.value = ''
  field.value?.focus()
}
</script>
<template>
  <div
    class="lookup"
    ref="lookup"
    @focusout="
      (e) => {
        if (
          !(e.currentTarget as HTMLElement).contains(
            e.relatedTarget as Node | null,
          )
        )
          open = false
      }
    "
  >
    <div class="row field">
      <Search />
      <input
        ref="field"
        type="search"
        role="combobox"
        v-model="query"
        aria-label="Song or artist"
        placeholder="Search by song or artist"
        autocomplete="off"
        autocapitalize="off"
        :spellcheck="false"
        enterkeyhint="search"
        aria-autocomplete="list"
        aria-controls="suggestions"
        :aria-expanded="visible"
        :aria-activedescendant="
          visible && selected >= 0 ? 'suggestion-' + selected : undefined
        "
        @focus="open = true"
        @click="open = true"
        @input="open = true"
        @keydown="keys"
      />
      <button
        v-if="query"
        class="icon"
        aria-label="Clear search"
        @mousedown.prevent
        @click="clear"
      >
        <X />
      </button>
    </div>
    <div v-show="visible" class="matches">
      <div id="suggestions" role="listbox" aria-label="Song suggestions">
        <div
          v-for="(s, i) in suggestions"
          :id="'suggestion-' + i"
          :key="s.id"
          role="option"
          class="entry"
          :aria-selected="selected === i"
          @mousedown.prevent
          @click="emit('select', s)"
        >
          <Cover :id="s.id" />
          <span class="title"
            >{{ display(s.trackName)
            }}<small>{{ display(s.artistName) }}</small></span
          >
          <small>{{ time(s.duration) }}</small>
        </div>
      </div>
      <p role="status" v-if="loading || failed || !suggestions.length">
        {{
          loading
            ? 'Searching…'
            : failed
              ? 'Online search unavailable.'
              : !online
                ? 'No saved songs match.'
                : 'No matches. Try another title or artist.'
        }}
      </p>
    </div>
  </div>
</template>
<style scoped>
.lookup {
  position: relative;
  margin: 8px 0 29px;
  z-index: 1;
}
.field {
  padding: 5px 10px 5px 17px;
  border-radius: 16px;
  background: var(--surface);
  border: 1px solid #ffffff29;
  color: var(--dim);
  min-height: 58px;
}
.field:focus-within {
  border-color: var(--accent);
}
input {
  height: 44px;
}
input::-webkit-search-cancel-button {
  display: none;
}
.matches {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  background: var(--surface);
  border: 1px solid #ffffff21;
  box-shadow: 0 12px 32px #0008;
  border-radius: 16px;
  max-height: min(46dvh, 430px);
  overflow: auto;
  overscroll-behavior: contain;
}
.entry {
  cursor: pointer;
  padding: 10px 16px;
  border-bottom: 1px solid #ffffff10;
}
@media (hover: hover) and (pointer: fine) {
  .entry:hover {
    background: var(--control);
  }
}
.entry[aria-selected='true'] {
  background: var(--control);
  color: var(--accent);
}
.entry .art {
  width: 41px;
}
p {
  margin: 12px 16px;
  font-size: 14px;
}
</style>
