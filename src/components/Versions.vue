<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { Check } from '@lucide/vue'
import { time, type Song } from '../catalog'
import { lyricsMeta } from '../lyrics'
import { display } from '../preferences'
import { discoveries } from '../musicbrainz'

interface Entry {
  song: Song
  title: string
  meta: string
  delta: string
}

const props = defineProps<{ song: Song }>()
const emit = defineEmits<{ close: []; select: [song: Song] }>()
const rows = shallowRef<Entry[]>([])
const loading = ref(true)
const status = ref('')
const expanded = ref(false)

function albumOrTrack(s: Song, sameTrack: boolean) {
  const album = s.albumName?.trim()
  const valid = album && !/^(null|undefined)$/i.test(album) ? album : ''
  return display(sameTrack && valid ? valid : s.trackName)
}
function summary(s: Song, artist?: string) {
  const { timed, startsAt, lines } = lyricsMeta(s)
  const parts: string[] = []
  if (artist) parts.push(artist)
  parts.push(
    timed && startsAt !== null ? 'Starts ' + time(startsAt) : 'Untimed',
  )
  if (lines) parts.push(lines + (lines === 1 ? ' line' : ' lines'))
  return parts.join(' · ')
}
function durationDelta(s: Song) {
  if (!(s.duration > 0 && props.song.duration > 0)) return ''
  const diff = Math.round(s.duration - props.song.duration)
  if (!diff) return ''
  return (diff > 0 ? '+' : '−') + Math.abs(diff) + 's'
}

const currentEntry = computed<Entry>(() => ({
  song: props.song,
  title: albumOrTrack(props.song, true),
  meta: summary(props.song),
  delta: '',
}))
const visible = computed(() =>
  expanded.value ? rows.value : rows.value.slice(0, 5),
)

const controller = new AbortController()
async function load() {
  loading.value = true
  status.value = ''
  try {
    const { compact, titleFor, discoveredTitles } = await import('../search')
    const { versionsFor } = await import('../versions')
    const title = titleFor(
      props.song,
      (await discoveries()).flatMap(discoveredTitles),
    )
    const songs = await versionsFor(title, controller.signal)
    if (controller.signal.aborted) return
    const currentTrack = compact(props.song.trackName)
    const currentArtist = compact(props.song.artistName)
    const seen = new Set<string>()
    rows.value = songs
      .filter((s) => {
        const sameTrack = compact(s.trackName) === currentTrack
        const key = JSON.stringify([
          albumOrTrack(s, sameTrack),
          s.artistName,
          s.duration,
          s.syncedLyrics,
          s.plainLyrics,
        ])
        if (seen.has(key)) return false
        seen.add(key)
        return s.id !== props.song.id
      })
      .map((s) => {
        const song = { ...s, catalogKey: props.song.catalogKey ?? title.key }
        const sameTrack = compact(s.trackName) === currentTrack
        const otherArtist =
          compact(s.artistName) !== currentArtist
            ? display(s.artistName)
            : undefined
        return {
          song,
          title: albumOrTrack(s, sameTrack),
          meta: summary(s, otherArtist),
          delta: durationDelta(s),
        }
      })
    if (!rows.value.length) status.value = 'No other versions found.'
  } catch {
    if (!controller.signal.aborted)
      status.value =
        'Couldn’t load other versions. Your current lyrics are still available.'
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
  }
}
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  load()
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  controller.abort()
})
</script>
<template>
  <section class="versions" role="dialog" aria-label="Change version">
    <div class="list">
      <button
        class="entry full current"
        aria-current="true"
        @click="emit('close')"
      >
        <span class="check" aria-hidden="true"><Check /></span>
        <span class="title"
          >{{ currentEntry.title }}<small>{{ currentEntry.meta }}</small></span
        >
        <span class="dur">{{
          song.duration > 0 ? time(song.duration) : '—'
        }}</span>
      </button>
      <template v-if="loading">
        <div v-for="n in 2" :key="n" class="entry skeleton" aria-hidden="true">
          <span class="check"></span>
          <span class="bars"><i></i><i></i></span>
          <span class="bar-dur"></span>
        </div>
      </template>
      <template v-else>
        <button
          v-for="item in visible"
          :key="item.song.id"
          class="entry full"
          @click="emit('select', item.song)"
        >
          <span class="check" aria-hidden="true"></span>
          <span class="title"
            >{{ item.title }}<small>{{ item.meta }}</small></span
          >
          <span class="dur"
            >{{ item.song.duration > 0 ? time(item.song.duration) : '—'
            }}<small v-if="item.delta">{{ item.delta }}</small></span
          >
        </button>
        <p v-if="status" class="status" role="status">{{ status }}</p>
      </template>
    </div>
    <button
      v-if="!loading && !expanded && rows.length > 5"
      class="more full"
      @click="expanded = true"
    >
      Show all {{ rows.length + 1 }} versions
    </button>
  </section>
