<script setup lang="ts">
import {computed, nextTick, onBeforeMount, onMounted, ref, watch} from 'vue'

import type {LineLyrics} from "src/plugins/synced-lyrics/types";
import {
  canonicalize,
  needsRomanization,
  romanize,
  simplifyUnicode
} from "src/plugins/synced-lyrics/renderer/utils";
import {
  DEFAULT_PROGRESS_COLOR,
  DEFAULT_PROGRESS_TRACK_COLOR,
} from "src/plugins/synced-lyrics/emojiColors";
import {useRoute} from "vue-router";
import {useHeightStore} from "stores/height";
import {useRomanizedStore} from "stores/romanized";

const route = useRoute();


const props = defineProps<{
  line: LineLyrics;
  current: number;
  durationMs: number;
  index: number;
  isLast?: boolean;
  artists?: string[];
  /** Duration of the following line; used to speed up past-line fade during rap. */
  nextDuration: number;
  /** Overlapping vocal column; wrap and layout use half the scene. */
  splitSide?: 'left' | 'right';
}>()

const isSplitLine = computed(() => props.splitSide === 'left' || props.splitSide === 'right');

const durationDiv = ref<HTMLDivElement | null>(null);
const refLine = ref<HTMLDivElement | null>(null);
const kanjiRow = ref<HTMLDivElement | null>(null);
const romanjiRow = ref<HTMLDivElement | null>(null);

/** Word indices that start a new visual line (pre-wrapped at max font). */
const kanjiBreakBefore = ref<number[]>([]);
const romanjiBreakBefore = ref<number[]>([]);

const status = computed(() => {

  if (props.line.timeInMs >= props.current) return 'upcoming';
  if (props.current - props.line.timeInMs >= props.line.duration) return 'previous';
  return 'current';
});

/** Injected empty line at t=0 — keep for timing, hide ♪ + countdown (always showed "3"). */
const isLeadingSilence = computed(
  () => props.index === 0 && !props.line.text.trim(),
);

/** Final empty silence → thank-you message instead of ♪. */
const isClosingSilence = computed(
  () => !!props.isLast && !props.line.text.trim(),
);

const CLOSING_HOLD_MS = 4000;
const CLOSING_FADE_MS = 1000;
const PAST_FADE_MS = 2000;

const cuenta3 = computed(() => {
  const remaining = props.line.timeInMs - props.current
  if (remaining <= 0) {
    return "3"
  }
  if (remaining <= 1000) {
    return "2"
  }
  if (remaining <= 2000) {
    return "1"
  }
  if (remaining <= 3000) {
    return ""
  }
  return ""
})

const prog3 = computed(() => {
  const window = 3000
  const start = props.line.timeInMs - window
  const end = props.line.timeInMs

  if (props.current <= start) return 0
  if (props.current >= end) return 100

  const progress = (props.current - start) / window
  return progress * 100
})


const opacity = computed(() => {
  if (isClosingSilence.value) {
    if (props.current < props.line.timeInMs) {
      const abs = props.line.timeInMs - props.current;
      const maxDiff = 5000;
      const clamped = Math.min(abs, maxDiff);
      const t = 1 - clamped / maxDiff;
      return Math.max(Math.log1p(t * 9) / Math.log1p(9), 0);
    }
    const elapsed = props.current - props.line.timeInMs;
    if (elapsed <= CLOSING_HOLD_MS) return 1;
    if (elapsed >= CLOSING_HOLD_MS + CLOSING_FADE_MS) return 0;
    return 1 - (elapsed - CLOSING_HOLD_MS) / CLOSING_FADE_MS;
  }

  if (status.value === 'current') return 1;

  if (status.value === 'previous') {
    const lineEnd = props.line.timeInMs + props.line.duration;
    const elapsed = props.current - lineEnd;
    const nextGap = props.nextDuration;
    const fadeMs = Math.min(
      PAST_FADE_MS,
      Number.isFinite(nextGap) && nextGap > 0 ? nextGap : PAST_FADE_MS,
    );
    if (elapsed >= fadeMs) return 0;
    if (elapsed <= 0) return 1;
    return 1 - elapsed / fadeMs;
  }

  const abs = Math.abs(props.line.timeInMs - props.current);
  const maxDiff = 5000;
  const clamped = Math.min(abs, maxDiff);

  const t = 1 - clamped / maxDiff;

  const logNorm = Math.log1p(t * 9) / Math.log1p(9);

  //todo: just debug, return to 0
  return Math.max(logNorm, 0);
});

