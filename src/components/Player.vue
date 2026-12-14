<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from 'vue'
import {
  ArrowLeft,
  ChevronDown,
  Heart,
  Timer,
  Settings,
  Play,
  Pause,
  AudioLines,
  TriangleAlert,
  RotateCcw,
  X,
  Undo2,
  Redo2,
  LocateFixed,
  Pencil,
  Check,
} from '@lucide/vue'
import { prefs, display } from '../preferences'
import Versions from './Versions.vue'
import Cover from './Cover.vue'
import { read, save, time, type Song } from '../catalog'
import {
  lyricPhrases,
  timeline,
  current,
  lrcFile,
  pronunciation,
  type Token,
} from '../lyrics'
const { song, favorite, notice, hiddenPage, fetching } = defineProps<{
  fetching: boolean
  song: Song
  favorite: boolean
  notice: string
  hiddenPage: boolean
}>()
const emit = defineEmits(['back', 'favorite', 'settings', 'version'])
const choosing = ref(false)
const settings = ref<HTMLDialogElement>(),
  edit = ref<HTMLDialogElement>(),
  scroll = ref<HTMLElement>()
watch(
  () => hiddenPage,
  (hidden) => {
    if (!hidden) nextTick(reflow)
  },
)
const length = ref(read('duration:' + song.id, 0))
const original = computed(() => timeline(song, length.value))
const saved = ref(read<number[]>('timing:' + song.id, []))
const custom = computed(
  () =>
    saved.value.length > 0 &&
    saved.value.length === original.value.lines.length,
)
const track = computed(() => {
  const t = original.value
  if (!custom.value) return t
  return {
    ...t,
    lines: t.lines.map((line, i) => ({ ...line, at: saved.value[i] })),
  }
})
const marking = ref(false),
  marks = ref<number[]>([])
function startTiming() {
  settings.value?.close()
  editing.value = false
  pause()
  seek(0)
  marks.value = []
  marking.value = true
}
function stamp() {
  if (!running.value) {
    toggle()
    return
  }
  if (position.value <= (marks.value.at(-1) ?? -1)) return
  marks.value.push(position.value)
  if (marks.value.length === track.value.lines.length) {
    saved.value = marks.value
    save('timing:' + song.id, saved.value)
    marking.value = false
  }
}
function resetTiming() {
  saved.value = []
  save('timing:' + song.id, [])
}
function download() {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([lrcFile(track.value.lines)], {
      type: 'text/plain;charset=utf-8',
    }),
  )
  a.download = song.trackName + '.lrc'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const position = ref(0),
  running = ref(false),
  detached = ref(false)
const index = computed(() =>
  marking.value
    ? marks.value.length
    : current(track.value.lines, position.value, prefs.value.lyricLead),
)
const phrases = ref<ReturnType<typeof lyricPhrases>[]>([]),
  loading = ref(true),
  warning = ref(''),
  status = ref('')
const timingLabel = computed(() => {
  if (fetching) return ''
  if (marking.value) return 'Tap at each line start'
  if (custom.value) return 'Your timing'
  return track.value.exact ? '' : 'Estimated timing'
})
const message = computed(() =>
  fetching
    ? 'Loading lyrics…'
    : loading.value
      ? 'Loading pinyin…'
      : warning.value || status.value || notice,
)
const showMusicTip = computed(
  () => !message.value && !prefs.value.musicTipDismissed,
)
const changes = ref(read<Record<string, string>>('corrections:' + song.id, {}))
const editing = ref(false),
  word = ref(''),
  key = ref(''),
  character = ref('')
let anchor = 0,
  timer = 0,
  worker: Worker | undefined,
  lock: WakeLockSentinel | undefined
