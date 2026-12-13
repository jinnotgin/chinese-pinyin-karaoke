<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { Download, X, Share, EllipsisVertical } from '@lucide/vue'
type Prompt = Event & { prompt: () => Promise<void> }
const modal = ref<HTMLDialogElement>()
const prompt = ref<Prompt>()
const installed = ref(
  matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone,
)
const ios = ref(
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
)
function capture(e: Event) {
  e.preventDefault()
  prompt.value = e as Prompt
}
function finish() {
  installed.value = true
  modal.value?.close()
}
async function install() {
  if (prompt.value) {
    await prompt.value.prompt()
    prompt.value = undefined
  } else modal.value?.showModal()
}
onMounted(() => {
  window.addEventListener('beforeinstallprompt', capture)
  window.addEventListener('appinstalled', finish)
})
onUnmounted(() => {
  window.removeEventListener('beforeinstallprompt', capture)
  window.removeEventListener('appinstalled', finish)
})
</script>
<template>
  <button
    v-if="!installed"
    class="soft"
    @click="install"
    aria-label="Install app"
  >
    <Download /><span class="wide">Install app</span>
  </button>
  <dialog ref="modal" @click.self="modal?.close()">
    <section>
      <div class="row">
        <img width="50" src="/icon.svg" alt="" />
        <h2>Add to Home Screen</h2>
        <button class="icon" aria-label="Close" @click="modal?.close()">
          <X />
        </button>
      </div>
      <p>Open Pinyin K in one tap and sing from your offline library.</p>
      <div class="tabs">
        <button :class="{ chosen: ios }" @click="ios = true">
          iPhone / iPad</button
        ><button :class="{ chosen: !ios }" @click="ios = false">
          Android / Chrome
        </button>
      </div>
      <ol v-if="ios">
        <li>Open this page in <b>Safari</b>.</li>
        <li>Tap <Share /> <b>Share</b> in the toolbar or menu.</li>
        <li>Choose <b>Add to Home Screen</b>.</li>
        <li>Enable <b>Open as Web App</b> if offered, then tap <b>Add</b>.</li>
      </ol>
      <ol v-else>
        <li>Open this page in <b>Chrome</b>.</li>
        <li>Open the <EllipsisVertical /> menu.</li>
        <li>
          Choose <b>Add to Home screen</b> or <b>Install Pinyin K</b> and
          confirm. On desktop, look for Install in the address bar.
        </li>
      </ol>
      <button class="primary full" @click="modal?.close()">Done</button>
    </section>
  </dialog>
</template>