const wordRefs = ref<(HTMLElement | null)[]>([])
const setWordRef = (el: unknown, index: number) => {
  wordRefs.value[index] = el as HTMLElement
}

const romanjiRefs = ref<(HTMLElement | null)[]>([])
const setRomanjiRef = (el: unknown, index: number) => {
  romanjiRefs.value[index] = el as HTMLElement
}

//todo: dinamic rem by resolution
//small: 2rem
const heightStore = useHeightStore();

const baseFont = heightStore.baseFont;
const maxFont = heightStore.maxFont;  // 1080->4 1440->5 2160->6
const maxFontCss = computed(() => `${heightStore.maxFont}vh`);


const wordDelay = 100; // fallback ms between words when no timed words exist

function wordStartMs(index: number): number {
  const timed = props.line.words;
  if (timed && timed.length > 0) {
    return timed[Math.min(index, timed.length - 1)]?.timeInMs ?? props.line.timeInMs;
  }
  return props.line.timeInMs + index * wordDelay;
}

function wordEndMs(index: number, wordCount: number): number {
  if (index < wordCount - 1) {
    return wordStartMs(index + 1);
  }

  const timed = props.line.words?.[index];
  if (timed?.duration !== undefined) {
    return timed.timeInMs + timed.duration;
  }

  const lineEnd = props.line.timeInMs + props.line.duration;
  if (Number.isFinite(lineEnd)) {
    return Math.max(wordStartMs(index) + 80, lineEnd);
  }
  return wordStartMs(index) + 400;
}

type DurationBar = {
  index: number;
  x: number;
  top: number;
  width: number;
  windowH: number;
  pipeH: number;
  rimH: number;
  rimExtra: number;
  stroke: number;
  rimStroke: number;
  /** 0 = full bar above the pipe, 1 = slid all the way in. */
  progress: number;
  rimOpacity: number;
};

const lineHost = ref<HTMLDivElement | null>(null);
const durationBars = ref<DurationBar[]>([]);
const lineLaidOut = ref(false);

const hasWordSync = computed(() => (props.line.words?.length ?? 0) > 0);

let letterMeasure: CanvasRenderingContext2D | null = null;

/** Tall notes paint upward out of the line. Spacing stays the text's own. */
function barHeightForDuration(durationMs: number): number {
  const scale = heightStore.height / 1080;
  return Math.max(6 * scale, durationMs * 0.09 * scale);
}

function letterWidthOf(el: HTMLElement): number {
  const cs = getComputedStyle(el);
  const fontSize = parseFloat(cs.fontSize) || 16;
  const sample = [...(el.textContent ?? '').replace(/\s/g, '')][0] ?? 'n';
  if (!letterMeasure) {
    letterMeasure = document.createElement('canvas').getContext('2d');
  }
  if (!letterMeasure) return fontSize * 0.62;
  letterMeasure.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  return Math.max(fontSize * 0.35, letterMeasure.measureText(sample).width);
}

