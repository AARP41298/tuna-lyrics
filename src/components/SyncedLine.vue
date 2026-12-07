<script setup lang="ts">
import {computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch} from 'vue'

import type {LineLyrics} from "src/plugins/synced-lyrics/types";
import {
  canonicalize,
  romanize,
  simplifyUnicode
} from "src/plugins/synced-lyrics/renderer/utils";
import {useRoute} from "vue-router";

const route = useRoute();


const props = defineProps<{
  line: LineLyrics;
  current: number;
  durationMs: number;
}>()

const durationDiv = ref<HTMLDivElement | null>(null);

const status = computed(() => {

  if (props.line.timeInMs >= props.current) return 'upcoming';
  if (props.current - props.line.timeInMs >= props.line.duration) return 'previous';
  return 'current';
});


const opacity = computed(() => {
  if (status.value === 'current') return 1;

  const abs = Math.abs(props.line.timeInMs - props.current);
  const maxDiff = 5000;
  const clamped = Math.min(abs, maxDiff);

  const t = 1 - clamped / maxDiff;

  const logNorm = Math.log1p(t * 9) / Math.log1p(9);

  return Math.max(logNorm, 0.05);
});

// Word pop (ported from html5-render's grow): in the current line each word
// starts at the upcoming size and grows to full size when it's reached.
// LRCLib only times lines, so words are reached WORD_DELAY_MS apart.
// html5-render computes every frame from the clock, which suits its
// frame-by-frame capture. Live, that relies on Vue landing a re-render every
// frame, so it's a CSS animation instead (`.word-pop`, GROW_MS long), started
// once when the line becomes current; the browser runs it at the display's
// refresh rate. transform, not font-size, so the line never re-wraps.
const WORD_DELAY_MS = 100;

// How far into the line we already were when it became current (e.g. page
// opened or seeked mid-line); a negative animation-delay skips that part.
const enteredAt = ref(0);
// The shrink back plays only when the line was actually current; a line that
// goes straight from upcoming to previous (seek) never grew.
const shrinking = ref(false);
watch(status, (s, old) => {
  if (s === 'current') enteredAt.value = props.current - props.line.timeInMs;
  shrinking.value = s === 'previous' && old === 'current';
}, {immediate: true});

function wordStyle(index: number) {
  if (status.value === 'current') {
    return {'animation-delay': `${index * WORD_DELAY_MS - enteredAt.value}ms`};
  }
  if (shrinking.value) {
    // The whole line shrinks together, no per-word stagger.
    return {'animation-delay': '0ms'};
  }
  return {
    'transition-delay': `${index * 0.05}s`,
    'animation-delay': `${index * 0.05}s`,
  };
}

const wordRefs = ref<(HTMLElement | null)[]>([])
const setWordRef = (el: unknown, index: number) => {
  wordRefs.value[index] = el as HTMLElement
}

const refLine = ref<HTMLDivElement | undefined>(undefined);
// ?focus=top keeps the current line at the top of the overlay instead of the
// middle, so a short overlay doesn't cut long (multi-row) lines.
const focusTop = route.query.focus === 'top';
const RELAYOUT_EVENT = 'lyrics-relayout';
function scrollToLine(behavior: ScrollBehavior) {
  refLine.value?.scrollIntoView({behavior, block: focusTop ? "start" : "center"})
}
watch(status, () => {
  // After the DOM update, so the line above already has its finished height
  // and this one its current height (row heights don't move while the words
  // animate, see `.text-lyrics .row`); scrolling earlier aimed at the old
  // layout and the line ended up past the top / below the middle.
  if (status.value === 'current') void nextTick(() => scrollToLine("smooth"))
})
// A line that's already current when it mounts (overlay loaded mid-line or
// while paused) never sees the status change, so bring it into view here,
// and again whenever a line re-lays out (lockWraps) and may have moved it.
function keepCurrentInView() {
  if (status.value === 'current') scrollToLine("instant")
}
onMounted(() => nextTick(keepCurrentInView))
window.addEventListener(RELAYOUT_EVENT, keepCurrentInView)
onBeforeUnmount(() => window.removeEventListener(RELAYOUT_EVENT, keepCurrentInView))

