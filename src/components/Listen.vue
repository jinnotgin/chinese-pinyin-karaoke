<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import { Mic, X } from '@lucide/vue'
import { fingerprint, match, rate } from '../fingerprint'
const emit = defineEmits<{ sync: [seconds: number] }>()
const dialog = ref<HTMLDialogElement>(),
  message = ref(''),
  name = ref(''),
  busy = ref(false)
let reference: Float32Array | undefined,
  session = 0,
  stream: MediaStream | undefined,
  recorder: MediaRecorder | undefined,
  timeout = 0
function stop() {
  session++
  clearTimeout(timeout)
  if (recorder?.state === 'recording') recorder.stop()
  stream?.getTracks().forEach((t) => t.stop())
  busy.value = false
}
function close() {
  stop()
  message.value = ''
  dialog.value?.close()
}
function checkVisibility() {
  if (document.hidden && busy.value) close()
}
document.addEventListener('visibilitychange', checkVisibility)
onUnmounted(() => {
  stop()
  document.removeEventListener('visibilitychange', checkVisibility)
})
async function decode(blob: Blob) {
  const audio = await new OfflineAudioContext(1, 1, rate).decodeAudioData(
    await blob.arrayBuffer(),
  )
  const samples = audio.getChannelData(0)
  if (audio.numberOfChannels > 1) {
    const right = audio.getChannelData(1)
    for (let i = 0; i < samples.length; i++)
      samples[i] = (samples[i] + right[i]) / 2
  }
  return fingerprint(samples)
}
async function load(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''
  const id = ++session
  busy.value = true
  message.value = 'Analysing audio…'
  name.value = ''
  reference = undefined
  try {
    if (file.size > 60000000) throw Error()
    const data = await decode(file)
    if (id !== session) return
    reference = data
    name.value = file.name
    message.value = ''
  } catch {
    if (id === session)
      message.value = 'Choose a supported recording under 60 MB.'
  } finally {
    if (id === session) busy.value = false
  }
}
async function listen() {
  const id = ++session
  busy.value = true
  message.value = 'Waiting for microphone…'
  try {
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })
    if (id !== session) {
      mic.getTracks().forEach((t) => t.stop())
      return
    }
    stream = mic
    const rec = (recorder = new MediaRecorder(mic))
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => chunks.push(e.data)
    rec.onerror = () => {
      if (session === id) {
        stop()
        message.value = 'Recording failed. Tap a lyric to sync.'
      }
    }
    rec.onstop = async () => {
      mic.getTracks().forEach((t) => t.stop())
      if (id !== session) return
      message.value = 'Matching…'
      try {
        const clip = await decode(new Blob(chunks, { type: rec.mimeType }))
        if (id !== session) return
        const start = match(reference!, clip)
        if (start === null) {
          message.value = 'No clear match. Try a different verse or tap a line.'
          return
        }
        emit('sync', start + (performance.now() - began) / 1000)
        close()
      } catch {
        if (id === session) message.value = 'Unable to read microphone audio.'
      } finally {
        if (id === session) busy.value = false
      }
    }
    const began = performance.now()
    rec.start()
    message.value = 'Listening for 6 seconds…'
    timeout = window.setTimeout(() => {
      if (rec.state === 'recording') rec.stop()
      mic.getTracks().forEach((t) => t.stop())
    }, 6000)
  } catch {
    if (id === session) {
      stop()
      message.value =
        'Microphone unavailable. Check browser permissions and HTTPS.'
    }
  }
}
</script>
<template>
  <button class="listen" @click="dialog?.showModal()">
    <Mic /> Find my line
  </button>
  <dialog ref="dialog" @cancel="close" @click.self="close">
    <section>
      <div class="row">
        <h2>Find my line</h2>
        <button class="icon" aria-label="Close" @click="close"><X /></button>
      </div>
      <p>
        Choose a copy of this recording. Play the same version nearby, then
        listen for six seconds. Audio stays on this device.
      </p>
      <input ref="file" hidden type="file" accept="audio/*" @change="load" />
      <button
        class="soft full"
        :disabled="busy"
        @click="($refs.file as HTMLInputElement).click()"
      >
        {{ name ? 'Change audio file' : 'Choose audio file' }}
      </button>
      <p class="file">{{ name }}</p>
      <p role="status">{{ message }}</p>
      <button v-if="reference && !busy" class="primary full" @click="listen">
        <Mic /> Listen & sync
      </button>
      <button v-if="busy" class="soft full" @click="close">Cancel</button>
    </section>
  </dialog>
</template>
<style scoped>
.listen {
  font-size: 12px;
  color: var(--accent);
  min-height: 40px;
  gap: 5px;
}
.file {
  overflow-wrap: anywhere;
}
section {
  text-align: left;
}
button:disabled {
  opacity: 0.5;
}
</style>