function updateDurationBars(current: number) {
  const host = lineHost.value;
  if (
    !host ||
    !hasWordSync.value ||
    status.value !== 'current' ||
    isClosingSilence.value ||
    isLeadingSilence.value ||
    !props.line.text.trim()
  ) {
    durationBars.value = [];
    return;
  }

  const hostRect = host.getBoundingClientRect();
  const wordCount = displayWords.value.length;
  const scale = heightStore.height / 1080;
  const stroke = Math.max(1.75, scale * 2.2);
  const rimStroke = stroke * 1.45;
  const gap = Math.max(2, scale * 4);
  const firstWord = wordRefs.value.find((el): el is HTMLElement => !!el);
  const width = firstWord ? Math.round(letterWidthOf(firstWord)) : 12;
  const bars: DurationBar[] = [];

  wordRefs.value.forEach((el, index) => {
    if (!el) return;
    const startMs = wordStartMs(index);
    const endMs = Math.max(startMs + 40, wordEndMs(index, wordCount));
    if (current >= endMs) return;

    const duration = endMs - startMs;
    const progress = current <= startMs ? 0 : (current - startMs) / duration;
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const fontSize = parseFloat(cs.fontSize) || 16;
    const windowH = Math.round(barHeightForDuration(duration));
    const rimH = Math.round(Math.max(rimStroke * 2 + stroke, width * 0.36));
    const cover = Math.round(rimH * 0.62);
    const pipeH = windowH + rimH - cover;
    const outline = heightStore.height * 0.005 + fontSize * 0.22;
    // rect includes the word's duck, so its pipe dips together with it.
    const baseY = rect.top - hostRect.top - gap - outline;
    const x =
      cs.direction === 'rtl'
        ? rect.right - hostRect.left - width
        : rect.left - hostRect.left;
    const rimOpacity = progress <= 0.72 ? 1 : Math.max(0, 1 - (progress - 0.72) / 0.28);

    bars.push({
      index,
      x: Math.round(x),
      top: Math.round(baseY - pipeH),
      width,
      windowH,
      pipeH,
      rimH,
      rimExtra: Math.round(Math.max(width * 0.46, stroke * 3)),
      stroke,
      rimStroke,
      progress,
      rimOpacity,
    });
  });

  durationBars.value = bars;
}

const smallKanji = route.query.smallKanji ?? false
const romanizedStore = useRomanizedStore()

let romWorkDone = false
let mountedLayoutDone = false
let signaledReady = false

function signalLineReady() {
  if (signaledReady || !romWorkDone || !mountedLayoutDone) return
  signaledReady = true
  romanizedStore.lineReady()
}

async function finishLineLayout() {
  applySpecialFonts(wordRefs.value)
  applySpecialFonts(romanjiRefs.value)
  await nextTick()
  lockWraps()
  await nextTick()
  lineLaidOut.value = true
  updateDurationBars(props.current)
}

watch(
  () => props.current,
  async (current) => {
    romanizedStore.extraPlus()
    wordRefs.value.forEach((el, index) => {
      romanizedStore.extraPlus()
      popWord(el, index, current, small.value)
      romanizedStore.extraReady()
    });

    romanjiRefs.value.forEach((el, index) => {
      romanizedStore.extraPlus()
      popWord(el, index, current)
      romanizedStore.extraReady()
    });
    if (lineLaidOut.value) {
      await nextTick()
      updateDurationBars(current)
    }
    romanizedStore.extraReady()
  },
  {immediate: true}
);

const SUNG_FADE_MS = 330;
const GLOW_FADE_MS = 330;
const DUCK_MS = 450;
const DUCK_VH = 1.2;
const UNSUNG_OPACITY = 0.45;

