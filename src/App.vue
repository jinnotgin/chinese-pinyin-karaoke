<script setup lang="ts">
import { ref, shallowRef, watchEffect, onUnmounted, computed } from 'vue'
import {
  Settings,
  Heart,
  ArrowLeft,
  ChevronRight,
  House,
  CloudOff,
  Trash2,
  ListFilter,
  X,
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
  pending = ref<Song>(),
  error = ref(''),
  notice = ref('')
const playerSong = computed(() => song.value ?? pending.value)
const settingsOpen = ref(false)
const page = ref<'home' | 'recent' | 'favorites'>('home')
const pageTitle = computed(() =>
  page.value === 'favorites' ? 'Favourites' : 'Recent',
)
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
function loadFavorites() {
  const saved = read<Song[] | null>('favoriteSongs', null)
  if (saved) return saved
  // Older versions stored only IDs and relied on Recent for song details.
  const ids = new Set(read<number[]>('favorites', []))
  const songs = recent.value.filter((s) => ids.has(s.id))
  if (ids.size) save('favoriteSongs', songs)
  return songs
}
const favoriteSongs = ref(loadFavorites())
const favorites = computed(() => new Set(favoriteSongs.value.map((s) => s.id)))
const favoriteVisit = shallowRef<Song[]>([])
const favoriteFilter = ref('')
const matchSaved = shallowRef<typeof import('./search').matchesSaved>()
const online = ref(navigator.onLine)
function connectivity() {
  online.value = navigator.onLine
}
const sections = computed(() => {
  if (page.value === 'favorites') {
    const q = favoriteFilter.value.trim()
    const matches = matchSaved.value
    const songs =
      q && matches
        ? favoriteVisit.value.filter((s) => matches(q, s))
        : favoriteVisit.value
    return [{ title: pageTitle.value, songs, saved: true }]
  }
  if (page.value === 'recent')
    return [{ title: pageTitle.value, songs: recent.value, saved: true }]

  if (recent.value.length)
    return [{ title: 'Recent', songs: recent.value.slice(0, 6), saved: true }]
  return online.value
    ? [{ title: 'Karaoke picks', songs: picks, saved: false }]
    : []
})
function saveFavorite(item: Song, keep: boolean) {
  const others = favoriteSongs.value.filter((s) => s.id !== item.id)
  favoriteSongs.value = keep ? [item, ...others] : others
  save('favoriteSongs', favoriteSongs.value)
}
function songDetails(item: Song): Song {
  const { id, trackName, artistName, albumName, duration, catalogKey } = item
  return {
    id,
    trackName,
    artistName,
    albumName,
    duration,
    catalogKey,
    hasTiming: item.hasTiming ?? !!item.syncedLyrics,
  }
}
// An unhearted row can still be restored until this visit ends.
const pendingDeletes = new Set(read<number[]>('pendingDeletes', []))
function clearSong(id: number) {
  const choices = read<Record<string, number>>('catalogChoices', {})
  for (const key of Object.keys(choices))
    if (choices[key] === id) delete choices[key]
  save('catalogChoices', choices)
  for (const prefix of ['timing', 'duration', 'corrections', 'resume'])
    save(prefix + ':' + id, null)
  void remove(id).catch(() => {})
}
function finishDeletes(opening: number) {
  if (!pendingDeletes.size) return
  for (const id of pendingDeletes) {
    if (id === opening) continue
    if (!favorites.value.has(id) && !recent.value.some((s) => s.id === id))
      clearSong(id)
    pendingDeletes.delete(id)
  }
  save('pendingDeletes', [...pendingDeletes])
}
function favorite(item: Song) {
  saveFavorite(songDetails(item), !favorites.value.has(item.id))
  if (
    page.value === 'favorites' &&
    !recent.value.some((s) => s.id === item.id)
  ) {
    if (favorites.value.has(item.id)) pendingDeletes.delete(item.id)
    else pendingDeletes.add(item.id)
    save('pendingDeletes', [...pendingDeletes])
  }
}
function removeRecent(id: number) {
  recent.value = recent.value.filter((s) => s.id !== id)
  save('recent', recent.value)
  if (!favorites.value.has(id)) clearSong(id)
}
let retrySong: Song | undefined
let controller: AbortController
const year = new Date().getFullYear()
const commit = __COMMIT__
function go(params: string, preview?: Song) {
  history.pushState({ inApp: true }, '', location.pathname + params)
  route(preview)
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
function openSuggestion(item: Song) {
  history.replaceState(
    history.state,
    '',
    location.pathname + '?q=' + encodeURIComponent(query.value.trim()),
  )
  go('?song=' + item.id, item)
}
function changeVersion(item: Song) {
  history.replaceState(
    history.state,
    '',
    location.pathname + '?song=' + item.id,
  )
  route(item)
}
async function route(preview?: Song) {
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
  finishDeletes(p.has('song') ? Number(p.get('song')) : NaN)
  settingsOpen.value = p.has('settings')
  window.scrollTo(0, 0)
  if (settingsOpen.value) return
  if (song.value && p.get('song') === String(song.value.id)) return
  page.value = p.has('library')
    ? 'favorites'
    : p.has('recent')
      ? 'recent'
      : 'home'
  if (page.value === 'favorites') {
    // Heart changes replace the saved list. Keep this visit's rows in place.
    favoriteVisit.value = favoriteSongs.value
    favoriteFilter.value = ''
    void import('./search').then(({ matchesSaved }) => {
      matchSaved.value = matchesSaved
    })
  }
  query.value = p.get('q') || ''
  retrySong = undefined
  error.value = notice.value = ''
  song.value = undefined
  pending.value = undefined
  try {
    if (p.has('song')) {
      const id = Number(p.get('song'))
      if (!Number.isSafeInteger(id) || id < 0) {
        error.value = 'Invalid song link.'
        return
      }
      const known =
        preview ??
        recent.value.find((s) => s.id === id) ??
        favoriteSongs.value.find((s) => s.id === id) ??
        picks.find((s) => s.id === id)
      retrySong = known
      pending.value = known ?? {
        id,
        trackName: '',
        artistName: '',
        duration: 0,
      }
      let item: Song | undefined =
        id === 0
          ? demo
          : ((await cached(id).catch(() => undefined)) ??
            (preview?.id === id &&
            (preview.syncedLyrics?.trim() || preview.plainLyrics?.trim())
              ? preview
              : await api('get/' + id, signal).catch((e) => {
                  if (e.status !== 404 || !known?.catalogKey) throw e
                  return undefined
                })))
      // A bundled recording may disappear. Only replace it with the same song.
      if (
        !signal.aborted &&
        known?.catalogKey &&
        !item?.syncedLyrics?.trim() &&
        !item?.plainLyrics?.trim()
      ) {
        const { titleFor, sameSong } = await import('./search')
        const { versionsFor } = await import('./versions')
        const title = titleFor(known)
        const replacement = (await versionsFor(title, signal)).find((s) =>
          sameSong(title, s),
        )
        if (signal.aborted) return
        if (replacement) {
          changeVersion({ ...replacement, catalogKey: known.catalogKey })
          return
        }
      }
      if (signal.aborted) return
      if (!item || (!item.syncedLyrics?.trim() && !item.plainLyrics?.trim())) {
        error.value = 'No lyrics for this recording. Try another version.'
        return
      }
      const catalogKey = known?.catalogKey ?? item.catalogKey
      if (catalogKey) {
        item.catalogKey = catalogKey
        save('catalogChoices', {
          ...read('catalogChoices', {}),
          [catalogKey]: item.id,
        })
      }
      song.value = item
      pending.value = undefined
      if (id !== 0) {
        await cache(item).catch(() => {
          if (!signal.aborted) notice.value = 'Offline storage unavailable.'
        })
        if (signal.aborted) return
        const details = songDetails(item)
        recent.value = [details, ...recent.value.filter((s) => s.id !== id)]
        save('recent', recent.value)
        if (favorites.value.has(id)) saveFavorite(details, true)
      }
    }
  } catch {
    if (!signal.aborted)
      error.value =
        'Couldn’t load lyrics. Check your connection or try a recent song.'
  } finally {
    if (!signal.aborted) pending.value = undefined
  }
}
watchEffect(() => {
  const section = settingsOpen.value
    ? 'Settings'
    : song.value
      ? display(song.value.trackName)
      : page.value === 'home'
        ? ''
        : pageTitle.value
  document.title = section ? section + ' · Pinyin K' : 'Pinyin K'
})
for (const event of ['online', 'offline'])
  window.addEventListener(event, connectivity)
function onPopState() {
  route()
}
window.addEventListener('popstate', onPopState)
onUnmounted(() => {
  controller?.abort()
  window.removeEventListener('popstate', onPopState)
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
    @version="changeVersion"
    v-if="playerSong"
    :key="playerSong.id"
    :song="playerSong"
    :fetching="!!pending"
    :notice="notice"
    :favorite="favorites.has(playerSong.id)"
    @back="back"
    @favorite="favorite(playerSong)"
  />
  <div v-else-if="!settingsOpen" class="shell">
    <header class="row">
      <button class="brand" @click="go('')">
        <svg class="brand-mark" viewBox="0 0 128 128" aria-hidden="true">
          <use href="/icon.svg#mark" color="var(--accent)" />
        </svg>
        Pinyin K
      </button>
      <button
        class="icon"
        :aria-label="page === 'home' ? 'Favourites' : 'Home'"
        :title="page === 'home' ? 'Favourites' : 'Home'"
        @click="go(page === 'home' ? '?library' : '')"
      >
        <Heart v-if="page === 'home'" /><House v-else />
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
        <CloudOff />
        {{
          recent.length || favoriteSongs.length
            ? 'Offline · Open a saved song'
            : 'Offline · Connect to search for songs'
        }}
      </p>
      <p v-if="page === 'home' && !error" class="tagline">
        Sing along to Mandarin songs with pinyin lyrics.
      </p>
      <SongSearch
        v-if="page === 'home' && !error"
        :model-value="query"
        @update:model-value="updateQuery"
        :recent="recent"
        :online="online"
        @select="openSuggestion"
      />
      <div v-if="error" role="alert">
        <p>{{ error }}</p>
        <div class="row">
          <button class="primary" @click="route(retrySong)">Try again</button>
          <button class="soft" @click="back">Go back</button>
        </div>
      </div>
      <template v-else>
        <section
          v-for="section in sections"
          :key="section.title"
          :aria-label="section.title"
        >
          <div v-if="page === 'home'" class="row heading">
            <h2>{{ section.title }}</h2>
            <button
              v-if="section.saved"
              class="green see-all"
              @click="go('?recent')"
            >
              See all <ChevronRight />
            </button>
          </div>
          <div v-else class="row page-heading">
            <button class="icon" aria-label="Back to Home" @click="back">
              <ArrowLeft />
            </button>
            <h1>{{ section.title }}</h1>
          </div>
          <div
            v-if="page === 'favorites' && favoriteVisit.length"
            class="favorite-filter row"
          >
            <ListFilter class="green" aria-hidden="true" />
            <input
              v-model="favoriteFilter"
              type="search"
              aria-label="Filter favourites by song, artist or pinyin"
              placeholder="Filter favourites"
              autocomplete="off"
              spellcheck="false"
            />
            <small aria-live="polite"
              >{{ section.songs.length }} / {{ favoriteVisit.length }}</small
            >
            <button
              v-if="favoriteFilter"
              class="icon"
              aria-label="Clear favourites filter"
              @click="favoriteFilter = ''"
            >
              <X />
            </button>
          </div>
          <p
            v-if="
              !section.songs.length && favoriteFilter && page === 'favorites'
            "
            role="status"
          >
            No favourites match this filter.
          </p>
          <p v-else-if="!section.songs.length">
            {{
              page === 'favorites'
                ? 'Tap the heart on a song to save it here.'
                : 'Songs you open will appear here.'
            }}
          </p>
          <div class="track row" v-for="s in section.songs" :key="s.id">
            <button class="entry" @click="go('?song=' + s.id, s)">
              <Cover :id="s.id" :song="s" />
              <span class="title"
                >{{ display(s.trackName)
                }}<small>{{ display(s.artistName) }}</small></span
              >
              <small>{{ time(s.duration) }}</small>
              <ChevronRight v-if="!section.saved" />
            </button>
            <button
              v-if="section.saved"
              class="icon"
              :class="{ green: favorites.has(s.id) }"
              :aria-label="'Favourite ' + display(s.trackName)"
              :aria-pressed="favorites.has(s.id)"
              @click="favorite(s)"
            >
              <Heart :fill="favorites.has(s.id) ? 'currentColor' : 'none'" />
            </button>
            <button
              v-if="page === 'recent'"
              class="icon"
              :aria-label="'Remove ' + display(s.trackName) + ' from Recent'"
              @click="removeRecent(s.id)"
            >
              <Trash2 />
            </button>
          </div>
        </section>
      </template>
      <footer>
        <p class="credits">
          <span>
            Lyrics from
            <a href="https://lrclib.net/" target="_blank" rel="noopener"
              >LRCLIB</a
            >
          </span>
          <span>
            Song data from
            <a href="https://itunes.apple.com/" target="_blank" rel="noopener"
              >iTunes</a
            >
            and
            <a href="https://musicbrainz.org/" target="_blank" rel="noopener"
              >MusicBrainz</a
            >
          </span>
          <span>
            Artwork from
            <a
              href="https://coverartarchive.org/"
              target="_blank"
              rel="noopener"
              >Cover Art Archive</a
            >
          </span>
        </p>
        <p>
          <span
            >Made by
            <a href="https://jinn.me" target="_blank" rel="noopener">Jin</a>
            · © {{ year }}</span
          >
          <a
            v-if="commit"
            class="version"
            href="https://github.com/jinnotgin/chinese-pinyin-karaoke"
            target="_blank"
            rel="noopener"
            :aria-label="
              'View project on GitHub (version ' + commit.slice(0, 7) + ')'
            "
            >{{ commit.slice(0, 7) }}</a
          >
        </p>
      </footer>
    </main>
  </div>
</template>
