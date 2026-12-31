<script setup lang="ts">
import {READY_LEAD_MS, READY_RAMP_MS} from "src/plugins/synced-lyrics/layout/timing";
import {computed, nextTick, onBeforeMount, onBeforeUnmount, onMounted, ref, useId, watch} from 'vue'

import GlitterGrains from "components/GlitterGrains.vue";
import type {LineLyrics} from "src/plugins/synced-lyrics/types";
import {
  canonicalize,
  needsRomanization,
  romanize,
  romanizeWords,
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
  /** Per-song emoji → image URL; matching emojis render as images. */
  emojiImages?: Record<string, string> | undefined;
  /** When the next line with lyrics starts; a silence counts down to it. */
  nextLyricMs?: number | undefined;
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

/** Final empty silence → thank-you message instead of ♪. */
const isClosingSilence = computed(
  () => !!props.isLast && !props.line.text.trim(),
);

/** Empty line before the first lyrics or mid-song: shows ♪ and counts down to the next lyrics. */
const isSilence = computed(() => !isClosingSilence.value && !props.line.text.trim());

const CLOSING_HOLD_MS = 4000;
const CLOSING_FADE_MS = 1000;
/** A finished line fades out over this long, or faster when the next line is shorter. */
const PAST_FADE_MS = 1000;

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

/** A silence's first number stays at least this long, so none flashes by. */
const SILENCE_MIN_COUNT_MS = 500;

/** ms from the silence's start to the next lyrics. */
const silenceMs = computed(
  () => (props.nextLyricMs ?? props.line.timeInMs + props.line.duration) - props.line.timeInMs,
);
const silenceStarted = computed(
  () => isSilence.value && props.current >= props.line.timeInMs && Number.isFinite(silenceMs.value),
);

/** The intro's silence starts at 0:00, so it has no 1, 2, 3 before it. */
const isIntro = computed(() => isSilence.value && props.line.timeInMs <= 0);
/**
 * First number of a silence's countdown. The partial second at the start goes
 * to the number before it: the lead-in's "3" holds until a whole second begins.
 * 0: too short for a whole 3, 2, 1, 0, so the "3" stays.
 */
const silenceFirstCount = computed(() => {
  const count = Math.floor((silenceMs.value - SILENCE_MIN_COUNT_MS) / 1000);
  return count >= 2 ? count : 0;
});
const silenceLeftMs = computed(() => props.line.timeInMs + silenceMs.value - props.current);
const silenceCountingDown = computed(
  () => silenceStarted.value && !isIntro.value && silenceLeftMs.value <= silenceFirstCount.value * 1000 && silenceFirstCount.value > 0,
);

/**
 * Countdown ring. Every line counts 1, 2, 3 while it fills. A mid-song silence
 * then counts the seconds left down to 0 while it empties. The intro only
 * counts down, and fills until the first lyrics.
 */
const ringProgress = computed(() => {
  if (silenceCountingDown.value) {
    return Math.max(0, silenceLeftMs.value / (silenceFirstCount.value * 1000)) * 100;
  }
  if (isIntro.value && silenceStarted.value && silenceMs.value > 0) {
    return Math.min(100, (props.current / silenceMs.value) * 100);
  }
  return prog3.value;
});
const ringCount = computed(() => {
  const secondsLeft = Math.max(0, Math.ceil(silenceLeftMs.value / 1000));
  if (silenceCountingDown.value) return String(secondsLeft);
  if (isIntro.value && silenceStarted.value) {
    // Starts on a whole second too, instead of flashing the partial one.
    const first = Math.max(0, Math.ceil((silenceMs.value - SILENCE_MIN_COUNT_MS) / 1000));
    return String(Math.min(secondsLeft, first));
  }
  return cuenta3.value;
});
/** Shrinks numbers of two or more digits to fit inside the ring. */
const ringCountStyle = computed(() => ({
  filter: `url(#${countdownOutlineId})`,
  ...(ringCount.value.length > 1 ? {fontSize: `${(1.2 / ringCount.value.length).toFixed(3)}em`} : {}),
}));


/**
 * Upcoming lines are hidden, then fade 0 → 1 linearly over READY_RAMP_MS,
 * ending READY_LEAD_MS before the line starts so it can be read while the
 * previous one is still being sung.
 */
function upcomingOpacity(): number {
  const untilReady = props.line.timeInMs - READY_LEAD_MS - props.current;
  return Math.min(1, Math.max(0, 1 - untilReady / READY_RAMP_MS));
}

const opacity = computed(() => {
  if (isClosingSilence.value) {
    if (props.current < props.line.timeInMs) return upcomingOpacity();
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

  return upcomingOpacity();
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
const maxFont = heightStore.maxFont;  // vh, already fitted to the output size
const maxFontCss = computed(() => `${heightStore.maxFont}vh`);


/*
 * Word outline: an SVG filter instead of a ring of offset text-shadows. The
 * shadows stack each glyph's antialiased edge dozens of times, so the edge
 * turns opaque and stair-stepped; -webkit-text-stroke is smooth but its
 * miter joins spike on A, V, W at this width. The filter grows the glyph
 * alpha by half the width (feMorphology), blurs by the other half and cuts
 * at the level where a straight edge sits exactly one width out: round
 * corners like the old ring, with a single ~1px antialiased edge.
 */
const outlineId = `lyric-outline-${useId()}`;
/** Fonts are in vh, so filter sizes (px) follow the real viewport, and shrink with them on narrow shapes. */
const viewportH = ref(typeof window === 'undefined' ? 1080 : window.innerHeight);
const vhPx = computed(() => viewportH.value / 100 * heightStore.fit);
function onViewportResize() {
  viewportH.value = window.innerHeight;
}
/**
 * Outline width: 0.5vh + 2.8px. The old ring was `0.5vh + 0.2em`, but a
 * text-shadow's em resolves where it's declared (the 14px row), not per word,
 * so it was 0.5vh + 2.8px for every word size. Kept identical.
 */
const OUTLINE_VH = 0.5;
const OUTLINE_PX = 2.8;
/** White drop shadow under the glyphs: offset and blur, vh. */
const DROP_VH = 0.8;
/** Blur at Φ(-1) ≈ 0.159 puts a straight edge one blur-σ out from the dilated shape. */
const OUTLINE_CUT = 0.159;

/** Filter parameters for an outline `width` px wide (see the recipe above). */
function outlineParams(width: number) {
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
const outlineFilter = computed(() =>
  outlineParams(OUTLINE_VH * vhPx.value + OUTLINE_PX),
);
/** Countdown digit in the progress ring: thin black outline, no drop shadow (was a 0.25vh ring of 32 text-shadows). */
const countdownOutlineId = `${outlineId}-countdown`;
const COUNTDOWN_OUTLINE_VH = 0.25;
const countdownFilter = computed(() =>
  outlineParams(COUNTDOWN_OUTLINE_VH * vhPx.value),
);
/** Pokémon words: a blue ring inside the usual black outline (was an 11×11 grid of 5px text-shadows). */
const pokemonOutlineId = `${outlineId}-pokemon`;
const POKEMON_OUTLINE_PX = 5;
const POKEMON_OUTLINE_COLOR = '#0065b0';
const pokemonFilter = computed(() => outlineParams(POKEMON_OUTLINE_PX));
const dropShadow = computed(() => {
  const px = DROP_VH * vhPx.value;
  // CSS shadow blur is 2σ.
  return {offset: px.toFixed(2), blur: (px / 2).toFixed(2)};
});

/**
 * Sung-word glow: a white halo traced from the glyphs inside the outline
 * filter. It was a CSS drop-shadow after the outline filter, which haloed the
 * wide black drop shadow too, so it swelled into a milky blob offset to the
 * lower right. Each word gets its own copy of the filter so its halo opacity
 * can ramp continuously (flood-opacity is set per frame in popWord).
 */
const GLOW_VH = 0.9;      // halo blur σ, vh
const GLOW_ALPHA = 0.6;   // halo opacity at full glow
const glowBlur = computed(() => (GLOW_VH * vhPx.value).toFixed(2));
/** The halo starts at the outline's outer edge, so the black ring doesn't hide it. */
const glowDilate = computed(() => (Number(outlineFilter.value.dilate) * 2).toFixed(2));
const glowFilterId = (row: 'k' | 'r', index: number) => `${outlineId}-${row}${index}`;
const wordFilters = computed(() => [
  {id: outlineId, glow: false},
  ...displayWords.value.map((_, i) => ({id: glowFilterId('k', i), glow: true})),
  ...(showRomanji.value
    ? romanjiWords.value.map((_, i) => ({id: glowFilterId('r', i), glow: true}))
    : []),
]);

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

type WordUnderscore = {
  index: number;
  /** Being sung now; drawn above the bars it overlaps. */
  active: boolean;
  x: number;
  top: number;
  width: number;
  height: number;
  stroke: number;
  /** 0 → 1: how much of the word has been sung; fills the bar. */
  progress: number;
  rtl: boolean;
};

const lineHost = ref<HTMLDivElement | null>(null);
const underscores = ref<WordUnderscore[]>([]);
const lineLaidOut = ref(false);

const hasWordSync = computed(() => (props.line.words?.length ?? 0) > 0);

/** A word sung this long (ms) gets the reference bar below. */
const UNDERSCORE_REF_MS = 300;
/** Reference bar length, × font size. */
const UNDERSCORE_REF_LENGTH_EM = 0.9;
/** Reference bar thickness, × font size. */
const UNDERSCORE_REF_THICK_EM = 0.14;
/**
 * Length grows as duration^p. 1 would fill every bar at exactly the same
 * speed but make long notes huge; below 1 compresses them.
 */
const UNDERSCORE_LENGTH_POWER = 0.6;
/** Space kept between a bar's end and the next word's bar, × font size. */
const UNDERSCORE_GAP_EM = 0.2;

/**
 * Underscore size from the word's duration only (not its spelling), so every
 * bar fills at a similar pace: quick words get short bars, held notes long
 * ones. Bars keep the base thickness while they fit in `room` (up to the next
 * word on the same row). A short word holding a long note has no room for
 * that length, so it gets the room's length and the missing length turns
 * into thickness (same area). Thickness is capped; past the cap the bar runs
 * past its room.
 */
function underscoreSize(
  fontSize: number,
  durationMs: number,
  room: number,
): { width: number; height: number } {
  const scale = heightStore.height / 1080;
  const r = durationMs / UNDERSCORE_REF_MS;
  const baseThick = fontSize * UNDERSCORE_REF_THICK_EM;
  const wanted = Math.max(
    fontSize * 0.25,
    fontSize * UNDERSCORE_REF_LENGTH_EM * Math.pow(r, UNDERSCORE_LENGTH_POWER),
  );

  let width = wanted;
  let height = baseThick;
  if (wanted > room) {
    width = Math.max(fontSize * 0.25, room);
    height = Math.min(fontSize * 0.5, baseThick * (wanted / width));
    width = (wanted * baseThick) / height;
  }
  return {width, height: Math.max(2 * scale, height)};
}

/** Only lines with word timestamps; untimed lines have no per-word timing. */
const showsUnderscores = computed(
  () =>
    !isClosingSilence.value &&
    !!props.line.text.trim() &&
    hasWordSync.value,
);

/** One per timed word on word-synced lines, so they line up with the original. */
const romanjiWords = computed(() => timedRomanization.value ?? romanization.value.split(' '));

/**
 * Underscores go under the big row: the romanization when ?smallKanji shrinks
 * the original. Its words line up one to one with the timed words, except on
 * lines with a (kanji|reading) override that splits differently; those keep
 * them under the original.
 */
const underscoresOnRomanji = computed(
  () =>
    small.value === 'small' &&
    showRomanji.value &&
    romanjiWords.value.length === displayWords.value.length,
);

function underscoreWordEls(): (HTMLElement | null)[] {
  return underscoresOnRomanji.value ? romanjiRefs.value : wordRefs.value;
}

/**
 * Room below the underscored row, so a ducked word's bar clears the next row
 * or line (and its countdown). Constant per line, not per frame, so line
 * heights stay stable.
 */
const underscorePad = computed(() =>
  showsUnderscores.value ? `${DUCK_VH + maxFont * 0.3}vh` : '0',
);
const kanjiRowPad = computed(() =>
  underscoresOnRomanji.value ? undefined : {paddingBottom: underscorePad.value},
);
const romanjiRowPad = computed(() =>
  underscoresOnRomanji.value ? {paddingBottom: underscorePad.value} : undefined,
);

function updateUnderscores(current: number) {
  const host = lineHost.value;
  if (
    !host ||
    !showsUnderscores.value ||
    opacity.value <= 0 ||
    isClosingSilence.value ||
    !props.line.text.trim()
  ) {
    underscores.value = [];
    return;
  }

  const hostRect = host.getBoundingClientRect();
  const wordCount = displayWords.value.length;
  const scale = heightStore.height / 1080;
  // Whole pixels keep the outline edges crisp.
  const stroke = Math.max(2, Math.round(scale * 2));
  const list: WordUnderscore[] = [];
  const els = underscoreWordEls().slice(0, wordCount);
  const rects = els.map((el) => el?.getBoundingClientRect() ?? null);

  els.forEach((el, index) => {
    const rect = rects[index];
    if (!el || !rect) return;
    const startMs = wordStartMs(index);
    const endMs = Math.max(startMs + 40, wordEndMs(index, wordCount));
    const duration = endMs - startMs;
    // Every word has one: empty before it's sung, filling while, full after.
    const progress = Math.min(1, Math.max(0, (current - startMs) / duration));
    // rect includes the word's duck, so its underscore dips together with it.
    const cs = getComputedStyle(el);
    const fontSize = parseFloat(cs.fontSize) || 16;
    const rtl = cs.direction === 'rtl';

    // Room runs to the next word on the same row; the last word of a row
    // (the line's final word included) can run on to the line's edge.
    const next = rects[index + 1];
    const sameRow = !!next && Math.abs(next.top - rect.top) < fontSize * 0.5;
    const gap = fontSize * UNDERSCORE_GAP_EM;
    const room = sameRow
      ? (rtl ? rect.right - next.right : next.left - rect.left) - gap
      : (rtl ? rect.right - hostRect.left : hostRect.right - rect.left);
    const {width, height} = underscoreSize(fontSize, duration, room);
    // Starts where the word starts, like a timeline.
    const start = rtl ? rect.right - hostRect.left - width : rect.left - hostRect.left;
    const left = Math.min(Math.max(0, start), Math.max(0, hostRect.width - width));

    list.push({
      index,
      active: current >= startMs && current < endMs,
      x: Math.round(left),
      // Below the descenders of g, y, p so they don't overlap the bar.
      top: Math.round(rect.bottom - hostRect.top + fontSize * 0.06),
      width: Math.round(width),
      height: Math.max(1, Math.round(height)),
      stroke,
      progress,
      rtl,
    });
  });

  underscores.value = list;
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
  // A line that mounts with `current` already set (debugTime) gets no watch
  // call after its words exist, so style them here too.
  popWords(props.current)
  await nextTick()
  updateUnderscores(props.current)
}

function popWords(current: number) {
  wordRefs.value.forEach((el, index) => {
    romanizedStore.extraPlus()
    popWord(el, index, current, small.value, 'k')
    romanizedStore.extraReady()
  });

  romanjiRefs.value.forEach((el, index) => {
    romanizedStore.extraPlus()
    popWord(el, index, current, '', 'r')
    romanizedStore.extraReady()
  });
}

watch(
  () => props.current,
  async (current) => {
    romanizedStore.extraPlus()
    popWords(current)
    if (lineLaidOut.value) {
      await nextTick()
      updateUnderscores(current)
    }
    romanizedStore.extraReady()
  },
  {immediate: true}
);

const SUNG_FADE_MS = 330;
const GLOW_FADE_MS = 330;
const DUCK_MS = 450;
const DUCK_VH = 1.2 * heightStore.fit;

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
 * Words stay at full size and opacity; singing a word lights it up (YouTube
 * Music "fancy"): a soft glow while the line is current, and a quick duck on
 * word-synced lines. Everything derives from `current` so frame renders match.
 */
function popWord(
  el: HTMLElement | null,
  index: number,
  current: number,
  small: string = '',
  row: 'k' | 'r' = 'k',
) {

  if (!el) return;
  el.style.fontSize = small === 'small' ? `${heightStore.smallFont}vh` : `${maxFont}vh`;
  // Small kanji too: thin ones look fainter than the romaji while the line fades in.
  el.style.fontWeight = 'bold';

  const lineFinished = status.value === 'previous';
  const startTime = wordStartMs(index);
  const elapsed = current - startTime;
  const hasStarted = lineFinished || elapsed >= 0;

  // Visibility is the line's fade alone; words don't dim on their own.
  let glow = 0;
  let duck = 0;

  if (hasStarted) {
    const fadeT = lineFinished ? 1 : Math.min(1, elapsed / SUNG_FADE_MS);

    if (lineFinished) {
      const sinceEnd = current - (props.line.timeInMs + props.line.duration);
      glow = Math.max(0, 1 - sinceEnd / GLOW_FADE_MS);
    } else {
      glow = fadeT;
      // The first word stays still: the line has just scrolled into place.
      if (hasWordSync.value && index > 0) duck = duckAmount(elapsed);
    }
  }

  el.style.opacity = '';
  // Pokémon words get their blue ring first; the black outline goes around both.
  const ownId = glowFilterId(row, index);
  const flood = glow > 0 ? document.getElementById(`${ownId}-glow`) : null;
  flood?.setAttribute('flood-opacity', (GLOW_ALPHA * glow).toFixed(4));
  const filterId = flood ? ownId : outlineId;
  el.style.filter = el.classList.contains('texto-pokemon')
    ? `url(#${pokemonOutlineId}) url(#${filterId})`
    : `url(#${filterId})`;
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

// Underscores are measured from the words' boxes. Words change size after
// they're first measured (bold, wraps, fonts loading), and while the time
// stands still (debugTime) nothing else measures them again.
let wordResizeObserver: ResizeObserver | null = null

onMounted(async () => {
  await finishLineLayout()
  mountedLayoutDone = true
  signalLineReady()

  wordResizeObserver = new ResizeObserver(() => {
    if (lineLaidOut.value) updateUnderscores(props.current)
  })
  if (kanjiRow.value) wordResizeObserver.observe(kanjiRow.value)
  if (romanjiRow.value) wordResizeObserver.observe(romanjiRow.value)
  wordRefs.value.forEach((el) => el && wordResizeObserver?.observe(el))
  romanjiRefs.value.forEach((el) => el && wordResizeObserver?.observe(el))
})

onMounted(() => window.addEventListener('resize', onViewportResize))
onBeforeUnmount(() => {
  wordResizeObserver?.disconnect()
  window.removeEventListener('resize', onViewportResize)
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
  if (isClosingSilence.value) {
    return onlyKanjis.value.split(' ');
  }
  if (props.line.words?.length) {
    return props.line.words.map((word) => word.word.trimEnd());
  }
  return onlyKanjis.value.split(' ');
});


/**
 * Space after a word. Japanese and Chinese are written without spaces, so
 * their timed words only get one where the lyrics have it.
 */
function wordGap(index: number): string {
  const word = displayWords.value[index] ?? '';
  if (word.endsWith('-') || isJoined(index)) return '';
  const spaced = props.line.words?.length
    ? /\s$/.test(props.line.words[index]?.word ?? '')
    : index < displayWords.value.length - 1;
  return !spaced && endsInCjk(word) ? '' : '\u2002';
}

/** A syllable with more of its word after it. */
function isJoined(index: number): boolean {
  return props.line.words?.[index]?.joined === true;
}

function endsInCjk(word: string): boolean {
  return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー、。！？…」』）]$/u.test(word);
}

/**
 * Small kanji above the romaji: words the romaji separates get a little room
 * too, so each group can be matched to the romaji below it.
 */
function followsRomanjiGap(index: number): boolean {
  return (
    underscoresOnRomanji.value &&
    !wordGap(index) &&
    !isJoined(index) &&
    !romanjiWords.value[index]?.endsWith('-')
  );
}

const translateTo = computed(() => {
  const param = route.query.translate;
  return (Array.isArray(param) ? param[0] : param) ?? '';
});
const translation = computed(() =>
  isSilence.value || isClosingSilence.value ? '' : (props.line.translations?.[translateTo.value]?.trim() ?? ''),
);

let onlyFurigana = "";
const onlyKanjis = ref("");

const romanization = ref('')
const timedRomanization = ref<string[] | null>(null)


const showRomanji = ref(false);
const small = ref('')
onBeforeMount(async () => {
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
    // A (kanji|reading) override keeps the reading written in the line's text.
    if (showRomanji.value && props.line.words?.length && onlyFurigana === onlyKanjis.value) {
      timedRomanization.value = await romanizeWords(
        props.line.words.map((word) => word.word),
        romanization.value,
      )
    }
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

/**
 * Multi-voice lines ("🌹🎸…"): the sung part of each underscore is an LED strip
 * cycling through every voice's color, scrolling along the line.
 */
const glitter = computed(() => !!props.line.progressGlitter);
/** Light and shade over the glitter's color, like folds in a metallic fabric. */
const GLITTER_SHEEN = [
  'rgba(255, 255, 255, 0.55)',
  'rgba(16, 36, 60, 0.35)',
  'rgba(255, 255, 255, 0.15)',
  'rgba(16, 36, 60, 0.5)',
];
/** Like the words' white drop shadow, smaller. */
const underscoreShadow = computed(() => `${0.2 * vhPx.value}px ${0.2 * vhPx.value}px ${0.8 * vhPx.value}px rgba(255, 255, 255, 0.55)`);
/** Glitter flake size, vh. */
const GLITTER_GRAIN_VH = 0.22;
const glitterGrainPx = computed(() => GLITTER_GRAIN_VH * vhPx.value);
const gradientColors = computed(() => {
  if (glitter.value) return GLITTER_SHEEN;
  const colors = props.line.progressColors;
  return colors && colors.length >= 2 ? colors : null;
});
/** One full color cycle along the line, × output height. */
const GRADIENT_PERIOD_VH = 0.4;
/** ms for the colors to travel one period; driven by song time so frame renders are deterministic. */
const GRADIENT_CYCLE_MS = 1200;
const GLITTER_CYCLE_MS = 5000;
const gradientCycleMs = computed(() => glitter.value ? GLITTER_CYCLE_MS : GRADIENT_CYCLE_MS);
const gradientPeriodPx = computed(() => Math.max(40, heightStore.height * heightStore.fit * GRADIENT_PERIOD_VH));
/** Share of each color's slot that stays solid; the rest blends into the next color. */
const GRADIENT_SOLID = 0.65;
const gradientSolid = computed(() => glitter.value ? 0 : GRADIENT_SOLID);
const gradientStrip = computed(() => {
  const colors = gradientColors.value;
  if (!colors) return null;
  // Each color gets an equal slot: solid first, then a blend into the next.
  // The last slot blends back into the first, so the tiled strip has no seam.
  const slot = 100 / colors.length;
  const stops = colors.flatMap((color, i) => {
    const start = i * slot;
    return [`${color} ${start.toFixed(2)}%`, `${color} ${(start + slot * gradientSolid.value).toFixed(2)}%`];
  });
  stops.push(`${colors[0]!} 100%`);
  return `linear-gradient(to right, ${stops.join(', ')})`;
});
/** Strip offset in line coordinates; every bar samples the same moving strip. */
const gradientShiftPx = computed(() => {
  const cycle = gradientCycleMs.value;
  const ms = ((props.current % cycle) + cycle) % cycle;
  return (ms / cycle) * gradientPeriodPx.value;
});

/**
 * Countdown ring on multi-voice lines: the same color strip as the
 * underscores, wrapped around the ring (a whole number of times, so it has no
 * seam). It travels along the ring as fast as along the underscores.
 */
const RING_SIZE_VH = maxFont + heightStore.fit;
/** Arc center radius as a share of the ring's half size (Quasar: 1 - thickness / 2, thickness 0.26). */
const RING_MID_RADIUS = 0.87;
const ringSizePx = computed(() => RING_SIZE_VH * viewportH.value / 100);
/** Skips the drawing on lines that show no progress. */
const showsRingGlitter = computed(() => glitter.value && ringProgress.value > 0 && opacity.value > 0);
const ringGradientStyle = computed(() => {
  const colors = gradientColors.value;
  if (!colors) return null;
  const circumferencePx = Math.PI * RING_MID_RADIUS * (RING_SIZE_VH / 100) * heightStore.height;
  const repeats = Math.max(1, Math.round(circumferencePx / gradientPeriodPx.value));
  const slotDeg = 360 / repeats / colors.length;
  const stops: string[] = [];
  for (let r = 0; r < repeats; r++) {
    colors.forEach((color, i) => {
      const start = (r * colors.length + i) * slotDeg;
      stops.push(`${color} ${start.toFixed(2)}deg`, `${color} ${(start + slotDeg * gradientSolid.value).toFixed(2)}deg`);
    });
  }
  stops.push(`${colors[0]!} 360deg`);
  // Underscore strip moves right (clockwise along the ring's top).
  const turnDeg = (gradientShiftPx.value / gradientPeriodPx.value) * (360 / repeats);
  return {
    backgroundImage: `conic-gradient(from ${turnDeg.toFixed(2)}deg, ${stops.join(', ')})`,
    backgroundColor: progressColor.value,
    '--ring-progress': `${ringProgress.value}%`,
    // The pie slice leaves a notch at the top of a full ring.
    ...(ringProgress.value >= 100 ? {'--pie-mask': 'linear-gradient(#000, #000)'} : {}),
  };
});

function underscoreFill(u: WordUnderscore): Record<string, string> {
  const dir = u.rtl ? 'left' : 'right';
  const pct = `${u.progress * 100}%`;
  const strip = gradientStrip.value;
  if (!strip) {
    return {
      background: `linear-gradient(to ${dir}, ${progressColor.value} ${pct}, ${progressTrackColor.value} ${pct})`,
    };
  }
  const period = gradientPeriodPx.value;
  const offset = (((gradientShiftPx.value - u.x) % period) + period) % period;
  return {
    backgroundColor: progressColor.value,
    backgroundImage: `linear-gradient(to ${dir}, transparent ${pct}, ${progressTrackColor.value} ${pct}), ${strip}`,
    backgroundSize: `100% 100%, ${period.toFixed(2)}px 100%`,
    backgroundPosition: `0 0, ${offset.toFixed(2)}px 0`,
    backgroundRepeat: 'no-repeat, repeat-x',
  };
}

function stripFe0f(text: string): string {
  return text.replace(/\uFE0F/g, '');
}
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
const emojiImageMap = computed(() => {
  const map: Record<string, string> = {};
  for (const [emoji, url] of Object.entries(props.emojiImages ?? {})) {
    const key = stripFe0f(emoji);
    if (key) map[key] = url;
  }
  return map;
});
const emojiImageRegex = computed(() => {
  const keys = Object.keys(emojiImageMap.value).sort((a, b) => b.length - a.length);
  if (!keys.length) return null;
  return new RegExp(`(${keys.map((k) => `${escapeRegExp(k)}\\uFE0F?`).join('|')})`, 'gu');
});
type WordPart = {text: string; src?: string};
function wordParts(word: string): WordPart[] {
  const re = emojiImageRegex.value;
  if (!re) return [{text: word}];
  return word
    .split(re)
    .filter((piece) => piece !== '')
    .map((piece) => {
      const src = emojiImageMap.value[stripFe0f(piece)];
      return src ? {text: piece, src} : {text: piece};
    });
}

</script>

<template>
  <div
    ref="refLine"
    :class="{
      'col-12': !isSplitLine,
      'lyric-split-line': isSplitLine,
      'lyric-line-current': status === 'current',
      'lyric-line-previous': status === 'previous',
    }"
    :style="{ opacity }"
    :aria-hidden="isClosingSilence && opacity <= 0"
  >
    <svg class="lyric-outline-defs" width="0" height="0" aria-hidden="true">
      <filter
        v-for="f in wordFilters"
        :key="f.id"
        :id="f.id"
        x="-100%"
        y="-100%"
        width="300%"
        height="300%"
        color-interpolation-filters="sRGB"
      >
        <feFlood flood-color="#000" result="black"/>
        <feOffset in="SourceAlpha" :dx="dropShadow.offset" :dy="dropShadow.offset" result="dropOffset"/>
        <feGaussianBlur in="dropOffset" :stdDeviation="dropShadow.blur" result="dropBlur"/>
        <feFlood flood-color="#fff" result="white"/>
        <feComposite in="white" in2="dropBlur" operator="in" result="drop"/>
        <feMorphology in="SourceAlpha" operator="dilate" :radius="outlineFilter.dilate" result="grown"/>
        <feGaussianBlur in="grown" :stdDeviation="outlineFilter.blur" result="grownBlur"/>
        <feComponentTransfer in="grownBlur" result="outlineAlpha">
          <feFuncA type="linear" :slope="outlineFilter.slope" :intercept="outlineFilter.intercept"/>
        </feComponentTransfer>
        <feComposite in="black" in2="outlineAlpha" operator="in" result="outline"/>
        <template v-if="f.glow">
          <feMorphology in="SourceAlpha" operator="dilate" :radius="glowDilate" result="glowShape"/>
          <feGaussianBlur in="glowShape" :stdDeviation="glowBlur" result="glowAlpha"/>
          <feFlood :id="f.id + '-glow'" flood-color="#fff" flood-opacity="0" result="glowColor"/>
          <feComposite in="glowColor" in2="glowAlpha" operator="in" result="glow"/>
        </template>
        <feMerge>
          <feMergeNode v-if="f.glow" in="glow"/>
          <feMergeNode in="drop"/>
          <feMergeNode in="outline"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
      <filter
        v-for="f in [
          {id: countdownOutlineId, color: '#000', p: countdownFilter},
          {id: pokemonOutlineId, color: POKEMON_OUTLINE_COLOR, p: pokemonFilter},
        ]"
        :key="f.id"
        :id="f.id"
        x="-50%"
        y="-50%"
        width="200%"
        height="200%"
        color-interpolation-filters="sRGB"
      >
        <feFlood :flood-color="f.color" result="color"/>
        <feMorphology in="SourceAlpha" operator="dilate" :radius="f.p.dilate" result="grown"/>
        <feGaussianBlur in="grown" :stdDeviation="f.p.blur" result="grownBlur"/>
        <feComponentTransfer in="grownBlur" result="outlineAlpha">
          <feFuncA type="linear" :slope="f.p.slope" :intercept="f.p.intercept"/>
        </feComponentTransfer>
        <feComposite in="color" in2="outlineAlpha" operator="in" result="outline"/>
        <feMerge>
          <feMergeNode in="outline"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
    </svg>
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
              v-if="underscores.length"
              class="lyric-underscore-layer"
              aria-hidden="true"
            >
              <div
                v-for="u in underscores"
                :key="u.index"
                class="lyric-underscore"
                :style="{
                  left: u.x - u.stroke + 'px',
                  top: u.top - u.stroke + 'px',
                  width: u.width + 'px',
                  height: u.height + 'px',
                  borderWidth: u.stroke + 'px',
                  borderRadius: Math.min(u.height / 2, 6) + u.stroke + 'px',
                  zIndex: u.active ? 2 : 1,
                  ...underscoreFill(u),
                }"
              >
                <div
                  v-if="glitter && u.progress > 0"
                  class="lyric-underscore-glitter"
                  :style="{clipPath: `inset(0 ${u.rtl ? 0 : (1 - u.progress) * 100}% 0 ${u.rtl ? (1 - u.progress) * 100 : 0}%)`}"
                >
                  <GlitterGrains
                    :width="u.width"
                    :height="u.height"
                    :grain="glitterGrainPx"
                    :time="current"
                    :seed="index * 100 + u.index"
                  />
                </div>
              </div>
            </div>
          <div
            v-if="translation"
            class="lyric-translation"
            :style="{fontSize: `${heightStore.smallFont}vh`, filter: `url(#${outlineId})`}"
          >{{ translation }}</div>
          <div ref="kanjiRow" class="row justify-center items-center" :style="kanjiRowPad">
            <!--              color="teal"-->
            <q-circular-progress
              v-if="!showRomanji && !isClosingSilence"
              show-value
              instant-feedback
              :font-size="(maxFont-heightStore.fit)+'vh'"
              :value="ringProgress"
              :size="(maxFont+heightStore.fit)+'vh'"
              :thickness="0.26"
              track-color="grey-3"
              :style="progressStyle"
              class="q-ma-md texto-bordecito emoji-progress"
              :class="{'emoji-progress--gradient': ringGradientStyle}"
            >
              <div
                v-if="ringGradientStyle"
                class="emoji-progress-gradient"
                :style="ringGradientStyle"
                aria-hidden="true"
              >
                <GlitterGrains
                  v-if="showsRingGlitter"
                  :width="ringSizePx"
                  :height="ringSizePx"
                  :grain="glitterGrainPx"
                  :time="current"
                  :seed="index"
                />
              </div>
              <span
                class="emoji-progress-value"
                :style="ringCountStyle"
              >{{ ringCount }}</span>
            </q-circular-progress>
            <template v-for="(word, index) in displayWords" :key="'k-'+index">
              <div
                v-if="kanjiBreakBefore.includes(index)"
                class="lyric-line-break"
              />
              <span
                class="lyric-word"
                :class="{
                  'lyric-word--joined': !wordGap(index) && endsInCjk(word),
                  'lyric-word--spaced': followsRomanjiGap(index),
                }"
                :ref="el=>setWordRef(el,index)"
              >
                    <template v-for="(part, partIndex) in wordParts(word)" :key="partIndex"><img
                        v-if="part.src"
                        class="lyric-emoji-img"
                        :src="part.src"
                        :alt="part.text"
                      ><template v-else>{{ part.text }}</template></template>{{ wordGap(index) }}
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

          <!--        TODO: config()?.romanization-->
          <div class="romaji row justify-center texto-con-borde-grueso"
               ref="romanjiRow"
               :style="romanjiRowPad"
               v-if="showRomanji">
            <q-circular-progress
              v-if="!isClosingSilence"
              show-value
              instant-feedback
              :font-size="(maxFont-heightStore.fit)+'vh'"
              :value="ringProgress"
              :size="(maxFont+heightStore.fit)+'vh'"
              :thickness="0.26"
              track-color="grey-3"
              :style="progressStyle"
              class="q-ma-md texto-bordecito emoji-progress"
              :class="{'emoji-progress--gradient': ringGradientStyle}"
            >
              <div
                v-if="ringGradientStyle"
                class="emoji-progress-gradient"
                :style="ringGradientStyle"
                aria-hidden="true"
              >
                <GlitterGrains
                  v-if="showsRingGlitter"
                  :width="ringSizePx"
                  :height="ringSizePx"
                  :grain="glitterGrainPx"
                  :time="current"
                  :seed="index"
                />
              </div>
              <span
                class="emoji-progress-value"
                :style="ringCountStyle"
              >{{ ringCount }}</span>
            </q-circular-progress>
            <template v-for="(word, index) in romanjiWords" :key="'r-'+index">
              <div
                v-if="romanjiBreakBefore.includes(index)"
                class="lyric-line-break"
              />
              <span
                class="lyric-word"
                :ref="el=>setRomanjiRef(el,index)"
              >
  <!--                      <yt-formatted-string>-->
                  <template v-for="(part, partIndex) in wordParts(word)" :key="partIndex"><img
                      v-if="part.src"
                      class="lyric-emoji-img"
                      :src="part.src"
                      :alt="part.text"
                    ><template v-else>{{ part.text }}</template></template>{{ word.endsWith('-') || (timedRomanization && isJoined(index)) ? '' : '\u2002' }}
              <!--                      </yt-formatted-string>-->
              </span>
            </template>
          </div>
          </div>

        </div>
      </div>

    </div>
  </div>


</template>

<style scoped lang="scss">

/* The countdown paints above the words so a sung word's halo doesn't wash
   over the ring and digit. No outline or shadow on the ring: its arc is
   bold enough to stand on its own against the words' white glow. */
.emoji-progress {
  position: relative;
  z-index: 1;
}

:deep(.emoji-progress .q-circular-progress__circle) {
  color: var(--progress-color, #2c00cc);
}

/* Multi-voice lines: the arc is drawn by .emoji-progress-gradient instead. */
:deep(.emoji-progress--gradient .q-circular-progress__circle) {
  color: transparent;
}

/* Color strip cut to the progress arc: a ring (the arc spans 80–100% of the
   half size at thickness 0.26: 1 - thickness .. 100%) intersected with a pie slice of the progress. */
.emoji-progress-gradient {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  pointer-events: none;
  --ring-mask: radial-gradient(closest-side, transparent 73.5%, #000 74.5%, #000 99%, transparent 100%);
  --pie-mask: conic-gradient(#000 var(--ring-progress), transparent var(--ring-progress));
  -webkit-mask-image: var(--ring-mask), var(--pie-mask);
  -webkit-mask-composite: source-in;
  mask-image: var(--ring-mask), var(--pie-mask);
  mask-composite: intersect;
}

/* inline-block so the outline filter's region wraps the digit. */
.emoji-progress-value {
  position: relative;
  display: inline-block;
}

/* The track is a full ring under the progress arc. At the same width, the
   arc's antialiased edges let the light track show as a thin ring around it,
   so keep the track a bit narrower (the arc's width is 14.9 at thickness 0.26:
   thickness / 2 × 100 / (1 - thickness / 2)). */
:deep(.emoji-progress .q-circular-progress__track) {
  stroke: var(--progress-track-color, #e0e0e0);
  stroke-width: 12.5px;
}

.lyric-split-line {
  width: 100%;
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

/* Current line's underscores may paint over the next line's top. */
.lyric-line-current {
  position: relative;
  z-index: 2;
}

.lyric-line-previous {
  position: relative;
  z-index: 1;
}

/* Underscore under each word, filled with the progress color as the word is
   sung. Above the text so the words' black outline can't hide it. */
.lyric-underscore-layer {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 0;
  overflow: visible;
  pointer-events: none;
  z-index: 3;
  text-shadow: none;
}

/* One element paints outline, fill and track: the border sits outside the
   bar (content-box) and the fill is a hard-stop gradient under it. Separate
   layers (a box-shadow outline, a clipped fill over a light track) leave
   antialiased seams where the background or the track shows through as a
   thin light fringe that flickers while the words move. */
.lyric-underscore {
  position: absolute;
  box-sizing: content-box;
  pointer-events: none;
  border-style: solid;
  border-color: #000;
  /* Like the words' white drop shadow, smaller. */
  box-shadow: v-bind(underscoreShadow);
  overflow: hidden;
}

/* Cuts the glitter to the sung part of the bar. */
.lyric-underscore-glitter {
  position: absolute;
  inset: 0;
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

.lyric-emoji-img {
  display: inline-block;
  height: 1.15em;
  width: 1.15em;
  object-fit: contain;
  vertical-align: -0.2em;
  /* Outline and shadow come from the word's outline filter, like text. */
}

.mexico-flag {
  display: inline-block;
  vertical-align: middle;
  margin-left: 0.15em;
}

.lyric-word {
  display: inline-block;
}

/* Keeps the next word's outline off this word's last glyph. */
.lyric-word--joined:not(:last-child) {
  margin-right: 0.1em;
}

.lyric-word--spaced:not(:last-child) {
  margin-right: 0.4em;
}

/* Fixed size and weight, so it stays still while the line is sung. */
.lyric-translation {
  position: relative;
  z-index: 2;
  text-align: center;
  font-weight: normal;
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

.texto-con-borde-grueso {
  color: white;
  // heavy af

  //Firefox, Safari and (Chrome, since March 2024) broken streamlabs feb 2026
  //-webkit-text-stroke: 5px black;
  //paint-order: stroke fill;


  // Outline and drop shadow come from the SVG filter on each .lyric-word.
}

.lyric-outline-defs {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
  pointer-events: none;
}

/* Outline comes from the countdown SVG filter on .emoji-progress-value. */
.texto-bordecito {
  color: white;
}

.texto-pokemon {
  color: #ffcb02;
  font-family: pokemonFont, serif;
  /* Blue outline comes from the Pokémon SVG filter on the word. */
  letter-spacing: 10px;
}

</style>
