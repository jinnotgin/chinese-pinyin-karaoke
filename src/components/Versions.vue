<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { X } from '@lucide/vue'
import { time, type Song } from '../catalog'
import { display } from '../preferences'
import { discoveries } from '../musicbrainz'
const props = defineProps<{ song: Song }>()
const emit = defineEmits<{ close: []; select: [song: Song] }>()
const dialog = ref<HTMLDialogElement>()
const rows = shallowRef<Song[]>([])
const status = ref('')
const expanded = ref(false)
function label(s: Song) {
  const album = s.albumName?.trim()
  return display(
    album && !/^(null|undefined)$/i.test(album) ? album : s.trackName,
  )
}
const controller = new AbortController()
async function load() {
  status.value = 'Finding other versions…'
  try {
    const { titleFor, discoveredTitles } = await import('../search')
    const { versionsFor } = await import('../versions')
    const title = titleFor(
      props.song,
      (await discoveries()).flatMap(discoveredTitles),
    )
    const songs = await versionsFor(title, controller.signal)
    const seen = new Set<string>()
    rows.value = songs
      .filter((s) => {
        const key = JSON.stringify([
          label(s),
          s.artistName,
          s.duration,
          s.syncedLyrics,
          s.plainLyrics,
        ])
        if (seen.has(key)) return false
        seen.add(key)
        return s.id !== props.song.id
      })
      .map((s) => ({ ...s, catalogKey: props.song.catalogKey ?? title.key }))
    status.value = rows.value.length ? '' : 'No other versions found.'
  } catch {
    status.value =
      'Couldn’t load other versions. Your current lyrics are still available.'
  }
}
onMounted(() => {
  dialog.value?.showModal()
  load()
})
onUnmounted(() => controller.abort())
</script>
<template>
  <dialog ref="dialog" @close="emit('close')" @click.self="dialog?.close()">
    <section>
      <div class="row">
        <h2>Change version</h2>
        <button class="icon" aria-label="Close" @click="dialog?.close()">
          <X />
        </button>
      </div>
      <p class="green">
        Current · {{ label(song) }} ·
        {{ time(song.duration) }}
      </p>
      <p v-if="status" role="status">{{ status }}</p>
      <button
        v-for="s in expanded ? rows : rows.slice(0, 5)"
        :key="s.id"
        class="entry full"
        @click="emit('select', s)"
      >
        <span class="title"
          >{{ label(s)
          }}<small
            >{{ display(s.artistName) }} ·
            {{ s.syncedLyrics ? 'Synced' : 'Plain' }}</small
          ></span
        >{{ s.duration > 0 ? time(s.duration) : '—' }}
      </button>
      <button
        class="green full"
        v-if="!expanded && rows.length > 5"
        @click="expanded = true"
      >
        Show all versions
      </button>
    </section>
  </dialog>
</template>
<style scoped>
button.entry {
  padding: 12px 0;
  border-top: 1px solid #ffffff20;
  text-align: left;
}
.title {
  white-space: normal;
  overflow-wrap: anywhere;
}
p {
  font-size: 14px;
}
</style>