/** 0 → 1 → 0 dip: quick drop, slower settle back to the baseline. */
function duckAmount(elapsed: number): number {
  if (elapsed <= 0 || elapsed >= DUCK_MS) return 0;
  const p = elapsed / DUCK_MS;
  if (p < 0.35) {
    const t = p / 0.35;
    return 1 - (1 - t) * (1 - t);
  }
  const t = (p - 0.35) / 0.65;
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Words stay at full size; singing a word lights it up (YouTube Music "fancy"):
 * full opacity, a soft glow while the line is current, and a quick duck on
 * word-synced lines. Everything derives from `current` so frame renders match.
 */
function popWord(el: HTMLElement | null, index: number, current: number, small: string = '') {

  if (!el) return;
  el.style.fontSize = small === 'small' ? `${heightStore.smallFont}vh` : `${maxFont}vh`;
  el.style.fontWeight = small === 'small' ? '' : 'bold';

  const lineFinished = status.value === 'previous';
  const startTime = wordStartMs(index);
  const elapsed = current - startTime;
  const hasStarted = lineFinished || elapsed >= 0;

  let opacity = UNSUNG_OPACITY;
  let glow = 0;
  let duck = 0;

  if (hasStarted) {
    const fadeT = lineFinished ? 1 : Math.min(1, elapsed / SUNG_FADE_MS);
    opacity = UNSUNG_OPACITY + (1 - UNSUNG_OPACITY) * fadeT;

    if (lineFinished) {
      const sinceEnd = current - (props.line.timeInMs + props.line.duration);
      glow = Math.max(0, 1 - sinceEnd / GLOW_FADE_MS);
    } else {
      glow = fadeT;
      if (hasWordSync.value) duck = duckAmount(elapsed);
    }
  }

  el.style.opacity = `${opacity}`;
  el.style.filter = glow > 0
    ? `drop-shadow(0 0 1.5vh rgba(255, 255, 255, ${0.55 * glow}))`
    : '';
  // transform, not `translate`: the renderer's Chromium 93 predates the translate property.
  el.style.transform = duck > 0 ? `translateY(${DUCK_VH * duck}vh)` : '';
}

function getMeasureWidth(): number {
  if (isSplitLine.value) {
    const column = refLine.value?.clientWidth;
    if (column && column > 0) return column;

    const scene = document.getElementById('scene');
    if (scene && scene.clientWidth > 0) return Math.floor(scene.clientWidth / 2);
  }

  const scene = document.getElementById('scene');
  if (scene && scene.clientWidth > 0) return scene.clientWidth;

  const container = document.querySelector('.lyric-container');
  if (container instanceof HTMLElement && container.clientWidth > 0) {
    return container.clientWidth;
  }

  return 0;
}

/**
 * Simulate the line at max (bold) font inside a hidden clone and record
 * where flex-wrap would split, so those breaks exist before words pop in.
 * Width must be the full scene — the live row shrink-wraps to current text,
 * which would otherwise look like a wrap every 2–3 words.
 */
function findWrapBreaks(
  row: HTMLElement | null,
  measureFontVh: number,
): number[] {
  if (!row) return [];

  const availableWidth = getMeasureWidth();
  const mountAt = document.getElementById('scene') ?? durationDiv.value ?? refLine.value;
  if (!mountAt || availableWidth <= 0) return [];

  const wordCount = row.querySelectorAll(':scope > .lyric-word').length;
  if (wordCount < 2) return [];

  const clone = row.cloneNode(true) as HTMLElement;
  clone.classList.add('lyric-measure-clone');
  clone.classList.remove('items-center');
  clone.style.alignItems = 'flex-start';
  clone.style.fontFamily = 'Verdana, sans-serif';
  clone.style.boxSizing = 'border-box';
  clone.style.position = 'absolute';
  clone.style.visibility = 'hidden';
  clone.style.pointerEvents = 'none';
  clone.style.left = '0';
  clone.style.top = '0';
  clone.style.width = `${availableWidth}px`;
  clone.style.minWidth = `${availableWidth}px`;
  clone.style.maxWidth = `${availableWidth}px`;
  clone.querySelectorAll('.lyric-line-break').forEach((el) => el.remove());

  clone.querySelectorAll<HTMLElement>(':scope > .lyric-word').forEach((el) => {
    el.style.fontSize = `${measureFontVh}vh`;
    el.style.fontWeight = 'bold';
    el.style.flexShrink = '0';
  });

  mountAt.appendChild(clone);

  try {
    const cloneWords = clone.querySelectorAll<HTMLElement>(':scope > .lyric-word');
    const breaks: number[] = [];
    let lastTop = cloneWords[0]?.offsetTop ?? 0;
    for (let i = 1; i < cloneWords.length; i++) {
      const wordEl = cloneWords[i];
      if (!wordEl) continue;
      const top = wordEl.offsetTop;
      if (top > lastTop + 1) {
        breaks.push(i);
        lastTop = top;
      }
    }
    return breaks;
  } finally {
    clone.remove();
  }
}

function lockWraps() {
  const kanjiFont = small.value === 'small' ? heightStore.smallFont : maxFont;
  kanjiBreakBefore.value = findWrapBreaks(kanjiRow.value, kanjiFont);
  romanjiBreakBefore.value = findWrapBreaks(romanjiRow.value, maxFont);
}

const bigbangWordCores = new Set([
  'BIG',
  'BANG',
  'BIGBANG',
  'BIGZ',
])

const bigbangLetterCores = new Set([
  'B',
  'I',
  'G',
])

function normalizeArtistName(name: string): string {
  return name.trim().toUpperCase().replace(/[\s._-]+/g, '')
}

function lyricLetters(word: string): string {
  return word
    .trim()
    .toUpperCase()
    .replace(/[‘’‛ʻʼ]/g, "'")
    .replace(/[^A-Z]/g, '')
}

function isBigbangWord(word: string): boolean {
  return bigbangWordCores.has(lyricLetters(word))
}

function isBigbangLetterLine(text: string): boolean {
  const n = text
    .trim()
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
  return n.includes('B TO THE I TO THE G')
}

function isBigbangLetter(word: string): boolean {
  return bigbangLetterCores.has(lyricLetters(word))
}

const isBigbang = computed(() =>
  (props.artists ?? []).some((a) => normalizeArtistName(a) === 'BIGBANG'),
)

const pokeWords = [
  'pokémon',
  '(pokémon)',
  'pokémon,',
]

function applySpecialFonts(els: (HTMLElement | null)[]) {
  els.forEach((el) => {
    if (!el) return;
    const word = el.textContent ?? '';

    if (isBigbang.value) {
      if (isBigbangWord(word) || (isBigbangLetterLine(props.line.text) && isBigbangLetter(word))) {
        el.style.fontFamily = 'Earth,sans-serif';
        el.textContent = word.toUpperCase();
        return;
      }
    }

    const wordUp = word.trim().toLowerCase();
    if (pokeWords.includes(wordUp)) {
      el.classList.add('texto-pokemon')
    }
  });
}

onMounted(async () => {
  await finishLineLayout()
  mountedLayoutDone = true
  signalLineReady()
})


const text = computed(() => {
  if (isClosingSilence.value) {
    return 'Gracias por ver 🫰';
  }
  if (!props.line.text.trim()) {
    // return config()?.defaultTextString ?? '';
    const param = route.query.defaultText
    return (Array.isArray(param) ? param[0] : param) ?? '♪';
  }

  return props.line.text;
});

const displayWords = computed(() => {
  if (isClosingSilence.value || isLeadingSilence.value) {
    return onlyKanjis.value.split(' ');
  }
  if (props.line.words?.length) {
    return props.line.words.map((word) => word.word.trimEnd());
  }
  return onlyKanjis.value.split(' ');
});


let onlyFurigana = "";
const onlyKanjis = ref("");

const romanization = ref('')


const showRomanji = ref(false);
const small = ref('')
onBeforeMount(async () => {
  if (isLeadingSilence.value) {
    romWorkDone = true
    signalLineReady()
    return
  }

  if (isClosingSilence.value) {
    onlyKanjis.value = text.value
    onlyFurigana = text.value
    romanization.value = 'Thanks for watching'
    showRomanji.value = true
    await finishLineLayout()
    romWorkDone = true
    signalLineReady()
    return
  }

  //TODO: configurable romanization
  // if (!config()?.romanization) return;
  onlyKanjis.value = text.value.replace(/\(([^|]+)\|([^)]+)\)/g, '$1');
  onlyFurigana = text.value.replace(/\(([^|]+)\|([^)]+)\)/g, '$2');
  const input = canonicalize(onlyFurigana);

  if (needsRomanization(input)) {
    romanization.value = canonicalize(await romanize(input))
    showRomanji.value = simplifyUnicode(input) !== simplifyUnicode(romanization.value)
  } else {
    romanization.value = input
    showRomanji.value = false
  }

  if (smallKanji && showRomanji.value) {
    small.value = 'small'
  }

  await finishLineLayout()
  romWorkDone = true
  signalLineReady()
})