async function wake() {
  if (document.hidden || !running.value || !navigator.wakeLock) return
  try {
    const acquired = await navigator.wakeLock.request('screen')
    if (running.value) lock = acquired
    else acquired.release()
  } catch {
    /* unavailable in power saving mode */
  }
}
function pause() {
  running.value = false
  cancelAnimationFrame(timer)
  lock?.release()
  lock = undefined
}
function tick() {
  const elapsed = (performance.now() - anchor) / 1000
  position.value = Math.min(track.value.duration, elapsed)
  if (position.value >= track.value.duration) pause()
  else timer = requestAnimationFrame(tick)
}
function toggle() {
  if (running.value) {
    pause()
    return
  }
  if (position.value >= track.value.duration) {
    seek(0)
    marks.value = []
  }
  follow()
  anchor = performance.now() - position.value * 1000
  running.value = true
  wake()
  tick()
}
function sync(t: number) {
  if (t >= track.value.duration) {
    status.value = 'Outside song duration'
    return
  }
  status.value = ''
  prefs.value.syncTipDismissed = true
  seek(t)
  if (!running.value) toggle()
}
function seek(t: number) {
  position.value = Math.max(0, Math.min(track.value.duration, t))
  anchor = performance.now() - position.value * 1000
  follow()
}
function center(smooth = true) {
  const container = scroll.value
  const line = container?.children[Math.max(index.value, 0)] as
    HTMLElement | undefined
  if (!container || !line) return
  container.scrollTo({
    top: line.offsetTop + line.offsetHeight / 2 - container.clientHeight / 2,
    behavior:
      smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'smooth'
        : 'instant',
  })
}
function follow() {
  detached.value = false
  nextTick(() => center())
}
watch(
  index,
  () => {
    if (!detached.value) center()
  },
  { flush: 'post' },
)
watch(prefs, () => nextTick(() => center(false)), { deep: true })
function changeLength(e: Event) {
  const n = (e.target as HTMLInputElement).valueAsNumber
  if (n >= 1 && Number.isFinite(n)) {
    resetTiming()
    length.value = n
    save('duration:' + song.id, n)
    seek(position.value)
  }
}
function select(i: number, j: number, t: Token) {
  if (!editing.value || !t.py) return
  key.value = i + '-' + j
  word.value = changes.value[key.value] ?? t.py
  character.value = t[prefs.value.script]
  edit.value?.showModal()
}
function correct(reset = false) {
  if (reset) delete changes.value[key.value]
  else if (word.value.trim())
    changes.value[key.value] = word.value.trim().toLowerCase()
  save('corrections:' + song.id, changes.value)
  edit.value?.close()
}
function remember() {
  if (fetching || marking.value) return
  save(
    'resume:' + song.id,
    position.value >= track.value.duration ? 0 : position.value,
  )
}
function reflow() {
  if (!detached.value) center(false)
}
let deadline: number
function stopProcessing() {
  clearTimeout(deadline)
  worker?.terminate()
  worker = undefined
}
function finishProcessing(result?: { tokens: Token[][]; expanded: boolean }) {
  if (!loading.value) return
  stopProcessing()
  if (result) {
    phrases.value = result.tokens.map(lyricPhrases)
    if (!result.expanded) warning.value = 'Basic dictionary only'
  } else {
    warning.value = 'Pinyin unavailable · Showing plain lyrics'
  }
  loading.value = false
  nextTick(reflow)
}
function prepareLyrics() {
  position.value = Math.min(track.value.duration, read('resume:' + song.id, 0))
  const fallback = () => finishProcessing()
  try {
    worker = new Worker(new URL('../pinyin.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.onmessage = ({ data }) => finishProcessing(data)
    worker.onerror = worker.onmessageerror = fallback
    deadline = window.setTimeout(fallback, 15000)
    worker.postMessage(track.value.lines.map((l) => l.text))
  } catch {
    fallback()
  }
}
watch(
  () => fetching,
  (pending) => {
    if (!pending) prepareLyrics()
  },
  { immediate: true },
)
onMounted(() => {
  window.addEventListener('pagehide', remember)
  window.addEventListener('resize', reflow)
  document.addEventListener('visibilitychange', wake)
  nextTick(reflow)
})
onUnmounted(() => {
  remember()
  window.removeEventListener('pagehide', remember)
  pause()
  stopProcessing()
  window.removeEventListener('resize', reflow)
  document.removeEventListener('visibilitychange', wake)
})
function cancelTiming() {
  marking.value = false
  pause()
}
function restart() {
  seek(0)
  marks.value = []
}
function toggleVersions() {
  if (choosing.value) {
    choosing.value = false
    return
  }
  pause()
  choosing.value = true
}
function openTiming() {
  choosing.value = false
  settings.value?.showModal()
}
function goBack() {
  choosing.value = false
  emit('back')
}
function openSettings() {
  choosing.value = false
  emit('settings')
}
function pickVersion(item: Song) {
  choosing.value = false
  emit('version', item)
}
function toggleEditing() {
  pause()
  editing.value = !editing.value
}
</script>
<template>
  <div class="player">
    <div v-if="choosing" class="versions-backdrop" @click="choosing = false" />
    <div class="row head">
      <button class="icon" aria-label="Go back" @click="goBack">
        <ArrowLeft />
      </button>
      <template v-if="!song.trackName && fetching">
        <Cover :id="song.id" :song="song" allow-fetch />
        <div class="title placeholder" aria-hidden="true">
          <span></span><span></span>
        </div>
      </template>
      <button
        v-else-if="song.id"
        class="song-trigger"
        :class="{ open: choosing }"
        :disabled="fetching || marking"
        aria-haspopup="dialog"
        :aria-expanded="choosing"
        :aria-label="
          display(song.trackName) +
          ', ' +
          display(song.artistName) +
          ' — Change version'
        "
        title="Change version"
        @click="toggleVersions"
      >
        <Cover :id="song.id" :song="song" allow-fetch />
        <span class="title"
          >{{ display(song.trackName)
          }}<small>{{ display(song.artistName) }}</small></span
        >
        <ChevronDown
          class="chevron"
          :class="{ open: choosing }"
          aria-hidden="true"
        />
      </button>
      <div v-else class="song-trigger">
        <Cover :id="song.id" :song="song" allow-fetch />
        <span class="title"
          >{{ display(song.trackName)
          }}<small>{{ display(song.artistName) }}</small></span
        >
      </div>
      <button
        v-if="song.id"
        class="icon"
        :disabled="fetching"
        aria-label="Favourite"
        :aria-pressed="favorite"
        @click="$emit('favorite')"
      >
        <Heart
          :fill="favorite ? 'currentColor' : 'none'"
          :class="{ green: favorite }"
        />
      </button>

      <button
        class="icon"
        :disabled="fetching"
        aria-label="Song timing"
        @click="openTiming"
      >
        <Timer />
      </button>
      <button
        class="icon"
        :disabled="fetching"
        aria-label="Settings"
        @click="openSettings"
      >
        <Settings />
      </button>
      <Versions
        v-if="choosing"
        :song="song"
        @close="choosing = false"
        @select="pickVersion"
      />
    </div>
    <div
      v-if="timingLabel || message || showMusicTip"
      class="mode"
      :class="{ warning }"
      role="status"
    >
      <TriangleAlert v-if="warning" />
      <AudioLines v-else />
      {{ timingLabel }}
      <span v-if="timingLabel && (message || showMusicTip)">·</span>
      {{ message }}
      <span v-if="showMusicTip" class="tip">
        Play music separately
        <button
          class="icon dismiss"
          aria-label="Dismiss music tip"
          @click="prefs.musicTipDismissed = true"
        >
          <X />
        </button>
      </span>
    </div>
    <div
      v-if="loading"
      class="lyrics skeleton"
      aria-hidden="true"
      :style="{ '--size': prefs.size + 'px' }"
    >
      <div
        v-for="width in [86, 58, 92, 72, 48, 80]"
        :key="width"
        :style="{ width: width + '%' }"
      >
        <i v-if="prefs.layout !== 'han'" />
        <span v-if="prefs.layout !== 'py'" />
      </div>
    </div>
    <div
      v-else
      class="lyrics"
      :class="{
        'pinyin-only': prefs.layout === 'py',
        'chinese-first': prefs.chineseFirst && prefs.layout === 'both',
      }"
      ref="scroll"
      @wheel="detached = true"
      @touchmove="detached = true"
      :style="{ '--size': prefs.size + 'px' }"
    >
      <button
        v-for="(line, i) in track.lines"
        :aria-current="i === index ? 'true' : undefined"
        :key="i"
        :class="{ active: i === index, past: i < index }"
        @click="!editing && !marking && sync(line.at)"
      >
        <template v-if="phrases[i] && line.text">
          <span
            v-for="phrase in phrases[i]"
            :key="phrase[0].index"
            class="phrase"
          >
            <span
              v-for="t in phrase"
              :key="t.index"
              class="part"
              :class="{ editable: editing && t.py }"
              @click="select(i, t.index, t)"
            >
              <b v-if="t.py && prefs.layout !== 'han'">{{
                pronunciation(changes[i + '-' + t.index] || t.py, prefs.mode)
              }}</b>
              <span v-if="!t.py || prefs.layout !== 'py'">{{
                t[prefs.script]
              }}</span>
            </span>
          </span>
        </template>
        <template v-else>{{ display(line.text) || '♪' }}</template>
      </button>
    </div>
    <div class="deck" :inert="fetching">
      <div class="tools marking" v-if="marking">
        <button class="soft" @click="cancelTiming">Cancel</button
        ><button class="primary" @click="stamp">
          {{
            running
              ? 'Mark line ' + (marks.length + 1) + ' / ' + track.lines.length
              : 'Start clock'
          }}
        </button>
      </div>
      <div class="tools" v-else-if="!fetching">
        <button v-if="editing" class="soft" @click="editing = false">
          <Check /> Done editing
        </button>
        <button v-else-if="detached" class="soft" @click="follow">
          <LocateFixed /> Follow lyrics
        </button>
        <small v-else-if="index < 0"
          >First line at {{ time(track.lines[0]?.at || 0) }}</small
        >
        <small v-else-if="!prefs.syncTipDismissed" class="tip">
          Tap any line to sync
          <button
            class="icon dismiss"
            aria-label="Dismiss sync tip"
            @click="prefs.syncTipDismissed = true"
          >
            <X />
          </button>
        </small>
        <small v-if="editing">Tap a character to change its pinyin</small>
      </div>
      <input
        type="range"
        min="0"
        :disabled="marking"
        step=".01"
        :max="track.duration"
        :value="position"
        aria-label="Song position"
        @input="seek(($event.target as HTMLInputElement).valueAsNumber)"
      />
      <div class="times">
        <span>{{ fetching ? '–:––' : time(position) }}</span><span>{{
          fetching && !song.duration ? '–:––' : time(track.duration)
        }}</span>
      </div>
      <div class="transport">
        <button aria-label="Restart" @click="restart">
          <RotateCcw />
        </button>
        <button @click="seek(position - 0.5)"><Undo2 />−0.5s</button>
        <button
          class="primary"
          :aria-label="running ? 'Pause sync' : 'Start sync'"
          @click="toggle"
        >
          <Pause v-if="running" fill="currentColor" /><Play
            v-else
            fill="currentColor"
          />
        </button>
        <button @click="seek(position + 0.5)"><Redo2 />+0.5s</button>
        <button
          :disabled="marking || !phrases.length"
          aria-label="Edit pronunciation"
          :class="{ green: editing }"
          @click="toggleEditing"
        >
          <Pencil />
        </button>
      </div>
    </div>
    <dialog ref="settings" @click.self="settings?.close()">
      <section>
        <div class="row">
          <h2>Song timing</h2>
          <button class="icon" aria-label="Close" @click="settings?.close()">
            <X />
          </button>
        </div>
        <p>
          {{
            custom
              ? 'Using your saved timing.'
              : track.exact
                ? 'Using timestamps from the recording.'
                : 'Timing is estimated from the song duration.'
          }}
        </p>
        <label v-if="!track.exact && !marking"
          >Duration (seconds)<input
            type="number"
            min="1"
            :value="track.duration"
            @change="changeLength"
        /></label>
        <div class="tabs" v-if="!marking">
          <button @click="startTiming">Tap to time</button>
          <button @click="download">Export LRC</button>
          <button v-if="custom" @click="resetTiming">Reset timing</button>
        </div>
        <button class="primary full" @click="settings?.close()">Done</button>
      </section>
    </dialog>
    <dialog ref="edit" @click.self="edit?.close()">
      <section>
        <div class="row">
          <h2>Pronunciation · {{ character }}</h2>
          <button class="icon" aria-label="Cancel" @click="edit?.close()">
            <X />
          </button>
        </div>
        <label
          >Pinyin<input
            type="text"
            v-model="word"
            maxlength="14"
            @keydown.enter="correct()"
        /></label>
        <div class="row">
          <button class="soft" @click="correct(true)">Reset</button
          ><button class="primary" @click="correct()">Save reading</button>
        </div>
      </section>
    </dialog>
  </div>
</template>
<style scoped>
.player {
  height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  background:
    radial-gradient(ellipse at 50% 28%, var(--backdrop) 0, transparent 78%),
    var(--canvas);
  padding: env(safe-area-inset-top) 0 0;
}
.head,
.deck {
  width: min(100%, 760px);
  padding: 20px;
}
.head {
  position: relative;
  z-index: 3;
}
.versions-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2;
  background: #06031099;
  backdrop-filter: blur(2px);
}
.head .art {
  width: 46px;
}
.song-trigger {
  flex: 0 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  text-align: left;
  gap: 12px;
  padding: 4px 8px 4px 4px;
  margin: -4px auto -4px -4px;
  border-radius: 14px;
}
.song-trigger.open {
  background: #ffffff12;
}
.song-trigger .title {
  flex: 0 1 auto;
}
.song-trigger small {
  overflow: hidden;
  text-overflow: ellipsis;
}
.song-trigger .chevron {
  width: 16px;
  height: 16px;
  color: var(--dim);
  margin-left: -4px;
  transition:
    transform 0.16s ease,
    color 0.16s ease;
}
.song-trigger .chevron.open {
  transform: rotate(180deg);
  color: var(--accent);
}
@media (hover: hover) and (pointer: fine) {
  button.song-trigger:enabled:hover {
    background: #ffffff0e;
    filter: none;
  }
}
@media (max-width: 540px) {
  .song-trigger {
    gap: 8px;
    padding: 3px 6px 3px 3px;
    margin: -3px auto -3px -3px;
  }
}
@media (max-width: 400px) {
  .head .icon {
    width: 38px;
  }
}
.placeholder span {
  display: block;
  height: 0.8em;
  width: min(100%, 12em);
  border-radius: 4px;
  background: #c2bdd02b;
}
.placeholder span + span {
  width: min(60%, 8em);
  height: 0.6em;
  margin-top: 8px;
}
.head button:disabled,
.deck[inert] {
  opacity: 0.45;
}
.mode {
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  color: #beb6d1;
}
.mode svg {
  color: var(--accent);
  width: 16px;
}
.tip {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: 36px;
}
.dismiss {
  position: absolute;
  left: 100%;
  top: 50%;
  transform: translateY(-50%);
  width: 36px;
  min-height: 36px;
  color: inherit;
}
.dismiss svg {
  width: 16px;
  color: inherit;
}
.mode.warning,
.mode.warning svg {
  color: #ffd18a;
}
.mode.warning {
  padding: 0 12px;
}
.lyrics.skeleton {
  overflow: hidden;
}
.skeleton > div {
  display: grid;
  gap: 0.42em;
  margin: 0 auto;
  padding: 0.8em 0;
  font-size: var(--size);
}
.skeleton i,
.skeleton span {
  height: 0.72em;
  border-radius: 0.18em;
  background: #c2bdd02b;
}
.skeleton i {
  height: 0.46em;
  opacity: 0.7;
}
@media (prefers-reduced-motion: no-preference) {
  .skeleton > div {
    animation: pulse-lyrics 1.4s ease-in-out infinite alternate;
  }
}
@keyframes pulse-lyrics {
  from {
    opacity: 0.48;
  }
  to {
    opacity: 1;
  }
}
.lyrics {
  overflow: auto;
  position: relative;
  width: min(100%, 960px);
  flex: 1;
  scrollbar-width: none;
  mask-image: linear-gradient(transparent, black 16% 84%, transparent);
  padding: 0 14px;
  --line-gap: 34px;
}
.lyrics:before,
.lyrics:after {
  content: '';
  display: block;
  height: 24%;
}
/* Wrap at spaces first, then within phrases wider than the player.
   Wrapped rows get the same spacing as separate lines. */
