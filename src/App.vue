<script setup lang="ts">
import { ref, watchEffect, onUnmounted, computed } from 'vue'
import {
  Settings,
  Heart,
  ArrowLeft,
  ChevronRight,
  House,
  CloudOff,
  Trash2,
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
const favorites = ref(read<number[]>('favorites', []))
const online = ref(navigator.onLine)
function connectivity() {
  online.value = navigator.onLine
}
const sections = computed(() => {
  if (page.value === 'favorites') {
    const songs = recent.value.filter((s) => favorites.value.includes(s.id))
    return [{ title: pageTitle.value, songs, saved: true }]
  }
  if (page.value === 'recent')
    return [{ title: pageTitle.value, songs: recent.value, saved: true }]

  if (recent.value.length)
    return [{ title: 'Recent', songs: recent.value.slice(0, 3), saved: true }]
  return online.value
    ? [{ title: 'Karaoke picks', songs: picks, saved: false }]
    : []
})
function favorite(id: number) {
  favorites.value = favorites.value.includes(id)
    ? favorites.value.filter((i) => i !== id)
    : [...favorites.value, id]
  save('favorites', favorites.value)
}
async function forget({ id, trackName }: Song) {
  if (
    !confirm(
      `Remove “${display(trackName)}” from this device? This also deletes its offline lyrics, favourite, timing and pronunciation edits.`,
    )
  )
    return
  const choices = read<Record<string, number>>('catalogChoices', {})
  for (const key of Object.keys(choices))
    if (choices[key] === id) delete choices[key]
  save('catalogChoices', choices)
  await remove(id).catch(() => {})
  for (const prefix of ['timing', 'duration', 'corrections', 'resume'])
    save(prefix + ':' + id, null)
  recent.value = recent.value.filter((s) => s.id !== id)
  save('recent', recent.value)
  if (favorites.value.includes(id)) favorite(id)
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
  settingsOpen.value = p.has('settings')
  window.scrollTo(0, 0)
  if (settingsOpen.value) return
  if (song.value && p.get('song') === String(song.value.id)) return
  page.value = p.has('library')
    ? 'favorites'
    : p.has('recent')
      ? 'recent'
      : 'home'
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
        const { trackName, artistName, albumName, duration, syncedLyrics } =
          item
        recent.value = [
          {
            id,
            trackName,
            artistName,
            albumName,
            duration,
            catalogKey,
            hasTiming: !!syncedLyrics,
          },
          ...recent.value.filter((s) => s.id !== id),
        ]
        save('recent', recent.value)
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
  document.title =
    (settingsOpen.value
      ? 'Settings'
      : song.value
        ? display(song.value.trackName)
        : page.value === 'home'
          ? 'Mandarin karaoke'
          : pageTitle.value) + ' · Pinyin K'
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
    :favorite="favorites.includes(playerSong.id)"
    @back="back"
    @favorite="favorite(playerSong.id)"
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
          recent.length
            ? 'Offline · Open a saved song'
            : 'Offline · Connect to search for songs'
        }}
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
          <p v-if="!section.songs.length">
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
              :class="{ green: favorites.includes(s.id) }"
              :aria-label="'Favourite ' + display(s.trackName)"
              :aria-pressed="favorites.includes(s.id)"
              @click="favorite(s.id)"
            >
              <Heart
                :fill="favorites.includes(s.id) ? 'currentColor' : 'none'"
              />
            </button>
            <button
              v-if="page === 'recent'"
              class="icon"
              :aria-label="
                'Remove ' + display(s.trackName) + ' from this device'
              "
              @click="forget(s)"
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
            <a href="https://musicbrainz.org/" target="_blank" rel="noopener"
              >MusicBrainz</a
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
