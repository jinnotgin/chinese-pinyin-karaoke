<script setup lang="ts">
import { ref, watchEffect, onUnmounted, computed } from 'vue'
import {
  Settings,
  Library,
  Heart,
  ChevronRight,
  House,
  CloudOff,
  Trash2,
  Disc3,
} from '@lucide/vue'
import SettingsPage from './components/SettingsPage.vue'
import Cover from './components/Cover.vue'
import SongSearch from './components/SongSearch.vue'
import { display } from './preferences'
import Install from './components/Install.vue'
import Player from './components/Player.vue'
import {
  api,
  read,
  save,
  cache,
  cached,
  remove,
  demo,
  picks,
  time,
  type Song,
} from './catalog'
const song = ref<Song>(),
  query = ref(''),
  busy = ref(false),
  error = ref(''),
  notice = ref('')
const settingsOpen = ref(false)
const library = ref(false),
  favoritesOnly = ref(false)
const recent = ref(
  read<Song[]>(
    'recent',
    read<Song[]>('karaokeSearchHistory', []).map(
      ({ id, trackName, artistName, duration }) => ({
        id,
        trackName,
        artistName,
        duration,
      }),
    ),
  ),
)
const favorites = ref(read<number[]>('favorites', []))
const online = ref(navigator.onLine)
function connectivity() {
  online.value = navigator.onLine
}
const list = computed(() =>
  library.value
    ? recent.value.filter(
        (s) => !favoritesOnly.value || favorites.value.includes(s.id),
      )
    : picks,
)
function favorite(id: number) {
  favorites.value = favorites.value.includes(id)
    ? favorites.value.filter((i) => i !== id)
    : [...favorites.value, id]
  save('favorites', favorites.value)
}
async function forget(id: number) {
  await remove(id).catch(() => {})
  for (const prefix of ['timing', 'duration', 'corrections', 'resume'])
    save(prefix + ':' + id, null)
  recent.value = recent.value.filter((s) => s.id !== id)
  save('recent', recent.value)
  if (favorites.value.includes(id)) favorite(id)
}
let controller: AbortController
function go(params: string) {
  history.pushState({ inApp: true }, '', location.pathname + params)
  route()
}
function back() {
  if (history.state?.inApp) history.back()
  else {
    history.replaceState({}, '', location.pathname)
    route()
  }
}
function updateQuery(value: string) {
  query.value = value
  if (location.search)
    history.replaceState(history.state, '', location.pathname)
}
function openSuggestion(id: number) {
  history.replaceState(
    history.state,
    '',
    location.pathname + '?q=' + encodeURIComponent(query.value.trim()),
  )
  go('?song=' + id)
}
async function route() {
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  const p = new URLSearchParams(location.search)
  if (p.has('gemini_key')) {
    p.delete('gemini_key')
    history.replaceState(
      history.state,
      '',
      location.pathname + (p.size ? '?' + p : ''),
    )
  }
  settingsOpen.value = p.has('settings')
  window.scrollTo(0, 0)
  if (settingsOpen.value) return
  if (song.value && p.get('song') === String(song.value.id)) return
  library.value = p.has('library')
  query.value = p.get('q') || ''
  error.value = notice.value = ''
  song.value = undefined
  busy.value = true
  try {
    if (p.has('song')) {
      const id = Number(p.get('song'))
      const item: Song =
        id === 0
          ? demo
          : ((await cached(id).catch(() => undefined)) ??
            (await api('get/' + id, signal)))
      if (signal.aborted) return
      if (!item.syncedLyrics?.trim() && !item.plainLyrics?.trim()) {
        error.value = 'No lyrics for this recording. Try another version.'
        return
      }
      song.value = item
      if (id !== 0) {
        await cache(item).catch(() => {
          if (!signal.aborted) notice.value = 'Offline storage unavailable.'
        })
        if (signal.aborted) return
        const { trackName, artistName, duration, syncedLyrics } = item
        recent.value = [
          { id, trackName, artistName, duration, hasTiming: !!syncedLyrics },
          ...recent.value.filter((s) => s.id !== id),
        ]
        save('recent', recent.value)
      }
    }
  } catch {
    if (!signal.aborted)
      error.value =
        'Couldn’t reach LRCLIB. Check your connection or open your library.'
  } finally {
    if (!signal.aborted) busy.value = false
  }
}
watchEffect(() => {
  document.title =
    (settingsOpen.value
      ? 'Settings'
      : song.value
        ? display(song.value.trackName)
        : 'Mandarin karaoke') + ' · Pinyin K'
})
for (const event of ['online', 'offline'])
  window.addEventListener(event, connectivity)