function goToTime() {
  console.log('goToLine', props.line.timeInMs / 100);
  //TODO: call youtube api

}

const progressColor = computed(
  () => props.line.progressColor ?? DEFAULT_PROGRESS_COLOR,
);
const progressTrackColor = computed(
  () => props.line.progressTrackColor ?? DEFAULT_PROGRESS_TRACK_COLOR,
);
const progressStyle = computed(() => ({
  '--progress-color': progressColor.value,
  '--progress-track-color': progressTrackColor.value,
}));

</script>

<template>
  <div
    ref="refLine"
    :class="{
      'col-12': !isSplitLine,
      'lyric-split-line': isSplitLine,
      'leading-silence': isLeadingSilence,
      'lyric-line-current': status === 'current',
      'lyric-line-previous': status === 'previous',
    }"
    :style="{ opacity: isLeadingSilence ? 0 : opacity }"
    :aria-hidden="isLeadingSilence || (isClosingSilence && opacity <= 0)"
  >
    <template v-if="!isLeadingSilence">
    <div v-if="!text">

    </div>
    <div
      v-else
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

          <div class="lyric-line-host" ref="lineHost">
            <div
              v-if="durationBars.length"
              class="lyric-pipe-layer"
              aria-hidden="true"
            >
              <div
                v-for="bar in durationBars"
                :key="bar.index"
                class="lyric-pipe"
                :style="{
                  left: bar.x + 'px',
                  top: bar.top + 'px',
                  width: bar.width + 'px',
                  height: bar.pipeH + 'px',
                  '--pipe-color': progressColor,
                  '--pipe-stroke': bar.stroke + 'px',
                  '--pipe-rim-h': bar.rimH + 'px',
                  '--pipe-rim-extra': bar.rimExtra + 'px',
                  '--pipe-rim-stroke': bar.rimStroke + 'px',
                }"
              >
                <div class="lyric-pipe-window" :style="{ height: bar.windowH + 'px' }">
                  <div
                    class="lyric-pipe-bar"
                    :style="{ transform: `translateY(${bar.progress * 100}%)` }"
                  />
                </div>
                <div
                  class="lyric-pipe-rim"
                  :style="{ opacity: bar.rimOpacity }"
                />
              </div>
            </div>
          <div ref="kanjiRow" class="row justify-center items-center">
            <!--              color="teal"-->
            <q-circular-progress
              v-if="!showRomanji && !isClosingSilence"
              show-value
              instant-feedback
              :font-size="(maxFont-1)+'vh'"
              :value="prog3"
              :size="(maxFont+1)+'vh'"
              :thickness="0.2"
              track-color="grey-3"
              :style="progressStyle"
              class="q-ma-md texto-bordecito emoji-progress"
            >
              {{ cuenta3 }}
            </q-circular-progress>
            <template v-for="(word, index) in displayWords" :key="'k-'+index">
              <div
                v-if="kanjiBreakBefore.includes(index)"
                class="lyric-line-break"
              />
              <span
                class="lyric-word"
                :ref="el=>setWordRef(el,index)"
              >
                    {{ word }}{{ word.endsWith('-') ? '' : '\u2002' }}
              </span>
            </template>
            <img
              v-if="isClosingSilence"
              class="mexico-flag"
              :style="{ height: baseFont + 'vh' }"
              src="/icons/flag-mexico.png"
              alt="🇲🇽"
            >
          </div>
          </div>

          <!--        TODO: config()?.romanization-->
          <div class="romaji row justify-center texto-con-borde-grueso"
               ref="romanjiRow"
               v-if="showRomanji">
            <q-circular-progress
              v-if="!isClosingSilence"
              show-value
              instant-feedback
              :font-size="(maxFont-1)+'vh'"
              :value="prog3"
              :size="(maxFont+1)+'vh'"
              :thickness="0.2"
              track-color="grey-3"
              :style="progressStyle"
              class="q-ma-md texto-bordecito emoji-progress"
            >
              {{ cuenta3 }}
            </q-circular-progress>
            <template v-for="(word, index) in romanization.split(' ')" :key="'r-'+index">
              <div
                v-if="romanjiBreakBefore.includes(index)"
                class="lyric-line-break"
              />
              <span
                class="lyric-word"
                :ref="el=>setRomanjiRef(el,index)"
              >
  <!--                      <yt-formatted-string>-->
                  {{ word }}{{ word.endsWith('-') ? '' : '\u2002' }}
              <!--                      </yt-formatted-string>-->
              </span>
            </template>
          </div>

        </div>
      </div>

    </div>
    </template>
  </div>


