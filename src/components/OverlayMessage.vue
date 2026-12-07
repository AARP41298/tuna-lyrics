<script setup lang="ts">
import {useId} from "vue";

// Status text (loading face, no lyrics) in the lyrics' look: white Verdana
// with the same SVG outline and drop shadow as SyncedLine, so it stays
// readable on any background in OBS. Outline sized for the 2rem text.
const outlineId = `overlay-message-outline-${useId()}`;
</script>

<template>
  <div class="col-12 overlay-message" :style="{filter: `url(#${outlineId})`}">
    <svg class="overlay-message-defs" width="0" height="0" aria-hidden="true">
      <filter :id="outlineId" x="-20%" y="-50%" width="140%" height="200%"
              color-interpolation-filters="sRGB">
        <feFlood flood-color="#000" result="black"/>
        <feOffset in="SourceAlpha" dx="8" dy="8" result="dropOffset"/>
        <feGaussianBlur in="dropOffset" stdDeviation="4" result="dropBlur"/>
        <feComposite in="black" in2="dropBlur" operator="in" result="drop"/>
        <feMorphology in="SourceAlpha" operator="dilate" radius="1.2" result="grown"/>
        <feGaussianBlur in="grown" stdDeviation="1.2" result="grownBlur"/>
        <feComponentTransfer in="grownBlur" result="outlineAlpha">
          <feFuncA type="linear" slope="4.96" intercept="-0.289"/>
        </feComponentTransfer>
        <feComposite in="black" in2="outlineAlpha" operator="in" result="outline"/>
        <feMerge>
          <feMergeNode in="drop"/>
          <feMergeNode in="outline"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
    </svg>
    <slot/>
  </div>
</template>

<style scoped>
/* Same look as an upcoming lyric line (SyncedLine), smaller. */
.overlay-message {
  font-family: Verdana, sans-serif;
  font-size: 2rem;
  color: white;
  text-align: center;
  user-select: none;
}

.overlay-message-defs {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
  pointer-events: none;
}
</style>
