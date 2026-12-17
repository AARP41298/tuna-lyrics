<script setup lang="ts">
import {onMounted, ref, watch} from 'vue';

/**
 * Glitter drawn over a progress color: small flakes that flash one by one.
 * Everything comes from the song time and a fixed hash, never from a clock or
 * Math.random(), so every render worker draws the same frame.
 */
const props = defineProps<{
  /** Size, CSS px. */
  width: number;
  height: number;
  /** Flake size, CSS px. */
  grain: number;
  /** Song time, ms. */
  time: number;
  /** Different seeds give different flakes. */
  seed: number;
}>();

/** A flake flashes once per cycle; each one has its own length in this range, ms. */
const CYCLE_MIN_MS = 900;
const CYCLE_RANGE_MS = 1300;
/** Higher: shorter, sharper flashes. */
const FLASH_SHARPNESS = 10;

const canvas = ref<HTMLCanvasElement | null>(null);

/** 0 → 1, always the same for the same flake. */
function hash(col: number, row: number, salt: number): number {
  let h = Math.imul(col + 1, 374761393) ^ Math.imul(row + 1, 668265263);
  h ^= Math.imul(props.seed * 31 + salt + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function draw() {
  const el = canvas.value;
  const ctx = el?.getContext('2d');
  if (!el || !ctx) return;

  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(props.width * dpr));
  const height = Math.max(1, Math.round(props.height * dpr));
  if (el.width !== width || el.height !== height) {
    el.width = width;
    el.height = height;
  }
  ctx.clearRect(0, 0, width, height);

  const cell = Math.max(1.5, props.grain * dpr);
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cycle = CYCLE_MIN_MS + hash(col, row, 1) * CYCLE_RANGE_MS;
      const turn = props.time / cycle + hash(col, row, 2);
      const flash = Math.pow(0.5 + 0.5 * Math.cos(turn * 2 * Math.PI), FLASH_SHARPNESS);
      // Flakes facing away are darker than the base color, the rest lighter.
      const tone = hash(col, row, 3);
      const shade = tone < 0.45 ? 0.4 * (1 - tone / 0.45) : 0;
      const light = Math.min(1, (tone > 0.7 ? (tone - 0.7) * 1.2 : 0) + flash);

      const size = cell * (0.8 + 0.5 * hash(col, row, 4) + 0.5 * flash);
      ctx.setTransform(1, 0, 0, 1, (col + hash(col, row, 5)) * cell, (row + hash(col, row, 6)) * cell);
      ctx.rotate(hash(col, row, 7) * Math.PI);
      ctx.fillStyle = light > shade
        ? `rgba(255, 255, 255, ${light.toFixed(3)})`
        : `rgba(12, 28, 48, ${(shade * (1 - flash)).toFixed(3)})`;
      ctx.fillRect(-size / 2, -size / 2, size, size);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

onMounted(draw);
watch(
  () => [props.width, props.height, props.grain, props.time, props.seed],
  draw,
  {flush: 'post'},
);
</script>

<template>
  <canvas
    ref="canvas"
    class="glitter-grains"
    :style="{width: `${width}px`, height: `${height}px`}"
    aria-hidden="true"
  />
</template>

<style scoped>
.glitter-grains {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: none;
}
</style>
