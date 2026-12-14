<script setup lang="ts">
import {
  computed,
  shallowRef,
  ref,
  watch,
  nextTick,
  onUnmounted,
  toRaw,
} from 'vue'
import { Search, X } from '@lucide/vue'
import { type Suggestion, type Title } from '../search'
import { read, picks, time, type Song } from '../catalog'
import { display } from '../preferences'
import { discoveries } from '../musicbrainz'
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
type Result = Suggestion & { credit?: string }
const results = shallowRef<Result[]>([])
const extra = discoveries().then(async (artists) => {
  if (!artists.length) return []
  const { discoveredTitles } = await import('../search')
  return artists.flatMap(discoveredTitles)
})
const limit = ref(12)
const panel = ref<HTMLElement>()
const versions = shallowRef<{ title: Title; songs: Song[] }>()
const choices = read<Record<string, number>>('catalogChoices', {})
const loading = ref(false)
const searching = ref(false)
const failed = ref(false)
const candidates = computed(() => versions.value?.songs ?? results.value)
const suggestions = computed(() => candidates.value.slice(0, limit.value))
const showSkeleton = computed(
  () =>
    !failed.value &&
    (loading.value || (props.online && searching.value && !versions.value)),
)
let resolving: AbortController | undefined
async function choose(item: Suggestion) {
  resolving?.abort()
  if (item.id !== null) {
    emit(
      'select',
      versions.value
        ? { ...item, catalogKey: versions.value.title.key }
        : toRaw(item),
    )
    return
  }
  const controller = (resolving = new AbortController())
  const { signal } = controller
  loading.value = true
  failed.value = false
  selected.value = -1
  try {
    const { versionsFor, searchSummaries } = await import('../versions')
    const { sameSong } = await import('../search')
    const results = await versionsFor(item, signal, searchSummaries)
    if (signal.aborted) return
    if (results[0] && sameSong(item, results[0])) {
      emit('select', { ...results[0], catalogKey: item.key })
      return
    }
    versions.value = { title: item, songs: results }
    limit.value = 12
    if (panel.value) panel.value.scrollTop = 0
    selected.value = -1
  } catch {
    if (!signal.aborted) failed.value = true
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
onUnmounted(() => resolving?.abort())
watch(
  [() => query.value.trim(), visible, () => props.online],
  async ([q, show, online], _, cleanup) => {
    resolving?.abort()
    versions.value = undefined
    limit.value = 12
    if (panel.value) panel.value.scrollTop = 0
    selected.value = -1
    results.value = []
    failed.value = loading.value = false
    searching.value = show
    if (!show) return
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout> | undefined
    cleanup(() => {
      clearTimeout(timer)
      controller.abort()
    })
    try {
      const [
        { lookupCatalog, matchesSaved, sameSong, mergeResults, usable },
        artists,
      ] = await Promise.all([import('../search'), extra])
      if (signal.aborted) return
      const rows = lookupCatalog(q, artists)
      const local: Result[] = []
      for (const row of rows) {
        const chosen =
          choices[row.key] ??
          (row.localKey ? choices[row.localKey] : undefined) ??
          row.known?.id
        const saved =
          props.recent.find((s) => s.id === chosen) ??
          props.recent.find(
            (s) =>
              s.catalogKey === row.key ||
              (row.localKey && s.catalogKey === row.localKey) ||
              sameSong(row, s),
          )
        const song = saved ?? (online && row.known)
        if (song)
          local.push({ ...song, catalogKey: row.key, credit: row.credit })
        else if (online) local.push(row)
      }
      const other = [...props.recent, ...(online ? picks : [])].filter(
        (s) =>
          matchesSaved(q, s) &&
          !rows.some((row) => sameSong(row, s) || s.catalogKey === row.key),
      )
      results.value = mergeResults(local, other)
      if (!online) return
      // Only debounce the network request. Local songs stay selectable throughout.
      timer = setTimeout(async () => {
        try {
          const { searchITunes } = await import('../itunes')
          const titles = await searchITunes(q, signal).catch(() => [])
          signal.throwIfAborted()
          if (titles.length) {
            const current = results.value
            const additions: Result[] = []
            for (const title of titles) {
              const saved = props.recent.find(
                (s) => s.id === choices[title.key],
              )
              if (
                current.some((s) => s.id === saved?.id || sameSong(title, s)) ||
                additions.some((s) => s.id === saved?.id || sameSong(title, s))
              )
                continue
              additions.push(saved ?? title)
            }
            // Preserve the active keyboard selection and instant local hits.
            const at = Math.max(3, selected.value + 1)
            results.value = [
              ...current.slice(0, at),
              ...additions,
              ...current.slice(at),
            ]
            return
          }
          const { searchSummaries, alternate } = await import('../versions')
          signal.throwIfAborted()
          const search = async (term: string) =>
            (await searchSummaries(term, signal)).filter(usable)
          let matches = await search(q)
          if (!matches.length && /\p{Script=Han}/u.test(q)) {
            const other = await alternate(q)
            if (other !== q) matches = await search(other)
          }
          if (!signal.aborted)
            results.value = mergeResults(
              results.value,
              matches.sort(
                (a, b) =>
                  Number(!!(b.hasSyncedLyrics || b.syncedLyrics)) -
                  Number(!!(a.hasSyncedLyrics || a.syncedLyrics)),
              ),
            )
        } catch {
          if (!signal.aborted && !results.value.length) failed.value = true
        } finally {
          if (!signal.aborted) searching.value = false
        }
      }, 500)
    } catch {
      if (!signal.aborted) failed.value = true
    } finally {
      if (!timer && !signal.aborted) searching.value = false
    }
  },
  { immediate: true },
)

function backToResults() {
  versions.value = undefined
  selected.value = -1
  if (panel.value) panel.value.scrollTop = 0
}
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
    if (visible.value && item) choose(item)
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
        placeholder="Song, pinyin or artist"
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
      <div class="results" ref="panel">
        <button
          v-if="versions"
          class="more"
          @mousedown.prevent
          @click="backToResults"
        >
          ← Back to results
        </button>
        <div id="suggestions" role="listbox" aria-label="Song suggestions">
          <div
            v-for="(s, i) in suggestions"
            :id="'suggestion-' + i"
            :key="s.id ?? s.key"
            role="option"
            class="entry"
            :aria-selected="selected === i"
            @mousedown.prevent
            @click="choose(s)"
          >
            <Cover :id="s.id ?? i + 1" :song="s.id === null ? undefined : s" />
            <span class="title"
              >{{ display(s.trackName)
              }}<small>{{
                display(('credit' in s && s.credit) || s.artistName)
              }}</small></span
            >
            <small v-if="s.duration">{{ time(s.duration) }}</small>
          </div>
        </div>
        <button
          v-if="candidates.length > limit"
          class="more"
          @mousedown.prevent
          @click="limit += 12"
        >
          Show more songs
        </button>
        <p
          role="status"
          v-if="failed || (!suggestions.length && !showSkeleton)"
        >
          {{
            failed
              ? 'Couldn’t load lyrics. Check your connection and try again.'
              : !online
                ? 'No saved songs match.'
                : versions
                  ? 'No lyrics found for ' +
                    display(versions.title.trackName) +
                    '.'
                  : 'No matches. Try another title or artist.'
          }}
        </p>
      </div>
      <div
        v-if="showSkeleton"
        class="search-skeleton"
        role="status"
        aria-label="Loading results"
      >
        <span aria-hidden="true"></span>
        <div>
          <span aria-hidden="true"></span>
          <span aria-hidden="true"></span>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.more {
  padding: 12px 16px;
  color: var(--accent);
  font-size: 14px;
}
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
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.results {
  overflow: auto;
  overscroll-behavior: contain;
}
.search-skeleton {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 16px;
  flex: none;
}
.search-skeleton div {
  flex: 1;
}
.search-skeleton span {
  display: block;
  height: 14px;
  width: min(65%, 180px);
  border-radius: 4px;
  background: #c2bdd02b;
}
.search-skeleton span + span {
  margin-top: 7px;
  width: min(40%, 110px);
  height: 10px;
}
.search-skeleton > span {
  width: 41px;
  height: 41px;
  border-radius: 11px;
}
@media (prefers-reduced-motion: no-preference) {
  .search-skeleton span {
    animation: pulse-search 1s ease-in-out infinite alternate;
  }
}
@keyframes pulse-search {
  from {
    opacity: 0.4;
  }
  to {
    opacity: 1;
  }
}
.entry small {
  white-space: normal;
  overflow-wrap: anywhere;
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
