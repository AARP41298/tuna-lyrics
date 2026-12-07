<script setup lang="ts">
import {ref, onMounted, onUnmounted} from "vue";
import OverlayMessage from "components/OverlayMessage.vue";

const states = [
  '(>_<)',
  '{ (>_<) }',
  '{{ (>_<) }}',
  '{{{ (>_<) }}}',
  '{{ (>_<) }}',
  '{ (>_<) }',
];

const counter = ref(0)
let interval: NodeJS.Timeout | null = null

onMounted(() => {
  interval = setInterval(() => {
    counter.value++
  }, 500)
})

onUnmounted(() => {
  if (interval) {
    clearInterval(interval)
  }
})
</script>

<template>
  <OverlayMessage>{{ states[counter % states.length] }}</OverlayMessage>
</template>

<style scoped>

</style>
