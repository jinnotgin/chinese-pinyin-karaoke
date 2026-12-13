<script setup lang="ts">
import { ref, shallowRef, onUnmounted, onMounted } from 'vue'
import type { Artist, Discovery } from '../search'
import { findArtists, moreTitles } from '../musicbrainz'
const props = defineProps<{ query: string; cached: Discovery[] }>()
const emit = defineEmits<{ added: [artist: Discovery] }>()
const results = shallowRef<Artist[]>([])
const message = ref('')
const busy = ref(false)
const controller = new AbortController()
onMounted(() => discover())
onUnmounted(() => controller.abort())
function saved(a: Artist) {
  return props.cached.find((x) => x.id === a.id)
}
function action(a: Artist) {
  const data = saved(a)
  return !data ? 'Add songs' : data.offset < data.total ? 'Load more' : 'Added'
}
async function discover(artist?: Artist) {
  if (busy.value) return
  busy.value = true
  message.value = artist ? 'Loading recordings…' : 'Finding artists…'
  try {
    if (!artist) {
      results.value = await findArtists(props.query, controller.signal)
      message.value = results.value.length
        ? 'Choose an artist to add songs to local search.'
        : 'No additional artists found.'
    } else {
      const data = await moreTitles(artist, saved(artist), controller.signal)
      emit('added', data)
      message.value =
        Object.keys(data.titles).length +
        ' titles available. Search by song or artist.'
    }
  } catch {
    message.value = 'Artist search unavailable. Try again later.'
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <button
    v-if="!results.length && !busy"
    class="more"
    @mousedown.prevent
    :disabled="busy"
    @click="discover()"
  >
    Retry artist search
  </button>
  <p role="status" v-if="message">{{ message }}</p>
  <button
    class="more"
    v-for="a in results"
    :key="a.id"
    @mousedown.prevent
    :disabled="busy || action(a) === 'Added'"
    @click="discover(a)"
  >
    {{ a.name }} {{ a.detail }} · {{ action(a) }}
  </button>
</template>
<style scoped>
button,
p {
  display: block;
  padding: 10px 16px;
  font-size: 14px;
  text-align: left;
}
button {
  color: var(--accent);
}
button:disabled {
  color: var(--dim);
}
</style>
