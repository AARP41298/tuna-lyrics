<script setup lang="ts">
import {computed, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'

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
watch(status, (s) => {
  if (s === 'current') enteredAt.value = props.current - props.line.timeInMs;
}, {immediate: true});

function wordStyle(index: number) {
  if (status.value !== 'current') {
    return {
      'transition-delay': `${index * 0.05}s`,
      'animation-delay': `${index * 0.05}s`,
    };
  }
  return {'animation-delay': `${index * WORD_DELAY_MS - enteredAt.value}ms`};
}

const wordRefs = ref<(HTMLElement | null)[]>([])
const setWordRef = (el: unknown, index: number) => {
  wordRefs.value[index] = el as HTMLElement
}

const refLine = ref<HTMLDivElement | undefined>(undefined);
watch(status, () => {
  if (status.value === 'current') {
    refLine.value?.scrollIntoView({
      behavior: "smooth",
      block: "center"
    })
  }
})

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
}

window.addEventListener('resize', lockWraps);
onBeforeUnmount(() => window.removeEventListener('resize', lockWraps));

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

    <div v-if="!text">

    </div>
    <div
      v-else
      ref="lineBox"
      :class="'synced-line '+status"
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
        >
        <span :class="'row justify-center ' +small">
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
          <span class="romaji row justify-center texto-con-borde-grueso"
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

// Forced row break from lockWraps().
.line-break {
  flex-basis: 100%;
  width: 100%;
  height: 0;
  padding: 0;
  margin: 0;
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


  @include math-text-outline( $offset: calc(0.05rem + 0.05em),
  $color: black,
  $num-steps: 32);


}

.texto-pokemon {
  color: #ffcb02;
  font-family: pokemonFont, serif;
  @include text-outline(5, #0065b0); /* 3px de grosor */
  letter-spacing: 10px;
}

</style>