</template>

<style scoped lang="scss">
@use "sass:math";
@use 'sass:list';

:deep(.emoji-progress .q-circular-progress__circle) {
  color: var(--progress-color, #2c00cc);
}

:deep(.emoji-progress .q-circular-progress__track) {
  stroke: var(--progress-track-color, #e0e0e0);
}

.lyric-split-line {
  width: 100%;
}

.leading-silence {
  height: 0;
  overflow: hidden;
  pointer-events: none;
}

.text-lyrics {
  position: relative;
  line-height: 1.45;
}

.lyric-line-host {
  position: relative;
  width: 100%;
  overflow: visible;
}

.lyric-line-current {
  position: relative;
  z-index: 1;
}

.lyric-line-previous {
  position: relative;
  z-index: 2;
}

.lyric-pipe-layer {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 0;
  overflow: visible;
  pointer-events: none;
  z-index: 1;
  text-shadow: none;
}

.lyric-pipe {
  position: absolute;
  pointer-events: none;
  text-shadow: none;
}

.lyric-pipe-window {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  overflow: hidden;
}

.lyric-pipe-bar {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  background: var(--pipe-color);
  border: var(--pipe-stroke) solid #000;
  border-bottom: 0;
  border-radius: 2px 2px 0 0;
}

.lyric-pipe-rim {
  position: absolute;
  left: 50%;
  bottom: 0;
  z-index: 1;
  width: calc(100% + var(--pipe-rim-extra));
  height: var(--pipe-rim-h);
  box-sizing: border-box;
  background: #9a9a9a;
  border: var(--pipe-rim-stroke) solid #000;
  border-radius: 2px;
  transform: translateX(-50%);
}

.lyric-line-break {
  flex-basis: 100%;
  height: 0;
  overflow: hidden;
  margin: 0;
  padding: 0;
  border: none;
  pointer-events: none;
}

.lyric-measure-clone {
  position: absolute;
  left: 0;
  top: 0;
  visibility: hidden;
  pointer-events: none;
  z-index: -1;
}

.mexico-flag {
  display: inline-block;
  vertical-align: middle;
  margin-left: 0.15em;
}

.lyric-word {
  display: inline-block;
}

.lyric-line-host > .row {
  position: relative;
  z-index: 2;
}

.current {
  font-weight: bold;
}

.previous {
  font-weight: bold;
}

.previous .lyric-word {
  font-size: v-bind(maxFontCss);
  font-weight: bold;
}

.upcoming {
  font-weight: normal;
}

.upcoming, .previous, .current {
  font-family: Verdana, sans-serif;
  //font-family: ;
  color: white;
  paint-order: stroke fill;

}

.small {
  //font-size: 2rem;
  //-webkit-text-stroke: .3rem black;
}

@mixin text-outline($width: 2px, $color: black) {
  $shadows: ();

  @for $i from -$width through $width {
    @for $j from -$width through $width {
      $shadows: append($shadows, #{$i}px #{$j}px 0 $color, comma);
    }
  }
  $shadows: append($shadows, .5vh .5vh .5vh black, comma);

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
  $shadows: append($shadows, 1.75vh 1.75vh 1.75vh black, comma);

  text-shadow: $shadows;
}

.texto-con-borde-grueso {
  color: white;
  // heavy af
  //@include text-outline(3, black); /* 3px de grosor */

  //Firefox, Safari and (Chrome, since March 2024) broken streamlabs feb 2026
  //-webkit-text-stroke: 5px black;
  //paint-order: stroke fill;


  @include math-text-outline($offset: calc(.5vh + 0.2em),
  $color: black,
  $num-steps: 32);
}

.texto-bordecito {
  color: white;

  @include math-text-outline($offset: calc(.05vh),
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