const bigbangWords = [
  'BIG',
  'BANG',
  'BIGBANG',
  '(BANG',
  'BANG)',
]

const bigbangLetters = [
  'B',
  'B.',
  'I',
  'I.',
  'G',
  'G.',
]
const bigbangLines = [
  'B TO THE I TO THE G (BANG BANG)'
]

const pokeWords = [
  'pokémon',
  '(pokémon)',
  'pokémon,',
]

onMounted(() => {
  const bigbang = true
  const pokemon = true
  if (bigbang) {
    wordRefs.value.forEach((el) => {
      if (!el) return;
      const wordUp = (el.textContent ?? '').trim().toUpperCase();

      if (bigbangWords.includes(wordUp)) {
        el.style.fontFamily = 'Earth,sans-serif';
        el.textContent = (el.textContent ?? '').toUpperCase();
        return;
      }
      if (bigbangLines.includes(props.line.text.trim().toUpperCase())) {
        if (bigbangLetters.includes(wordUp)) {
          el.style.fontFamily = 'Earth,sans-serif';
          el.textContent = (el.textContent ?? '').toUpperCase();
          return;
        }
      }
    });
  }
  if (pokemon) {
    wordRefs.value.forEach((el) => {
      if (!el) return;
      const wordUp = (el.textContent ?? '').trim().toLowerCase();

      if (pokeWords.includes(wordUp)) {
        el.classList.add('texto-pokemon')
        el.textContent = (el.textContent ?? '');
        return;
      }
    });
  }
})

const text = computed(() => {
  if (!props.line.text.trim()) {
    // return config()?.defaultTextString ?? '';
    const param = route.query.defaultText
    return (Array.isArray(param) ? param[0] : param) ?? '♪';
  }

  return props.line.text;
});


let onlyFurigana = "";
let onlyKanjis = "";

const romanization = ref('')


const smallKanji = route.query.smallKanji ?? false
const showRomanji = ref(false);
const small = ref('')
onMounted(async () => {
  //TODO: configurable romanization
  // if (!config()?.romanization) return;
  onlyKanjis = text.value.replace(/\(([^|]+)\|([^)]+)\)/g, '$1');
  onlyFurigana = text.value.replace(/\(([^|]+)\|([^)]+)\)/g, '$2');

  const input = canonicalize(onlyFurigana);

  romanization.value = canonicalize(await romanize(input))
  /*await romanize(input).then((result) => {
    romanization.value=canonicalize(result);
  });*/


  showRomanji.value = simplifyUnicode(text.value) !== simplifyUnicode(romanization.value)
  if (smallKanji && showRomanji.value) {
    small.value = 'small'
  }

  await nextTick()
  lockWraps()
  void document.fonts?.ready.then(lockWraps)
})

// Line breaks locked at full size (ported from html5-render's lockWraps).
// Words grow from the upcoming size, and a small row fits more words, so
// letting flex-wrap decide would move words to a new row mid-grow. Lay the
// line out once as if current (full size, bold) in a hidden copy, note which
// words start a row, and force those breaks in every state.
const lineBox = ref<HTMLDivElement | null>(null);
const kanjiBreaks = ref<Set<number>>(new Set());
const romajiBreaks = ref<Set<number>>(new Set());

function rowBreaks(row: Element | null): Set<number> {
  const breaks = new Set<number>();
  if (!row) return breaks;
  let top: number | null = null;
  Array.from(row.children).forEach((word, index) => {
    const wordTop = (word as HTMLElement).offsetTop;
    if (top !== null && wordTop > top + 1) breaks.add(index);
    top = wordTop;
  });
  return breaks;
}

