<script setup lang="ts">
import { picks } from '../catalog'
const { id } = defineProps<{ id: number }>()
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
    :style="{
      background: 'linear-gradient(160deg,' + a + ',' + b + ' 70%,' + a + ')',
    }"
  >
    <svg viewBox="0 0 100 100" aria-hidden="true">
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
.art svg {
  width: 100%;
  height: auto;
}
</style>
