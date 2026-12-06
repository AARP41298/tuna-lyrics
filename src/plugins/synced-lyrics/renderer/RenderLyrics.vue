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

/**
 * Heart outline: color emoji ignore text-stroke, and a ring of offset
 * drop-shadows leaves stair-steps. Grow the heart's shape, soften it, then cut
 * it back to a sharp ~1px edge (same recipe as the lyric words' outline).
 */
const HEART_OUTLINE_EM = 0.06;
/** Blur at Φ(-1) ≈ 0.159 puts a straight edge one blur-σ out from the dilated shape. */
const OUTLINE_CUT = 0.159;
const heartFilter = computed(() => {
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const width = (marcaFont.value / 2) * remPx * HEART_OUTLINE_EM;
  const half = width / 2;
  // ~1px transition: the blurred edge's slope at the cut is φ(1)/σ ≈ 0.242/σ.
  const slope = Math.max(1, half / 0.242);
  return {
    dilate: half.toFixed(2),
    blur: half.toFixed(2),
    slope: slope.toFixed(2),
    intercept: (0.5 - slope * OUTLINE_CUT).toFixed(3),
  };
});

</script>

<template>
  <div class="lyrics-renderer"
       style="overflow: hidden;
  margin: 0;
  padding: 0;">
    <svg width="0" height="0" style="position: absolute" aria-hidden="true">
      <filter
        id="credit-heart-outline"
        x="-50%"
        y="-50%"
        width="200%"
        height="200%"
        color-interpolation-filters="sRGB"
      >
        <feFlood flood-color="#000" result="black"/>
        <feMorphology in="SourceAlpha" operator="dilate" :radius="heartFilter.dilate" result="grown"/>
        <feGaussianBlur in="grown" :stdDeviation="heartFilter.blur" result="grownBlur"/>
        <feComponentTransfer in="grownBlur" result="outlineAlpha">
          <feFuncA type="linear" :slope="heartFilter.slope" :intercept="heartFilter.intercept"/>
        </feComponentTransfer>
        <feComposite in="black" in2="outlineAlpha" operator="in" result="outline"/>
        <feMerge>
          <feMergeNode in="outline"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
    </svg>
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

/* Color emoji ignore text-stroke; outline the heart with an SVG filter.
   inline-block so the filter region wraps the glyph. */
.credit-fill .credit-heart {
  display: inline-block;
  filter: url(#credit-heart-outline);
}
</style>
