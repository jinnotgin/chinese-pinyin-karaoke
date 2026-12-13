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
import { type Discovery, type Suggestion, type Title } from '../search'
import { read, picks, time, type Song } from '../catalog'
import { display } from '../preferences'
import { discoveries, findArtists, moreTitles } from '../musicbrainz'
import DiscoverArtist from './DiscoverArtist.vue'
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
const remote = shallowRef<Suggestion[]>([])
const cachedArtists = shallowRef<Discovery[]>([])
const extra = shallowRef<Title[]>([])
const ready = discoveries().then((rows) => (cachedArtists.value = rows))
async function addArtist(artist: Discovery) {
  await ready
  cachedArtists.value = [
    artist,
    ...cachedArtists.value.filter((a) => a.id !== artist.id),
  ]
}
watch(cachedArtists, async (rows) => {
  if (rows.length)
    extra.value = rows.flatMap((await import('../search')).discoveredTitles)
})
const limit = ref(12)
const panel = ref<HTMLElement>()
const versions = shallowRef<Title>()
const direct = ref(false)
const discovering = ref(false)
const catalogResults = ref(false)
const choices = read<Record<string, number>>('catalogChoices', {})
let previous: Suggestion[] = []
let resolving: AbortController | undefined
async function choose(item: Suggestion) {
  resolving?.abort()
  if (item.id !== null) {
    emit(
      'select',
      versions.value
        ? { ...item, catalogKey: versions.value.key }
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
    const { versionsFor } = await import('../versions')
    const { sameSong } = await import('../search')
    const results = await versionsFor(item, signal)
    if (signal.aborted) return
    if (results[0] && sameSong(item, results[0])) {
      emit('select', { ...results[0], catalogKey: item.key })
      return
    }
    previous = remote.value
    catalogResults.value = false
    versions.value = item
    if (panel.value) panel.value.scrollTop = 0
    remote.value = results
    selected.value = -1
  } catch {
    if (!signal.aborted) failed.value = true
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
onUnmounted(() => resolving?.abort())
function backToResults() {
  if (versions.value) {
    remote.value = previous
    catalogResults.value = true
  }
  reset()
}
function searchDirect() {
  reset()
  direct.value = true
}
function reset() {
  resolving?.abort()
  versions.value = undefined
  direct.value = false
  discovering.value = false
}
watch(query, reset)
watch(() => props.online, reset)
watch(visible, (show) => {
  if (!show) reset()
})
const loading = ref(false)
const failed = ref(false)

const suggestions = computed(() => {
  const candidates = remote.value
  const seen = new Set<number>()
  return candidates
    .filter((s) => {
      if (s.id === null) return true
      if (s.instrumental || seen.has(s.id)) return false
      seen.add(s.id)
      return true
    })
    .slice(0, limit.value)
})
watch(
  [
    () => query.value.trim(),
    visible,
    () => props.online,
    direct,
    discovering,
    extra,
  ],
  ([q, show, online, raw], _, cleanup) => {
    resolving?.abort()
    limit.value = 12
    if (panel.value) panel.value.scrollTop = 0
    selected.value = -1
    remote.value = []
    catalogResults.value = false
    failed.value = false
    loading.value = show && online && !discovering.value
    if (!show || discovering.value) return
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(
      async () => {
        try {
          const { compact, lookupCatalog, matchesSaved, sameSong } =
            await import('../search')
          if (signal.aborted) return
          if (!raw) {
            const rows = lookupCatalog(q, extra.value)
            const local = [...props.recent, ...(online ? picks : [])].filter(
              (s) => matchesSaved(q, s),
            )
            const found: Suggestion[] = []
            for (const row of rows) {
              const remembered =
                props.recent.find(
                  (s) => s.id === (choices[row.key] ?? row.known?.id),
                ) ??
                props.recent.find(
                  (s) => s.catalogKey === row.key || sameSong(row, s),
                )
              if (remembered) found.push({ ...remembered, catalogKey: row.key })
              else if (online)
                found.push(
                  row.known ? { ...row.known, catalogKey: row.key } : row,
                )
            }
            remote.value = [
              ...found,
              ...local.filter(
                (s) =>
                  !rows.some(
                    (row) => sameSong(row, s) || s.catalogKey === row.key,
                  ),
              ),
            ]
            if (remote.value.length) {
              catalogResults.value = true
              return
            }
          }
          if (!online) return
          const { searchLyrics, alternate } = await import('../versions')
          let matches = (await searchLyrics(q, signal)).filter(
            (s) => !s.instrumental,
          )
          if (!matches.length && !signal.aborted && /\p{Script=Han}/u.test(q)) {
            const other = await alternate(q)
            if (other !== q)
              matches = (await searchLyrics(other, signal)).filter(
                (s) => !s.instrumental,
              )
          }
          // Only import an unambiguous artist when song search has no results.
          if (!raw && !matches.length && !signal.aborted && q.length >= 2) {
            const artists = await findArtists(q, signal).catch(() => [])
            const exact = artists.filter((a) =>
              [a.name, ...a.aliases].some((n) => compact(n) === compact(q)),
            )
            if (
              exact.length === 1 &&
              !cachedArtists.value.some((a) => a.id === exact[0].id)
            ) {
              const artist = await moreTitles(
                exact[0],
                undefined,
                signal,
              ).catch(() => undefined)
              if (artist && !signal.aborted) await addArtist(artist)
            }
          }
          if (!signal.aborted)
            remote.value = [
              ...remote.value,
              ...matches.sort(
                (a, b) => Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics),
              ),
            ]
        } catch {
          if (!signal.aborted) failed.value = true
        } finally {
          if (!signal.aborted) loading.value = false
        }
      },
      raw ? 0 : 220,
    )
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
    <div v-show="visible" class="matches" ref="panel">
      <button
        v-if="versions || direct || discovering"
        class="more"
        @mousedown.prevent
        @click="backToResults"
      >
        ← Back to suggestions
      </button>
      <DiscoverArtist
        v-if="visible && online && discovering"
        :key="query"
        :query="query.trim()"
        :cached="cachedArtists"
        @added="addArtist"
      />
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
          <Cover
            :id="s.id ?? i + 1"
            :song="s.id === null || i >= 3 ? undefined : s"
          />
          <span class="title"
            >{{ display(s.trackName)
            }}<small
              >{{ display(s.artistName)
              }}{{
                s.id !== null && s.albumName ? ' · ' + s.albumName : ''
              }}</small
            ></span
          >
          <small>{{
            s.id === null
              ? ''
              : (s.syncedLyrics || s.hasTiming
                  ? 'Synced · '
                  : s.plainLyrics
                    ? 'Plain · '
                    : '') + time(s.duration)
          }}</small>
        </div>
      </div>
      <button
        v-if="suggestions.length === limit && remote.length > limit"
        class="more"
        @mousedown.prevent
        @click="limit += 12"
      >
        Show more songs
      </button>
      <button
        v-if="online && (catalogResults || versions) && !loading"
        class="more"
        @mousedown.prevent
        @click="searchDirect"
      >
        More results
      </button>
      <button
        v-if="
          online && !discovering && !versions && !loading && !catalogResults
        "
        class="more"
        @mousedown.prevent
        @click="discovering = true"
      >
        Find more artists
      </button>
      <p
        role="status"
        v-if="!discovering && (loading || failed || !suggestions.length)"
      >
        {{
          loading
            ? 'Searching…'
            : failed
              ? 'Couldn’t load lyrics. Check your connection and try again.'
              : !online
                ? 'No saved songs match.'
                : versions
                  ? 'No lyrics found for ' + versions.trackName + '.'
                  : 'No matches. Try another title or artist.'
        }}
      </p>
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
  overflow: auto;
  overscroll-behavior: contain;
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