.lyrics button,
.phrase {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: flex-end;
  row-gap: var(--line-gap);
}
.pinyin-only button,
.pinyin-only .phrase {
  align-items: baseline;
}
.chinese-first button,
.chinese-first .phrase {
  align-items: flex-start;
}
.lyrics button {
  width: 100%;
  padding: calc(var(--line-gap) / 2) 0;
  font-size: var(--size);
  font-weight: 400;
  font-synthesis: none;
  column-gap: 0.32em;
  color: #c2bdd0;
  white-space: pre-wrap;
  transition: color 0.25s;
}
.phrase {
  max-width: 100%;
  overflow-wrap: anywhere;
}
.part {
  line-height: 1.4;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  min-width: 0.32em;
  gap: 4px;
}
.lyrics b {
  font-size: 0.68em;
  font-weight: 600;
  padding: 0 0.18em;
}

.lyrics.chinese-first b {
  order: 1;
}
.lyrics .past {
  color: #a8a1b3;
}
.lyrics .active {
  color: var(--accent);
  text-shadow: 0 0 32px color-mix(in srgb, var(--accent) 20%, transparent);
}
.editable {
  text-decoration: underline;
  text-decoration-style: dotted;
}
.tools {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  flex-wrap: wrap;
}
.deck {
  text-align: center;
  padding: 8px 24px max(28px, env(safe-area-inset-bottom));
}
.deck .tools {
  margin-bottom: 8px;
}
input[type='range'] {
  width: 100%;
  margin: 0;
  accent-color: var(--accent);
  height: 36px;
}
.times,
.transport,
label {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.times {
  font-variant-numeric: tabular-nums;
  color: var(--dim);
  font-size: 13px;
  margin-top: -8px;
  pointer-events: none;
}
.transport {
  max-width: 410px;
  margin: 8px auto 0;
}
.transport button {
  flex-direction: column;
  font-size: 12px;
  gap: 4px;
  width: 44px;
}
.transport .primary {
  width: 64px;
  height: 64px;
  border-radius: 50%;
}
.transport .primary svg {
  width: 25px;
  height: 25px;
}
label {
  margin: 20px 0;
  gap: 14px;
  font-size: 14px;
}
select,
label input:not([type='range']) {
  background: var(--control);
  padding: 12px;
  border-radius: 12px;
  max-width: 62%;
}
label input[type='range'] {
  max-width: 60%;
}
@media (max-width: 540px) {
  .head {
    padding: 12px 8px;
    gap: 6px;
  }
  .deck {
    padding: 6px 20px max(10px, env(safe-area-inset-bottom));
  }
  .transport {
    margin-top: 5px;
  }
  .lyrics {
    --line-gap: 28px;
  }
}
@media (max-height: 500px) {
  .head {
    padding: 2px;
  }
  .deck {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 3px 12px max(3px, env(safe-area-inset-bottom));
  }
  .deck .tools:not(.marking),
  .mode:not(.warning),
  .times {
    display: none;
  }
  .deck .tools {
    gap: 2px;
    flex-wrap: nowrap;
    margin-bottom: 0;
  }
  .deck:has(.tools .primary) input {
    display: none;
  }
  .transport {
    gap: 8px;
    margin: 0;
  }
  .transport .primary {
    width: 44px;
    height: 44px;
  }
}
</style>