function lockWraps() {
  const box = lineBox.value;
  const host = refLine.value;
  if (!box || !host || box.offsetWidth === 0) return;

  const copy = box.cloneNode(true) as HTMLElement;
  copy.className = 'synced-line current';
  copy.querySelectorAll('.line-break').forEach((el) => el.remove());
  copy.querySelectorAll<HTMLElement>('.word-pop').forEach((el) => {
    el.style.animation = 'none';
  });
  Object.assign(copy.style, {
    position: 'absolute', visibility: 'hidden', pointerEvents: 'none',
    left: '0', top: '0', width: `${box.offsetWidth}px`,
  });
  host.appendChild(copy);

  kanjiBreaks.value = small.value ? new Set() : rowBreaks(copy.querySelector('.row:not(.romaji)'));
  romajiBreaks.value = rowBreaks(copy.querySelector('.romaji'));
  copy.remove();

  // The forced breaks can change this line's height, which moves the current
  // line when this one is above it: tell the current line to re-place itself.
  void nextTick(() => window.dispatchEvent(new Event(RELAYOUT_EVENT)));
}

window.addEventListener('resize', lockWraps);
onBeforeUnmount(() => window.removeEventListener('resize', lockWraps));

/*
 * Outline (ported from html5-render): an SVG filter instead of a ring of 32
 * offset text-shadows. The shadows stack each glyph's antialiased edge, so
 * the edge turns opaque and stair-stepped. The filter grows the glyph alpha
 * by half the width (feMorphology), blurs by the other half and cuts where a
 * straight edge sits exactly one width out: round corners like the old ring,
 * one ~1px antialiased edge. The drop shadow moves into the same filter.
 *
 * Widths match the old ring, 0.05rem + 0.05em of each row's font size, so
 * they're re-read from the rows whenever the line changes state.
 */
const outlineId = `lyric-outline-${useId()}`;
const kanjiRow = ref<HTMLElement | null>(null);
const romajiRow = ref<HTMLElement | null>(null);
const kanjiFontPx = ref(48);
const romajiFontPx = ref(48);
/** Blur at Φ(-1) ≈ 0.159 puts a straight edge one blur-σ out from the dilated shape. */
const OUTLINE_CUT = 0.159;
/** Old drop shadow: text-shadow .5rem .5rem .5rem (CSS blur = 2σ). */
const DROP_OFFSET_PX = 8;
const DROP_SIGMA_PX = 4;

function readRowFonts() {
  if (kanjiRow.value) kanjiFontPx.value = parseFloat(getComputedStyle(kanjiRow.value).fontSize);
  if (romajiRow.value) romajiFontPx.value = parseFloat(getComputedStyle(romajiRow.value).fontSize);
}
watch([status, small, showRomanji], () => nextTick(readRowFonts));
onMounted(() => nextTick(readRowFonts));

function outlineParams(fontPx: number) {
  const width = 0.8 + 0.05 * fontPx; // 0.05rem + 0.05em
  const half = width / 2;
  // ~1px transition: the blurred edge's slope at the cut is φ(1)/σ ≈ 0.242/σ.
  const slope = Math.max(1, half / 0.242);
  return {
    dilate: half.toFixed(2),
    blur: half.toFixed(2),
    slope: slope.toFixed(2),
    intercept: (0.5 - slope * OUTLINE_CUT).toFixed(3),
  };
}
// One filter for the whole line (both rows), so every outline sits under
// every row's glyphs: with a filter per row, the romaji row's outline and
// drop shadow painted over the bottom of the row above. Width follows the
// bigger of the two rows.
const outlineFilters = computed(() => [
  {id: outlineId, ...outlineParams(Math.max(kanjiFontPx.value, showRomanji.value ? romajiFontPx.value : 0))},
]);