window.addEventListener('popstate', route)
onUnmounted(() => {
  controller?.abort()
  window.removeEventListener('popstate', route)
  for (const e of ['online', 'offline'])
    window.removeEventListener(e, connectivity)
})
route()
</script>
<template>
  <SettingsPage v-if="settingsOpen" @back="back" />
  <Player
    v-show="!settingsOpen"
    :hidden-page="settingsOpen"
    @settings="go('?settings')"
    v-if="song"
    :key="song.id"
    :song="song"
    :notice="notice"
    :favorite="favorites.includes(song.id)"
    @back="back"
    @favorite="favorite(song.id)"
  />
  <div v-else-if="!settingsOpen" class="shell">
    <header class="row">
      <button class="brand" @click="go('')">
        <svg class="brand-mark" viewBox="0 0 128 128" aria-hidden="true">
          <rect width="128" height="128" rx="31" fill="var(--accent)" />
          <path
            fill="none"
            stroke="#17151e"
            stroke-width="12"
            stroke-linecap="round"
            d="M46 32H82M42 56Q50 47 67 47Q88 47 88 67V96M88 69C69 66 38 65 38 84C38 103 75 102 88 84"
          /></svg
        >Pinyin K
      </button>
      <button
        class="icon"
        :aria-label="library ? 'Home' : 'Library'"
        :title="library ? 'Home' : 'Library'"
        @click="go(library ? '' : '?library')"
      >
        <House v-if="library" /><Library v-else />
      </button>
      <button
        class="icon"
        aria-label="Settings"
        title="Settings"
        @click="go('?settings')"
      >
        <Settings />
      </button>
      <Install />
    </header>
    <main>
      <p v-if="!online" class="row">
        <CloudOff /> Offline · Open a saved song in Library
      </p>
      <SongSearch
        v-if="!library && !busy && !error"
        :model-value="query"
        @update:model-value="updateQuery"
        :recent="recent"
        :online="online"
        @select="openSuggestion"
      />
      <h1 v-if="library">Library</h1>
      <div v-if="library" class="tabs">
        <button
          :class="{ chosen: !favoritesOnly }"
          @click="favoritesOnly = false"
        >
          Recent</button
        ><button
          :class="{ chosen: favoritesOnly }"
          @click="favoritesOnly = true"
        >
          Favourites
        </button>
      </div>
      <p v-if="busy" role="status">Finding lyrics…</p>
      <div v-else-if="error" role="alert">
        <p>{{ error }}</p>
        <button class="soft" @click="back">Go back</button>
      </div>
      <template v-else>
        <div v-if="!library" class="row heading">
          <h2>Karaoke picks</h2>
        </div>
        <p v-if="library && !list.length">
          {{
            favoritesOnly
              ? 'Tap the heart on a song to save it here.'
              : 'Songs you open will appear here for offline use.'
          }}
        </p>
        <div class="track row" v-for="s in list" :key="s.id">
          <button class="entry" @click="go('?song=' + s.id)">
            <Cover :id="s.id" /><span class="title"
              >{{ display(s.trackName)
              }}<small>{{ display(s.artistName) }}</small></span
            >
            <small>{{ time(s.duration) }}</small><ChevronRight
              v-if="!library"
            />
          </button>
          <template v-if="library"
            ><button
              class="icon"
              aria-label="Favourite"
              @click="favorite(s.id)"
            >
              <Heart
                :fill="favorites.includes(s.id) ? 'currentColor' : 'none'"
              /></button
            ><button
              class="icon"
              aria-label="Remove from library"
              @click="forget(s.id)"
            >
              <Trash2 /></button
          ></template>
        </div>
      </template>
      <footer><Disc3 /> Lyrics by LRCLIB · Play music separately</footer>
    </main>
  </div>
</template>