</template>
<style scoped>
.versions {
  position: absolute;
  top: calc(100% - 8px);
  left: 20px;
  width: min(calc(100% - 40px), 420px);
  max-height: min(62dvh, 420px);
  display: flex;
  flex-direction: column;
  background: color-mix(in srgb, var(--backdrop) 35%, #17171c);
  border: 1px solid #ffffff1c;
  border-radius: 16px;
  box-shadow: 0 16px 38px #000b;
  overflow: hidden;
  z-index: 4;
}
.list {
  overflow: auto;
  overscroll-behavior: contain;
}
.entry {
  padding: 10px 14px;
  gap: 10px;
  border-bottom: 1px solid #ffffff12;
  text-align: left;
}
.entry:last-child {
  border-bottom: 0;
}
.entry.current {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}
@media (hover: hover) and (pointer: fine) {
  button.entry:hover {
    background: var(--control);
    filter: none;
  }
  button.entry.current:hover {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
}
.entry.current .title {
  color: var(--accent);
}
.check {
  width: 16px;
  height: 16px;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
}
.check svg {
  width: 15px;
  height: 15px;
}
.title {
  font-size: 15px;
  font-weight: 500;
  white-space: normal;
  overflow-wrap: anywhere;
}
.title small {
  font-size: 12px;
  font-weight: 500;
  margin-top: 2px;
}
.dur {
  flex: none;
  text-align: right;
  font-size: 13px;
  font-weight: 550;
  font-variant-numeric: tabular-nums;
  color: var(--dim);
}
.dur small {
  font-size: 11px;
  font-weight: 500;
  margin-top: 1px;
  opacity: 0.8;
}
.more {
  flex: none;
  justify-content: flex-start;
  padding: 11px 14px 11px 40px;
  font-size: 13px;
  color: var(--accent);
  background: #ffffff06;
  border-top: 1px solid #ffffff14;
}
.status {
  margin: 0;
  padding: 12px 14px 12px 40px;
  font-size: 13px;
}
.skeleton {
  pointer-events: none;
}
.bars {
  flex: 1;
  display: grid;
  gap: 6px;
}
.bars i,
.bar-dur {
  display: block;
  height: 12px;
  border-radius: 4px;
  background: #c2bdd02b;
}
.bars i:first-child {
  width: 58%;
}
.bars i:last-child {
  width: 42%;
  height: 10px;
}
.bar-dur {
  width: 30px;
}
@media (prefers-reduced-motion: no-preference) {
  .skeleton i,
  .bar-dur {
    animation: pulse-versions 1s ease-in-out infinite alternate;
  }
}
@keyframes pulse-versions {
  from {
    opacity: 0.4;
  }
  to {
    opacity: 1;
  }
}
@media (max-width: 540px) {
  .versions {
    top: calc(100% - 2px);
    left: 8px;
    right: 8px;
    width: auto;
  }
}
</style>
