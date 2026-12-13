<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { ArrowLeft, Check } from '@lucide/vue'
import { themes, contrast, luminance, usable } from '../themes'
import { prefs, theme, display } from '../preferences'
import { save } from '../catalog'
import { pronunciation } from '../lyrics'
defineEmits(['back'])
function resetTips() {
  prefs.value.musicTipDismissed = false
  prefs.value.syncTipDismissed = false
}
const draft = ref({ ...theme.value })
const valid = computed(() => usable(draft.value))
watch(draft, (t) => {
  if (valid.value) {
    theme.value = t
    save('theme', t)
  }
})
const groups = [
  { label: 'High contrast', options: themes.slice(0, 3) },
  { label: 'Soft tones', options: themes.slice(3) },
]
function update(key: 'backdrop' | 'accent', e: Event) {
  draft.value = {
    ...draft.value,
    name: 'Custom',
    [key]: (e.target as HTMLInputElement).value,
  }
}
</script>
<template>
  <main class="settings shell">
    <header class="row">
      <button class="icon" aria-label="Go back" @click="$emit('back')">
        <ArrowLeft />
      </button>
      <h1>Settings</h1>
    </header>
    <div
      class="sample"
      :class="{
        'chinese-first': prefs.chineseFirst && prefs.layout === 'both',
      }"
      :style="{
        background: draft.backdrop,
        color: draft.accent,
        fontSize: prefs.size + 'px',
      }"
    >
      <span v-for="(py, i) in ['wǒ', 'hái', 'zài', 'děng', 'nǐ']" :key="py"
        ><b v-if="prefs.layout !== 'han'">{{ pronunciation(py, prefs.mode) }}</b
        ><span v-if="prefs.layout !== 'py'">{{
          display('我還在等你')[i]
        }}</span></span
      >
    </div>
    <section>
      <h2>Lyrics</h2>
      <label
        >Pronunciation<select v-model="prefs.mode">
          <option value="marks">Tone marks · nǚ</option>
          <option value="plain">No tones · nü</option>
          <option value="keyboard">Keyboard · nu</option>
          <option value="numbers">Numbers · nü3</option>
        </select></label
      >
      <label
        >Characters<select
          v-model="prefs.script"
          @change="save('scriptChosen', true)"
        >
          <option value="char">Original</option>
          <option value="cn">Simplified</option>
          <option value="tw">Traditional</option>
        </select></label
      >
      <label
        >Show<select v-model="prefs.layout">
          <option value="both">Pinyin & Chinese</option>
          <option value="py">Pinyin only</option>
          <option value="han">Chinese only</option>
        </select></label
      >
      <div v-if="prefs.layout === 'both'" class="location">
        <span id="pinyin-location">Pinyin location</span>
        <div role="radiogroup" aria-labelledby="pinyin-location">
          <label v-for="position in ['Top', 'Bottom']" :key="position">
            <input
              v-model="prefs.chineseFirst"
              type="radio"
              name="pinyin-location"
              :value="position === 'Bottom'"
            />
            <span>{{ position }}</span>
          </label>
        </div>
      </div>
      <label>
        Show lyrics early
        <select v-model="prefs.lyricLead">
          <option :value="0">Off</option>
          <option :value="0.3">0.3s</option>
          <option :value="0.5">0.5s (default)</option>
          <option :value="0.8">0.8s</option>
          <option :value="1">1.0s</option>
        </select>
      </label>
      <label
        >Text size · {{ prefs.size
        }}<input type="range" min="18" max="44" v-model.number="prefs.size"
      /></label>
    </section>
    <section>
      <h2>Colours</h2>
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
    </section>
    <section>
      <h2>Player tips</h2>
      <button
        v-if="prefs.musicTipDismissed || prefs.syncTipDismissed"
        class="soft"
        @click="resetTips"
      >
        Show player tips again
      </button>
      <p v-else role="status">Player tips are on.</p>
    </section>
  </main>
</template>
<style scoped>
.settings {
  max-width: 560px;
}
header {
  height: 76px;
  gap: 6px;
  margin-left: -10px;
}
h1 {
  font-size: 26px;
  margin: 0;
}
h2 {
  margin: 22px 0 12px;
  font-size: 18px;
}
section > label,
.location {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 8px 0;
  font-size: 14px;
  border-bottom: 1px solid var(--line);
}
select {
  background: var(--control);
  padding: 11px 12px;
  min-height: 44px;
  border-radius: 12px;
  max-width: 62%;
  width: 190px;
}
input[type='range'] {
  max-width: min(190px, 55%);
  height: 40px;
  accent-color: var(--accent);
}
.sample {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0 0.3em;
  border-radius: 16px;
  padding: 20px 0;
  margin: 0 0 20px;
}
.sample > span {
  display: grid;
  text-align: center;
  gap: 4px;
  font-size: inherit;
}
.sample.chinese-first b {
  order: 1;
}
.location [role='radiogroup'] {
  display: grid;
  grid-template-columns: 1fr 1fr;
  width: 190px;
  max-width: 62%;
  background: var(--control);
  border-radius: 12px;
  padding: 3px;
}
.location label {
  position: relative;
}
.location input {
  position: absolute;
  inset: 0;
  margin: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}
.location label span {
  display: grid;
  place-items: center;
  min-height: 38px;
  border-radius: 9px;
  font-weight: 700;
}
.location input:checked + span {
  background: var(--accent);
  color: #16171a;
}
.location input:focus-visible + span {
  outline: 2px solid white;
  outline-offset: 2px;
}
.sample b {
  font-size: 0.68em;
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
