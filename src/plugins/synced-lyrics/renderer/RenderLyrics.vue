<script setup lang="ts">


import LyricsContainer from "components/LyricsContainer.vue";

import {computed, onMounted} from "vue";

const config = () => ({
  enabled: true,
  lineEffect: 'fancy', // ejemplo
});
// watchEffect(() => {
onMounted(() => {
  if (!config().enabled) return;

  const root = document.documentElement;

  switch (config().lineEffect) {
    case 'fancy':
      root.style.setProperty('--lyrics-font-size', '3rem');
      root.style.setProperty('--lyrics-line-height', '1.333');
      root.style.setProperty('--lyrics-width', '100%');
      root.style.setProperty('--lyrics-padding', '2rem');
      root.style.setProperty(
        '--lyrics-animations',
        'lyrics-glow var(--lyrics-glow-duration) forwards, lyrics-wobble var(--lyrics-wobble-duration) forwards',
      );

      root.style.setProperty('--lyrics-inactive-font-weight', '700');
      root.style.setProperty('--lyrics-inactive-opacity', '0.33');
      root.style.setProperty('--lyrics-inactive-scale', '0.95');
      root.style.setProperty('--lyrics-inactive-offset', '0');

      root.style.setProperty('--lyrics-active-font-weight', '700');
      root.style.setProperty('--lyrics-active-opacity', '1');
      root.style.setProperty('--lyrics-active-scale', '1');
      root.style.setProperty('--lyrics-active-offset', '0');
      break;
    case 'scale':
      root.style.setProperty(
        '--lyrics-font-size',
        'clamp(1.4rem, 1.1vmax, 3rem)',
      );
      root.style.setProperty(
        '--lyrics-line-height',
        'var(--ytmusic-body-line-height)',
      );
      root.style.setProperty('--lyrics-width', '83%');
      root.style.setProperty('--lyrics-padding', '0');
      root.style.setProperty('--lyrics-animations', 'none');

      root.style.setProperty('--lyrics-inactive-font-weight', '400');
      root.style.setProperty('--lyrics-inactive-opacity', '0.33');
      root.style.setProperty('--lyrics-inactive-scale', '1');
      root.style.setProperty('--lyrics-inactive-offset', '0');

      root.style.setProperty('--lyrics-active-font-weight', '700');
      root.style.setProperty('--lyrics-active-opacity', '1');
      root.style.setProperty('--lyrics-active-scale', '1.2');
      root.style.setProperty('--lyrics-active-offset', '0');
      break;
    case 'offset':
      root.style.setProperty(
        '--lyrics-font-size',
        'clamp(1.4rem, 1.1vmax, 3rem)',
      );
      root.style.setProperty(
        '--lyrics-line-height',
        'var(--ytmusic-body-line-height)',
      );
      root.style.setProperty('--lyrics-width', '100%');
      root.style.setProperty('--lyrics-padding', '0');
      root.style.setProperty('--lyrics-animations', 'none');

      root.style.setProperty('--lyrics-inactive-font-weight', '400');
      root.style.setProperty('--lyrics-inactive-opacity', '0.33');
      root.style.setProperty('--lyrics-inactive-scale', '1');
      root.style.setProperty('--lyrics-inactive-offset', '0');

      root.style.setProperty('--lyrics-active-font-weight', '700');
      root.style.setProperty('--lyrics-active-opacity', '1');
      root.style.setProperty('--lyrics-active-scale', '1');
      root.style.setProperty('--lyrics-active-offset', '5%');
      break;
    case 'focus':
      root.style.setProperty(
        '--lyrics-font-size',
        'clamp(1.4rem, 1.1vmax, 3rem)',
      );
      root.style.setProperty(
        '--lyrics-line-height',
        'var(--ytmusic-body-line-height)',
      );
      root.style.setProperty('--lyrics-width', '100%');
      root.style.setProperty('--lyrics-padding', '0');
      root.style.setProperty('--lyrics-animations', 'none');

      root.style.setProperty('--lyrics-inactive-font-weight', '400');
      root.style.setProperty('--lyrics-inactive-opacity', '0.33');
      root.style.setProperty('--lyrics-inactive-scale', '1');
      root.style.setProperty('--lyrics-inactive-offset', '0');

      root.style.setProperty('--lyrics-active-font-weight', '700');
      root.style.setProperty('--lyrics-active-opacity', '1');
      root.style.setProperty('--lyrics-active-scale', '1');
      root.style.setProperty('--lyrics-active-offset', '0');
      break;
  }
});

import {ref} from "vue";
import {useHeightStore} from "stores/height";

const time = ref(0)

function reciveTime(currentTime: number) {
  time.value = currentTime
}

const opacity = computed(() => {
  if (time.value < 5000) return 1;

  const abs = Math.abs(5000 - time.value);
  const maxDiff = 5000;
  const clamped = Math.min(abs, maxDiff);

  const t = 1 - clamped / maxDiff;

  const logNorm = Math.log1p(t * 9) / Math.log1p(9);

  //todo: just debug, return to 0
  return Math.max(logNorm, 0);
});

const marcaFont = ref(2)
const heightStore = useHeightStore();
// rem doesn't follow the output height on its own, so scale it here.
marcaFont.value = heightStore.baseFont * heightStore.scale

</script>

<template>
  <div class="lyrics-renderer"
       style="overflow: hidden;
  margin: 0;
  padding: 0;">
    <div class="credit" :style="{
       'font-size': marcaFont + 'rem',
       opacity: opacity,
       }">
      <!-- Same markup twice: a stroked black copy behind, the white text on
           top. Hides the inner half of the stroke without paint-order. -->
      <span
        v-for="layer in ['credit-outline', 'credit-fill']"
        :key="layer"
        :class="layer"
        :aria-hidden="layer === 'credit-outline'"
      >
        By <span style="font-family: Earth,sans-serif">AARP</span> <span :style="{
          'font-size':(marcaFont/2)+'rem'}">with <span class="credit-heart">❤️</span> from <img :height="marcaFont*6" src="/icons/flag-mexico.png" alt="mexio emoji"> </span>
      </span>
    </div>
    <LyricsContainer @update-time="reciveTime"/>
  </div>
</template>

<style scoped lang="scss">

.credit {
  position: absolute;
  top: 5%;
  left: 5%;
  white-space: nowrap;
}

/* A real vector stroke is smooth at any size, unlike a ring of offset
   text-shadows (stair-steps on curves and corners). -webkit-text-stroke is
   centered on the glyph edge, so it's twice the visible outline width; the
   fill copy on top covers its inner half. */
.credit-outline,
.credit-fill {
  display: inline-block;
}

.credit-outline {
  color: black;
  -webkit-text-stroke: calc(2 * (0.08vh + 0.04em)) black;
}

.credit-fill {
  position: absolute;
  left: 0;
  top: 0;
  color: white;
}

/* Only the fill copy shows the emoji and the flag; the outline copy keeps
   their space without drawing a black blob behind them. */
.credit-outline .credit-heart,
.credit-outline img {
  visibility: hidden;
}

/* Color emoji ignore text-stroke; outline the heart with drop-shadows. */
.credit-fill .credit-heart {
  filter: drop-shadow(0.06em 0 0 #000) drop-shadow(-0.06em 0 0 #000)
    drop-shadow(0 0.06em 0 #000) drop-shadow(0 -0.06em 0 #000);
}
</style>