onMounted(() => {
  if (durationDiv.value) {
    durationDiv.value.style.setProperty(
      '--lyrics-duration',
      `${props.line.duration / 1000}s`,
      'important'
    );
  }
})


function goToTime() {
  console.log('goToLine', props.line.timeInMs / 100);
  //TODO: call youtube api

}

</script>

<template>
  <div ref="refLine" class="col-12" :style="{'opacity': opacity}">
    <svg class="lyric-outline-defs" width="0" height="0" aria-hidden="true">
      <filter
        v-for="f in outlineFilters" :key="f.id"
        :id="f.id"
        x="-20%" y="-50%" width="140%" height="200%"
        color-interpolation-filters="sRGB"
      >
        <feFlood flood-color="#000" result="black"/>
        <feOffset in="SourceAlpha" :dx="DROP_OFFSET_PX" :dy="DROP_OFFSET_PX" result="dropOffset"/>
        <feGaussianBlur in="dropOffset" :stdDeviation="DROP_SIGMA_PX" result="dropBlur"/>
        <feComposite in="black" in2="dropBlur" operator="in" result="drop"/>
        <feMorphology in="SourceAlpha" operator="dilate" :radius="f.dilate" result="grown"/>
        <feGaussianBlur in="grown" :stdDeviation="f.blur" result="grownBlur"/>
        <feComponentTransfer in="grownBlur" result="outlineAlpha">
          <feFuncA type="linear" :slope="f.slope" :intercept="f.intercept"/>
        </feComponentTransfer>
        <feComposite in="black" in2="outlineAlpha" operator="in" result="outline"/>
        <feMerge>
          <feMergeNode in="drop"/>
          <feMergeNode in="outline"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
    </svg>

    <div v-if="!text">

    </div>
    <div
      v-else
      ref="lineBox"
      :class="['synced-line', status, {shrinking}]"
      @click="goToTime()">
      <div dir="auto" class="description ytmusic-description-shelf-renderer">
        <!--TODO: configurable showTimeCodes
        <yt-formatted-string v-if="config()?.showTimeCodes">
                {{`[${props.line.time}] `}}
              </yt-formatted-string>
         -->
        <!--         TODO: Investigate the animation, even though the duration is properly set, all lines have the same animation duration-->
        <div
          class="text-lyrics texto-con-borde-grueso"
          ref="durationDiv"
          :style="{filter: `url(#${outlineId})`}"
        >
        <span ref="kanjiRow" :class="'row justify-center ' +small">
          <template v-for="(word, index) in onlyKanjis.split(' ')" :key="index">
            <span v-if="kanjiBreaks.has(index)" class="line-break"/>
            <span
                :ref="el=>setWordRef(el,index)"
                :class="{'word-pop': !small}"
                :style="small ? { 'transition-delay': `${index * 0.05}s`,
                      'animation-delay': `${index * 0.05}s`,} : wordStyle(index)">
<!--                      <yt-formatted-string>-->
                {{ word }}&ensp;
            <!--                      </yt-formatted-string>-->
            </span>
          </template>
        </span>

          <!--        TODO: config()?.romanization-->
          <span ref="romajiRow" class="romaji row justify-center texto-con-borde-grueso"
                v-if="showRomanji">
            <template v-for="(word, index) in romanization.split(' ')" :key="index">
              <span v-if="romajiBreaks.has(index)" class="line-break"/>
              <span class="word-pop" :style="wordStyle(index)">
  <!--                      <yt-formatted-string>-->
                  {{ word }}&ensp;
              <!--                      </yt-formatted-string>-->
              </span>
            </template>
        </span>

        </div>
      </div>

    </div>
  </div>


</template>

<style scoped lang="scss">
@use "sass:math";
@use 'sass:list';

