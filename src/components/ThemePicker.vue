<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { Palette, Check, X } from '@lucide/vue'
import { themes, contrast, luminance, usable, type Theme } from '../themes'
import { read, save } from '../catalog'

const groups = [
  { label: 'High contrast', options: themes.slice(0, 3) },
  { label: 'Soft tones', options: themes.slice(3) },
]
const dialog = ref<HTMLDialogElement>()
const saved = read<Theme>('theme', themes[0])
const chosen = ref(usable(saved) ? saved : themes[0])
const draft = ref({ ...chosen.value })
const valid = computed(() => usable(draft.value))
function apply(t: Theme) {
  const root = document.documentElement
  root.style.setProperty('--backdrop', t.backdrop)
  root.style.setProperty('--accent', t.accent)
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(root).backgroundColor)
}
onMounted(() => apply(chosen.value))
function open() {
  draft.value = { ...chosen.value }
  dialog.value?.showModal()
}
function confirm() {
  if (!valid.value) return
  chosen.value = { ...draft.value }
  save('theme', chosen.value)
  apply(chosen.value)
  dialog.value?.close()
}
function update(key: 'backdrop' | 'accent', e: Event) {
  draft.value = {
    ...draft.value,
    name: 'Custom',
    [key]: (e.target as HTMLInputElement).value,
  }
}
</script>
<template>
  <button class="icon palette" aria-label="Change colours" @click="open">
    <Palette />
  </button>
  <dialog ref="dialog" aria-label="Colours" @click.self="dialog?.close()">
    <section>
      <div class="row">
        <h2>Colours</h2>
        <button class="icon" aria-label="Close" @click="dialog?.close()">
          <X />
        </button>
      </div>
      <div
        class="sample"
        :style="{ background: draft.backdrop, color: draft.accent }"
      >
        <span v-for="(py, i) in ['wǒ', 'hái', 'zài', 'děng', 'nǐ']" :key="py"
          ><b>{{ py }}</b
          ><span lang="zh"> {{ '我还在等你'[i] }}</span></span
        >
      </div>
      <div class="choices">
        <div
          v-for="group in groups"
          :key="group.label"
          role="group"
          :aria-label="group.label"
        >
          <h3>{{ group.label }}</h3>
          <button
            v-for="t in group.options"
            :key="t.name"
            :aria-pressed="draft.name === t.name"
            :style="{ '--tone': t.accent, '--base': t.backdrop }"
            @click="draft = { ...t }"
          >
            <span class="swatch"></span>{{ t.name
            }}<Check v-if="draft.name === t.name" />
          </button>
        </div>
      </div>
      <div class="row custom">
        <label
          >Background<input
            type="color"
            :value="draft.backdrop"
            @input="update('backdrop', $event)"
        /></label>
        <label
          >Highlight<input
            type="color"
            :value="draft.accent"
            @input="update('accent', $event)"
        /></label>
      </div>
      <p role="status">
        {{
          valid
            ? 'Lyric contrast ' + contrast(draft).toFixed(1) + ':1'
            : luminance(draft.backdrop) > 0.065
              ? 'Darken the background to keep other lines readable.'
              : 'Choose a brighter highlight for at least 7:1 contrast.'
        }}
      </p>
      <button class="primary full" :disabled="!valid" @click="confirm">
        Apply colours
      </button>
    </section>
  </dialog>
</template>
<style scoped>
.palette {
  color: var(--accent);
}
.sample {
  display: flex;
  justify-content: center;
  gap: 9px;
  border-radius: 16px;
  padding: 20px 0;
  margin: 12px 0 20px;
}
.sample > span {
  display: grid;
  text-align: center;
  gap: 4px;
  font-size: 28px;
}
.sample b {
  font-size: 19px;
  font-weight: 600;
}
.choices,
.custom {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 9px;
}
.choices button,
.custom label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  min-height: 52px;
  padding: 8px 10px;
  border-radius: 12px;
  justify-content: start;
}
.choices h3 {
  font-size: 13px;
  margin: 0 0 4px;
  color: var(--dim);
  font-weight: 600;
}
.choices button {
  width: 100%;
  margin: 4px 0;
  background: var(--base);
  border: 1px solid #ffffff24;
  color: white;
  font-weight: 600;
  text-align: left;
}
.choices button[aria-pressed='true'] {
  border-color: var(--tone);
  color: var(--tone);
}
.swatch {
  width: 19px;
  height: 19px;
  border-radius: 50%;
  background: var(--tone);
  flex: none;
}
.choices svg {
  width: 16px;
  margin-left: auto;
}
.custom {
  margin-top: 12px;
}
.custom label {
  background: #ffffff0a;
  justify-content: space-between;
  cursor: pointer;
}
.custom input {
  cursor: pointer;
  flex: none;
  width: 36px;
  height: 36px;
  padding: 0;
}
input:focus-visible {
  outline: 2px solid white;
}
p {
  font-size: 13px;
  text-align: center;
}
button:disabled {
  cursor: default;
  opacity: 0.45;
}
@media (max-width: 370px) {
  .choices button,
  .custom label {
    font-size: 12px;
    padding: 6px;
    gap: 5px;
  }
  .swatch {
    width: 14px;
    height: 14px;
  }
}
</style>
