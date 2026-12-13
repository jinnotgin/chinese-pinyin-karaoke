<script setup lang="ts">
import { picks, type Song } from '../catalog'
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { coverGroup, coverImage } from '../musicbrainz'
const {
  id,
  song,
  allowFetch = false,
} = defineProps<{ id: number; song?: Song; allowFetch?: boolean }>()
const element = ref<HTMLElement>()
const visible = ref(false)
const online = ref(navigator.onLine)
const src = ref('')
const loaded = ref(false)
function connectivity() {
  online.value = navigator.onLine
}
const observer = new IntersectionObserver(
  ([entry]) => (visible.value = entry.isIntersecting),
)
onMounted(() => {
  observer.observe(element.value!)
  window.addEventListener('online', connectivity)
  window.addEventListener('offline', connectivity)
})
onUnmounted(() => {
  observer.disconnect()
  window.removeEventListener('online', connectivity)
  window.removeEventListener('offline', connectivity)
})
watch([() => song, visible, online], ([item, show, connected], _, cleanup) => {
  loaded.value = false
  src.value = ''
  if (!show || !item?.id) return
  const controller = new AbortController()
  const timer = setTimeout(
    async () => {
      const group = await coverGroup(item, controller.signal, allowFetch).catch(
        () => null,
      )
      if (!group || controller.signal.aborted) return
      const image = await coverImage(group, allowFetch).catch(() => null)
      if (!image || controller.signal.aborted) return
      src.value = typeof image === 'string' ? image : URL.createObjectURL(image)
    },
    connected && allowFetch ? 450 : 0,
  )
  cleanup(() => {
    if (src.value.startsWith('blob:')) URL.revokeObjectURL(src.value)
    clearTimeout(timer)
    controller.abort()
  })
})
const colors = [
  ['#29204b', '#fe817d', '#ffeba2'],
  ['#11164c', '#7597eb', '#e1f7ff'],
  ['#571338', '#fd94b4', '#fee5a5'],
  ['#0c3937', '#61bd9e', '#d0fe91'],
  ['#4d2330', '#e2aa65', '#fff7b7'],
]
const [a, b, c] =
  colors[
    Math.max(
      0,
      picks.findIndex((s) => s.id === id),
    ) || id % 5
  ]
</script>
<template>
  <span
    class="art"
    ref="element"
    :style="{
      background: 'linear-gradient(160deg,' + a + ',' + b + ' 70%,' + a + ')',
    }"
  >
    <img
      v-if="src"
      v-show="loaded"
      :src="src"
      alt=""
      referrerpolicy="no-referrer"
      @load="loaded = true"
      @error="loaded = false" />
    <svg v-show="!loaded" viewBox="0 0 100 100" aria-hidden="true">
      <circle :cx="id % 2 ? 34 : 66" :cy="id % 3 ? 42 : 55" r="22" :fill="c" />
      <path
        :fill="a"
        opacity=".55"
        d="M0 58L17 45L29 51L42 48L58 61L80 50L100 42V76H0Z"
      />
      <path
        :fill="a"
        d="M0 43L26 57L36 59L59 71L81 62L100 60V74H0ZM0 100V78L23 82L44 93L71 81L100 76V100Z"
      />
      <path
        :stroke="c"
        opacity=".7"
        d="M24 76h41m-31 3h38m-43 2h26m-16 3h24m-18 3h9"
      /></svg
  ></span>
</template>
<style>
.art {
  display: block;
  width: 52px;
  flex: none;
  aspect-ratio: 1;
  border-radius: 11px;
  overflow: hidden;
}
.art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.art svg {
  width: 100%;
  height: auto;
}
</style>