// Word pop: upcoming size (3rem of 4rem) to full, ease-out cubic.
// font-size (em of the line's 4rem), so the &ensp; after each word grows
// with it; rows stay put thanks to the locked .line-break elements.
// `both` holds the small size during the delay and the full size after.
.current .word-pop {
  animation: word-pop 450ms cubic-bezier(0.33, 1, 0.68, 1) both;
}

@keyframes word-pop {
  from { font-size: 0.75em; }
  to { font-size: 1em; }
}

// Shrink back when the line ends: every word at once, so the line shrinks as
// one. The line is already 3rem here, so full size is 4/3em; same duration
// and easing as word-pop.
.previous.shrinking .word-pop {
  animation: word-shrink 450ms cubic-bezier(0.33, 1, 0.68, 1) both;
}

@keyframes word-shrink {
  from { font-size: calc(4em / 3); }
  to { font-size: 1em; }
}

// Forced row break from lockWraps().
.line-break {
  flex-basis: 100%;
  width: 100%;
  height: 0;
  padding: 0;
  margin: 0;
}

// Rows of the same lyric line (wraps and the romaji) sit close together;
// the padding puts back the rest of the old 1.5 line-height between lines,
// so different lines stay as far apart as before: 2 × 0.125em + the
// 0.25em of leading = the old 0.5em gap. 1.25, not tighter: Verdana's
// glyph box is ~1.22em and Hangul fallback fonts can be taller, so less
// lets rows run into each other.
// 1.25em, not 1.25: a length is resolved on the row and inherited by the
// words as px, so a row's height follows the line's state (current/previous)
// and stays put while its words grow or shrink. A plain number would scale
// with each word's animated font size and move every line below mid-scroll.
.text-lyrics .row {
  line-height: 1.25em;
}

.synced-line {
  padding-block: 0.125em;
}

.current {
  font-weight: bold;
  font-size: 4rem;
  //-webkit-text-stroke: .5rem black;
}

.upcoming, .previous {
  font-weight: normal;
  font-size: 3rem;
  //-webkit-text-stroke: .2rem black;
}

.upcoming, .previous, .current {
  font-family: Verdana, sans-serif;
  color: white;
  text-shadow: .5rem .5rem .5rem black;
  paint-order: stroke fill;

}

.small {
  font-size: 2rem;
  //-webkit-text-stroke: .3rem black;
}

@mixin text-outline($width: 2px, $color: black) {
  $shadows: ();

  @for $i from -$width through $width {
    @for $j from -$width through $width {
      $shadows: append($shadows, #{$i}px #{$j}px 0 $color, comma);
    }
  }
  $shadows: append($shadows, .5rem .5rem .5rem black, comma);

  text-shadow: $shadows;
}


@mixin math-text-outline($offset, $color, $num-steps: 16) {
  $shadows: ();
  @for $i from 0 to $num-steps {
    //$angle: $i * 360deg / $num-steps;
    $angle: math.div($i * 360deg, $num-steps);
    $x: calc(#{math.cos($angle)} * #{$offset});
    $y: calc(#{math.sin($angle)} * #{$offset});
    $shadows: list.append($shadows, #{$x} #{$y} 0 #{$color}, $separator: comma);
  }
  $shadows: append($shadows, .5rem .5rem .5rem black, comma);

  text-shadow: $shadows;
}

.texto-con-borde-grueso {
  color: white;
  // heavy af
  //@include text-outline(3, black); /* 3px de grosor */

  //Firefox, Safari and (Chrome, since March 2024) broken streamlabs feb 2026
  //-webkit-text-stroke: 5px black;
  //paint-order: stroke fill;


  // Outline and drop shadow come from the SVG filter on each row; none
  // here, or the line's own .5rem shadow would be inherited and doubled.
  text-shadow: none;
}

.lyric-outline-defs {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
  pointer-events: none;
}

.texto-pokemon {
  color: #ffcb02;
  font-family: pokemonFont, serif;
  @include text-outline(5, #0065b0); /* 3px de grosor */
  letter-spacing: 10px;
}

</style>
