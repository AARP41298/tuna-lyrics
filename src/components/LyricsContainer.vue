<script setup lang="ts">
import {computed, nextTick, onBeforeMount, onBeforeUnmount, onMounted, ref, watch} from "vue";


import LoadingKaomoji from "components/LoadingKaomoji.vue";
// import {currentLyrics} from "src/plugins/synced-lyrics/providers";
import SyncedLine from "components/SyncedLine.vue";
import {LRCLib} from "src/plugins/synced-lyrics/providers/LRCLib";
import type {LineLyrics, LyricResult} from "src/plugins/synced-lyrics/types";
import {useRoute} from "vue-router";
import {LRC} from "src/plugins/synced-lyrics/parsers/lrc";
import {Lyricsfile} from "src/plugins/synced-lyrics/parsers/lyricsfile";
import {applyEmojiProgressColors} from "src/plugins/synced-lyrics/emojiColors";
import {setKoreanRomanizer} from "src/plugins/synced-lyrics/renderer/utils";
import {
  blockIndices,
  blockStartMs,
  buildLyricBlocks,
} from "src/plugins/synced-lyrics/layout/blocks";
import {useHeightStore} from "stores/height";
import { useRomanizedStore} from "stores/romanized";

const currentTime = ref(0);
// const FETCH_URL = 'http://localhost:1608/';
const YT_API = 'http://localhost:26538/api/v1/song';


const title = ref('');
const alternativeTitle = ref('');
const artistsYT = ref<string[]>([]);
const album = ref('');
const durationMs = ref(0);
const duration = ref(0);
const status = ref('');
const isPaused = ref(false);
const tags = ref<string[]>([]);
const fetching = ref('');

const lines = ref<LineLyrics[] | undefined>([]);
const lyrics = ref<string | undefined>('');
const searchResult = ref<LyricResult | null>(null);

const LRCLibClass = new LRCLib();

const route = useRoute();
let alreadyFetched = false;

// Korean romanizer: laotouzi (default, as sung) or ?koreanRomanizer=es-hangul
// (Revised Romanization). Set before the lines mount and romanize.
setKoreanRomanizer(route.query.koreanRomanizer === 'es-hangul' ? 'es-hangul' : 'laotouzi');



async function fetch_data() {
  if (alreadyFetched){
    return;
  }

  const lrclibID = Array.isArray(route.query.lrclibid)
    ? route.query.lrclibid[0] ?? ''
    : route.query.lrclibid ?? ''

  console.log(lrclibID)

  const jsonName = Array.isArray(route.query.json)
    ? route.query.json[0] ?? ''
    : route.query.json ?? ''
  console.log(jsonName)

  const lrcName = Array.isArray(route.query.lrc)
    ? route.query.lrc[0] ?? ''
    : route.query.lrc ?? ''

  const yamlName = Array.isArray(route.query.yaml)
    ? route.query.yaml[0] ?? ''
    : route.query.yaml ?? ''

  if (yamlName) {
    const fileName = /\.ya?ml$/i.test(yamlName) ? yamlName : `${yamlName}.yaml`;
    const response = await fetch(`/yaml/${fileName}`);
    if (!response.ok) {
      throw new Error(`Failed to load Lyricsfile /yaml/${fileName} (${response.status})`);
    }

    const parsed = Lyricsfile.parse(await response.text());
    const result = Lyricsfile.toLyricResult(parsed);
    if (result.lines) {
      result.lines = applyEmojiProgressColors(result.lines, result);
    }

    durationMs.value = parsed.metadata.duration_ms ?? Math.round((result.duration ?? 0) * 1000);
    searchResult.value = result;
  } else if (lrclibID || jsonName || lrcName) {
    let idData;
    if (lrclibID) {
      idData = await (await fetch(`https://lrclib.net/api/get/${lrclibID}`)).json()
    }
    if (jsonName) {
      idData = await (await fetch(`/lrc/${jsonName}.json`)).json();
    }
    if (lrcName) {
      const response = await fetch(`/lrc/${lrcName}.lrc`);
      const text = await response.text();
      const lines = text
        .split(/\r?\n/)
        .map(line => line.trim())

      idData = {
        syncedLyrics:lines.join("\n"),
        plainLyrics: "",
        trackName: "",
        artistName: "",
      }
    }

    //from LRCLib.ts
    const raw = idData.syncedLyrics;
    const plain = idData.plainLyrics;

    searchResult.value = {
      // lrclib uses trackName; hand-made JSON files often use title. The
      // renderer names the video after it, so fall back to the file name
      title: idData.trackName || idData.title || jsonName || lrcName,
      artists: (idData.artistName ?? '').split(/[&,]/g),
      lines: raw
        ? applyEmojiProgressColors(
          LRC.parse(raw).lines.map((l) => ({
            ...l,
            status: 'upcoming' as const,
          })),
        )
        : undefined,
      lyrics: plain,
      duration: idData.duration,
    }

  } else {


    await fetch(YT_API)
      .then(response => response.json())
      .then(async data => {
        // data now contains the json object with song metadata

        if (data['title'] != title.value) {
          title.value = data['title'];
          alternativeTitle.value = data['alternativeTitle'];
          //Why in array? ytm uses string, but tuna plugin does [songInfo.artist], how works other players?
          // src/plugins/tuna-obs/index.ts:89
          artistsYT.value = data['artists'];
          album.value = data['album'];
          // why in mili? ""  ""      ""                  ""

          durationMs.value = data['songDuration'] * 1000;
          duration.value = data['songDuration'];
          status.value = data['status'];
          isPaused.value = data['isPaused'];
          tags.value = data['tags'];

          fetching.value = 'fetching';

          //en vez de buscar, el ID de la cancion
          // https://lrclib.net/api/get/3396226


          searchResult.value = await LRCLibClass.search({
            title: data['title'],
            alternativeTitle: data['alternativeTitle'],
            artist: data['artist'],
            album: data['album'],
            songDuration: data['songDuration'],
            tags: data['tags'],
            videoId: ''
          });

          fetching.value = 'done'


        }
        return 'return'
      })
      .catch(function (error) {
        console.error(error);
        // Do nothing
      });
  }

  const debugMs = debugTimeMs()
  if (debugMs !== null) {
    currentTime.value = debugMs
  }

  if (searchResult.value) {
    // ?wordSync=false: as if the lyrics only had line times
    if (firstQuery('wordSync') === 'false' && searchResult.value.lines) {
      searchResult.value.lines = searchResult.value.lines.map((line) => ({...line, words: []}))
    }
    lines.value = searchResult.value.lines
    lyrics.value = searchResult.value.lyrics!
  } else {
    lines.value = []
    lyrics.value = undefined
  }
  romanizedStore.reset(lines.value?.length || 0)
  alreadyFetched = true

}

const romanizedStore = useRomanizedStore()

// const requestInteral = setInterval(fetch_data, REFRESH_INTERVAL_MS);
/*const localInterval = setInterval(() => {
  currentTime.value = currentTime.value + 50;
}, 50);*/

onBeforeUnmount(() => {
  // clearInterval(requestInteral);
  // clearInterval(localInterval);
})


declare global {
  interface Window {
    getInfo: () => Promise<{ fps: number; numberOfFrames: number; title: string }>
    seekToFrame: (frame: number) => void
  }
}

/*function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}*/

 onMounted( () => {
  window.getInfo = getInfo
  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  window.seekToFrame = seekToFrame
})

const fps = ref(24)

onBeforeMount(() => {
  const fpsQ = Array.isArray(route.query.fps)
    ? route.query.fps[0] ?? 24
    : route.query.fps ?? 24
  fps.value = parseInt(fpsQ.toString())
})

async function getInfo() {
   romanizedStore.extraPlus()
  await fetch_data()
  romanizedStore.extraReady()
  // Better to stop here than to render a whole video without the translation.
  const translateTo = firstQuery('translate')
  if (translateTo && !lines.value?.some((line) => line.translations?.[translateTo])) {
    throw new Error(
      `The song has no "${translateTo}" translation. Add it with: node scripts/translate.js "${firstQuery('yaml')}" ${translateTo}`,
    )
  }
  await seekToFrame(0)
  // await sleep(2000)
  await waitUntilAllReady()

  return {
    fps: fps.value,
    numberOfFrames: Math.ceil((searchResult.value?.duration || 10)) * fps.value,
    // Used by the renderer to name the output file
    title: searchResult.value?.title || '',
  }
}

const rFrame = ref(0)

const emits = defineEmits(['update-time'])

function firstQuery(name: string): string {
  const value = route.query[name]
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

/** ?debugTime= in seconds (decimals allowed), or null when absent/invalid. */
function debugTimeMs(): number | null {
  const seconds = Number.parseFloat(firstQuery('debugTime'))
  return Number.isFinite(seconds) ? Math.round(seconds * 1000) : null
}

onMounted(async ()=>{
  const seek = firstQuery('seek')
  if (seek) {
    await seekToFrame(Number.parseInt(seek))
  } else if (!('debugPreview' in route.query)) {
    await applyDebugTime()
  }
})

// Hash routing: editing ?debugTime= or ?seek= in the address bar and pressing
// Enter updates the query without reloading, so follow it live.
watch(() => route.query.debugTime, applyDebugTime)

async function applyDebugTime() {
  const ms = debugTimeMs()
  if (ms === null) return
  // A running preview without its own start follows the new debugTime.
  if ('debugPreview' in route.query && !firstQuery('debugPreview')) {
    await startPreview()
    return
  }
  await fetch_data()
  currentTime.value = ms
  emits('update-time', currentTime.value)
  await nextTick(updateLineHeights)
}

/**
 * ?debugPreview plays the lyrics in real time in the browser. An optional
 * value (seconds, decimals allowed) sets where it starts; without one it
 * starts at ?debugTime, or at 0. It stops at the song's end.
 */
let previewFrame = 0
let previewRun = 0

function stopPreview() {
  cancelAnimationFrame(previewFrame)
  previewFrame = 0
  previewRun++
}

async function startPreview() {
  stopPreview()
  if (!('debugPreview' in route.query)) return
  const run = previewRun
  await fetch_data()
  if (run !== previewRun) return

  const startSec = Number.parseFloat(firstQuery('debugPreview'))
  const startMs = Number.isFinite(startSec) ? startSec * 1000 : (debugTimeMs() ?? 0)
  const songSec = searchResult.value?.duration || durationMs.value / 1000
  const endMs = songSec > 0 ? songSec * 1000 : Infinity
  const startedAt = performance.now()

  const step = (now: number) => {
    currentTime.value = Math.min(endMs, startMs + (now - startedAt))
    emits('update-time', currentTime.value)
    previewFrame = currentTime.value < endMs ? requestAnimationFrame(step) : 0
  }
  previewFrame = requestAnimationFrame(step)
}

/**
 * ?debugBg cycles the page background (or ?debugBg=<css color> holds one) to
 * check edges that the transparent render would otherwise hide on white.
 */
const DEBUG_BG_STYLE_ID = 'debug-bg-cycle'
const DEBUG_BG_CSS = `
@keyframes debug-bg-cycle {
  0%   { background-color: #000; }
  15%  { background-color: #fff; }
  30%  { background-color: hsl(0, 75%, 50%); }
  45%  { background-color: hsl(60, 90%, 50%); }
  60%  { background-color: hsl(140, 70%, 40%); }
  75%  { background-color: hsl(220, 80%, 50%); }
  90%  { background-color: #808080; }
  100% { background-color: #000; }
}
html.debug-bg-cycle, html.debug-bg-cycle body {
  animation: debug-bg-cycle 16s linear infinite;
}`

watch(
  () => route.query.debugBg,
  () => {
    const on = 'debugBg' in route.query
    const color = on ? firstQuery('debugBg') : ''
    // No color: cycle through black, white, colors and gray so edges that
    // only show against some backgrounds come up.
    const cycle = on && !color
    if (cycle && !document.getElementById(DEBUG_BG_STYLE_ID)) {
      const style = document.createElement('style')
      style.id = DEBUG_BG_STYLE_ID
      style.textContent = DEBUG_BG_CSS
      document.head.appendChild(style)
    }
    document.documentElement.classList.toggle('debug-bg-cycle', cycle)
    document.documentElement.style.background = color
    document.body.style.background = color
  },
  {immediate: true},
)

onMounted(startPreview)
onBeforeUnmount(stopPreview)
watch(() => route.query.debugPreview, startPreview)

watch(() => route.query.seek, async () => {
  const seek = Number.parseInt(firstQuery('seek'))
  if (Number.isFinite(seek)) await seekToFrame(seek)
})

const container = ref<HTMLDivElement | null>(null)

/**
 * Makes Chrome paint every visible line from scratch. By default it repaints only what
 * changed, and a blurred shadow cut by the edge of that area comes out slightly
 * different, so a frame depended on which frames its render worker drew before.
 * Nothing is drawn in between, so the lyrics never actually disappear. Hidden
 * lines are skipped: redoing the whole song made every frame ~20% slower.
 */
function repaintLyrics() {
  const el = container.value
  if (!el) return
  const visible = Array.from(
    el.querySelectorAll<HTMLElement>('.lyric-block > div, .lyric-split-inner > div'),
  ).filter((line) => line.style.opacity !== '0')
  visible.forEach((line) => (line.style.display = 'none'))
  void el.offsetHeight
  visible.forEach((line) => (line.style.display = ''))
}

async function seekToFrame(frame: number) {

  rFrame.value = frame
  await fetch_data()
  currentTime.value = (frame / fps.value) * 1000
  emits('update-time', currentTime.value)
  await nextTick(updateLineHeights)
  await waitUntilAllReady()
  await nextTick(updateLineHeights)
  // await sleep(2000)
  await nextTick()
  repaintLyrics()
}

function waitUntilAllReady(): Promise<void> {
  const romanizedStore = useRomanizedStore()
  return new Promise((resolve) => {
    const isReady = () =>
      romanizedStore.completedRom && romanizedStore.completedExtra

    if (isReady()) return resolve()

    const stop = watch(
      () => [romanizedStore.completedRom, romanizedStore.completedExtra],
      () => {
        if (isReady()) {
          stop()
          resolve()
        }
      },
    )
  })
}

const heightStore = useHeightStore();
const centerOffset = heightStore.height / 2

/** Consecutive lines whose times overlap render as a left/right split. */
const lyricBlocks = computed(() => buildLyricBlocks(lines.value ?? []))

/** For each line, when the next line with lyrics starts. */
const nextLyricMs = computed(() => {
  const all = lines.value ?? []
  const starts: (number | undefined)[] = []
  let next: number | undefined
  for (let i = all.length - 1; i >= 0; i--) {
    starts[i] = next
    if (all[i]!.text.trim()) next = all[i]!.timeInMs
  }
  return starts
})

const currentBlockIndex = computed(() => {
  const checkLines = lines.value ?? [];
  const blocks = lyricBlocks.value;
  const tNow = currentTime.value;

  const active = blocks.findIndex((block) =>
    blockIndices(block).some((index) => {
      const line = checkLines[index];
      return !!line && tNow >= line.timeInMs && tNow < line.timeInMs + line.duration;
    }),
  );
  if (active !== -1) return active;

  let lastStarted = -1;
  for (let b = 0; b < blocks.length; b++) {
    const block = blocks[b];
    if (!block) continue;
    if (blockStartMs(block, checkLines) > tNow) break;
    lastStarted = b;
  }
  return lastStarted;
})

const blockEls = ref<(HTMLElement | null)[]>([])
const paneInnerEls = ref<(HTMLElement | null)[][]>([])
const paneHeights = ref<{left: number[]; right: number[]}[]>([])
const singleHeights = ref<number[]>([])

const setBlockRef = (el: unknown, index: number) => {
  blockEls.value[index] = el instanceof HTMLElement ? el : null
}

const setPaneInnerRef = (el: unknown, blockIndex: number, side: 0 | 1) => {
  if (!paneInnerEls.value[blockIndex]) paneInnerEls.value[blockIndex] = [null, null]
  const row = paneInnerEls.value[blockIndex]
  if (!row) return
  row[side] = el instanceof HTMLElement ? el : null
}

function measureMaxHeight(el: HTMLElement): number {
  const clone = el.cloneNode(true) as HTMLElement
  clone.style.position = 'absolute'
  clone.style.visibility = 'hidden'
  clone.style.pointerEvents = 'none'
  clone.style.left = '0'
  clone.style.top = '0'
  clone.style.width = `${el.offsetWidth}px`
  clone.querySelectorAll<HTMLElement>('.lyric-word').forEach((word) => {
    word.style.fontSize = `${heightStore.maxFont}vh`
    word.style.fontWeight = 'bold'
  })
  const mountAt = document.getElementById('scene') ?? el
  mountAt.appendChild(clone)
  const height = clone.offsetHeight
  clone.remove()
  return height
}

function childMaxHeights(el: HTMLElement | null): number[] {
  if (!el) return []
  return Array.from(el.children, (child) =>
    child instanceof HTMLElement ? measureMaxHeight(child) : 0,
  )
}

function updateLineHeights() {
  paneHeights.value = lyricBlocks.value.map((block, index) => {
    if (block.kind !== 'split') return {left: [], right: []}
    const panes = paneInnerEls.value[index]
    return {
      left: childMaxHeights(panes?.[0] ?? null),
      right: childMaxHeights(panes?.[1] ?? null),
    }
  })
  singleHeights.value = lyricBlocks.value.map((block, index) =>
    block.kind === 'single' ? blockEls.value[index]?.offsetHeight || 0 : 0,
  )
}

watch(lyricBlocks, async () => {
  await nextTick()
  updateLineHeights()
})

function sumRange(heights: number[], start: number, end = heights.length): number {
  return heights.slice(start, end).reduce((a, b) => a + b, 0)
}

function paneAnim(indices: number[]): {from: number; to: number; p: number} {
  const local = currentLocalIndex(indices)
  const tNow = currentTime.value
  const checkLines = lines.value ?? []

  if (local > 0) {
    const currentLine = checkLines[indices[local] ?? -1]
    if (currentLine) {
      const incomingEnd = currentLine.timeInMs + SCROLL_TAIL_MS
      if (tNow < incomingEnd) {
        const incomingStart = currentLine.timeInMs - SCROLL_LEAD_MS
        const p =
          tNow <= incomingStart
            ? 0
            : easeProgress(tNow, incomingStart, incomingEnd)
        return {from: local - 1, to: local, p}
      }
    }
  }

  const nextIndex = indices[local + 1]
  const nextLine = nextIndex === undefined ? undefined : checkLines[nextIndex]
  if (!nextLine) return {from: local, to: local, p: 0}

  const animStart = nextLine.timeInMs - SCROLL_LEAD_MS
  const animEnd = nextLine.timeInMs + SCROLL_TAIL_MS
  if (tNow <= animStart) return {from: local, to: local, p: 0}
  const p = tNow >= animEnd ? 1 : easeProgress(tNow, animStart, animEnd)
  return {from: local, to: local + 1, p}
}

function paneConsumed(blockIndex: number, side: 'left' | 'right'): number {
  const block = lyricBlocks.value[blockIndex]
  if (!block || block.kind !== 'split') return 0
  const heights = paneHeights.value[blockIndex]?.[side] ?? []
  const {from, to, p} = paneAnim(block[side])
  return sumRange(heights, 0, from) * (1 - p) + sumRange(heights, 0, to) * p
}

function paneRemaining(blockIndex: number, side: 'left' | 'right'): number {
  const block = lyricBlocks.value[blockIndex]
  if (!block || block.kind !== 'split') return 0
  const heights = paneHeights.value[blockIndex]?.[side] ?? []
  const {from, to, p} = paneAnim(block[side])
  return sumRange(heights, from) * (1 - p) + sumRange(heights, to) * p
}

function paneCurrentHeight(blockIndex: number, side: 'left' | 'right'): number {
  const block = lyricBlocks.value[blockIndex]
  if (!block || block.kind !== 'split') return 0
  const heights = paneHeights.value[blockIndex]?.[side] ?? []
  const {from, to, p} = paneAnim(block[side])
  return (heights[from] || 0) * (1 - p) + (heights[to] || 0) * p
}

function splitLayoutHeight(blockIndex: number): number {
  return Math.max(
    paneRemaining(blockIndex, 'left'),
    paneRemaining(blockIndex, 'right'),
  )
}

function splitFocusHeight(blockIndex: number): number {
  return Math.max(
    paneCurrentHeight(blockIndex, 'left'),
    paneCurrentHeight(blockIndex, 'right'),
  )
}

function blockLayoutHeight(index: number): number {
  const block = lyricBlocks.value[index]
  if (!block) return 0
  if (block.kind === 'split') return splitLayoutHeight(index)
  return singleHeights.value[index] || 0
}

function blockFocusHeight(index: number): number {
  const block = lyricBlocks.value[index]
  if (!block) return 0
  if (block.kind === 'split') return splitFocusHeight(index)
  return singleHeights.value[index] || 0
}

/** Space kept free under the lyrics with ?focus=bottom, or over them with top, relative to the height. */
const EDGE_MARGIN = 0.05

/**
 * Height of the row after the current one. ?focus=bottom keeps that room from
 * the moment a line starts, so nothing moves while it is being sung.
 */
function rowBelowHeight(idx: number): number {
  const blocks = lyricBlocks.value
  // The last line keeps its place, as if another one like it followed.
  const nextBlock = blockFocusHeight(idx + 1 < blocks.length ? idx + 1 : idx)
  const block = blocks[idx]
  if (block?.kind !== 'split') return nextBlock

  const below = (side: 'left' | 'right') => {
    const heights = paneHeights.value[idx]?.[side] ?? []
    const {from, to, p} = paneAnim(block[side])
    return (heights[from + 1] ?? nextBlock) * (1 - p) + (heights[to + 1] ?? nextBlock) * p
  }
  return Math.max(below('left'), below('right'))
}

/** Where the top of the current block goes (?focus=center, top or bottom). */
function focusTopFor(idx: number): number {
  switch (firstQuery('focus')) {
    case 'top':
      return heightStore.height * EDGE_MARGIN
    case 'bottom':
      return heightStore.height * (1 - EDGE_MARGIN) - rowBelowHeight(idx) - blockFocusHeight(idx)
    default:
      return centerOffset - blockFocusHeight(idx) / 2
  }
}

function offsetForBlock(idx: number): number {
  let sumPrev = 0
  for (let i = 0; i < idx; i++) sumPrev += blockLayoutHeight(i)
  return focusTopFor(idx) - sumPrev
}

const SCROLL_LEAD_MS = 250
const SCROLL_TAIL_MS = 250

/** Sine ease-in-out: no corner at the midpoint, gentle start and stop. */
function easeProgress(tNow: number, animStart: number, animEnd: number): number {
  const progress = Math.min(1, Math.max(0, (tNow - animStart) / (animEnd - animStart)))
  return (1 - Math.cos(Math.PI * progress)) / 2
}

function currentLocalIndex(indices: number[]): number {
  const checkLines = lines.value ?? []
  const tNow = currentTime.value
  const active = indices.findIndex((index) => {
    const line = checkLines[index]
    return !!line && tNow >= line.timeInMs && tNow < line.timeInMs + line.duration
  })
  if (active !== -1) return active

  let lastStarted = 0
  for (let i = 0; i < indices.length; i++) {
    const line = checkLines[indices[i] ?? -1]
    if (!line || line.timeInMs > tNow) break
    lastStarted = i
  }
  return lastStarted
}

function paneOffsetAnimated(blockIndex: number, side: 'left' | 'right'): number {
  return -paneConsumed(blockIndex, side)
}

const offsetY = computed(() => offsetForBlock(currentBlockIndex.value))

/**
 * Each scroll runs from SCROLL_LEAD_MS before a block starts to SCROLL_TAIL_MS
 * after. The current block index flips halfway through, so the second half
 * (scrolling into the block that just started) is added here too; without it
 * the scroll jumped from halfway to the end in one frame.
 */
const offsetYAnimated = computed(() => {
  const idx = currentBlockIndex.value
  const checkLines = lines.value
  if (idx < 0 || !checkLines) return offsetY.value

  const blocks = lyricBlocks.value
  const tNow = currentTime.value
  const here = offsetY.value
  let offset = here

  const block = blocks[idx]
  if (idx > 0 && block) {
    const start = blockStartMs(block, checkLines)
    if (tNow < start + SCROLL_TAIL_MS) {
      const p = easeProgress(tNow, start - SCROLL_LEAD_MS, start + SCROLL_TAIL_MS)
      offset += (offsetForBlock(idx - 1) - here) * (1 - p)
    }
  }

  const nextBlock = blocks[idx + 1]
  if (nextBlock) {
    const nextStart = blockStartMs(nextBlock, checkLines)
    if (tNow > nextStart - SCROLL_LEAD_MS) {
      const p = easeProgress(tNow, nextStart - SCROLL_LEAD_MS, nextStart + SCROLL_TAIL_MS)
      offset += (offsetForBlock(idx + 1) - here) * p
    }
  }

  return offset
})

/**
 * ?focus=bottom only has room for one block under the current one. A later one
 * would be cut by the edge, so it fades in while the scroll makes room for it.
 * With ?focus=top it's the one before the current that would be cut: it fades out.
 */
function blockStyle(index: number): {height?: string; opacity?: number} {
  const style: {height?: string; opacity?: number} = {}
  const block = lyricBlocks.value[index]
  if (block?.kind === 'split' && blockLayoutHeight(index)) {
    style.height = `${blockLayoutHeight(index)}px`
  }
  // The first two are there from the start
  const before = index > 1 ? lyricBlocks.value[index - 1] : undefined
  if (before && firstQuery('focus') === 'bottom') {
    const start = blockStartMs(before, lines.value ?? [])
    const room = easeProgress(currentTime.value, start - SCROLL_LEAD_MS, start + SCROLL_TAIL_MS)
    if (room < 1) style.opacity = room
  }
  const after = lyricBlocks.value[index + 1]
  if (after && firstQuery('focus') === 'top') {
    const start = blockStartMs(after, lines.value ?? [])
    const gone = easeProgress(currentTime.value, start - SCROLL_LEAD_MS, start + SCROLL_TAIL_MS)
    if (gone > 0) style.opacity = 1 - gone
  }
  return style
}
</script>

<template>
  <div
    ref="container"
    class="lyric-container"
    :style="{
        transform: `translateY(${offsetYAnimated}px)`}">
    <LoadingKaomoji v-if="fetching==='fetching'"/>
    <div v-else-if="!lines && !lyrics"
         class="text-lyrics description ytmusic-description-shelf-renderer"
         :style="{display: 'inline-flex',
              'justify-content': 'center',
              width: '100%',
              'user-select': 'none'}">
      ＼(〇_ｏ)／
    </div>

    <div v-else-if="lines" class="lyric-blocks">
      <div
        v-for="(block, b) in lyricBlocks"
        :key="'block-'+b"
        class="lyric-block"
        :class="{ 'lyric-split': block.kind === 'split' }"
        :style="blockStyle(b)"
        :ref="(el) => setBlockRef(el, b)"
      >
        <template v-if="block.kind === 'split'">
          <div class="lyric-split-pane lyric-split-left">
            <div
              class="lyric-split-inner"
              :ref="(el) => setPaneInnerRef(el, b, 0)"
              :style="{ transform: `translateY(${paneOffsetAnimated(b, 'left')}px)` }"
            >
              <SyncedLine
                v-for="i in block.left"
                :key="'L'+i"
                :line="lines[i]!"
                :index="i"
                :is-last="i === lines.length - 1"
                :current="currentTime"
                :durationMs="durationMs"
                :next-duration="lines[i + 1]?.duration ?? Number.POSITIVE_INFINITY"
                :next-lyric-ms="nextLyricMs[i]"
                :artists="searchResult?.artists ?? []"
                :emoji-images="searchResult?.emojiImages"
                split-side="left"
              />
            </div>
          </div>
          <div class="lyric-split-pane lyric-split-right">
            <div
              class="lyric-split-inner"
              :ref="(el) => setPaneInnerRef(el, b, 1)"
              :style="{ transform: `translateY(${paneOffsetAnimated(b, 'right')}px)` }"
            >
              <SyncedLine
                v-for="i in block.right"
                :key="'R'+i"
                :line="lines[i]!"
                :index="i"
                :is-last="i === lines.length - 1"
                :current="currentTime"
                :durationMs="durationMs"
                :next-duration="lines[i + 1]?.duration ?? Number.POSITIVE_INFINITY"
                :next-lyric-ms="nextLyricMs[i]"
                :artists="searchResult?.artists ?? []"
                :emoji-images="searchResult?.emojiImages"
                split-side="right"
              />
            </div>
          </div>
        </template>
        <SyncedLine
          v-else
          :line="lines[block.indices[0]]!"
          :index="block.indices[0]"
          :is-last="block.indices[0] === lines.length - 1"
          :current="currentTime"
          :durationMs="durationMs"
          :next-duration="lines[block.indices[0] + 1]?.duration ?? Number.POSITIVE_INFINITY"
          :next-lyric-ms="nextLyricMs[block.indices[0]]"
          :artists="searchResult?.artists ?? []"
          :emoji-images="searchResult?.emojiImages"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.lyric-container {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: stretch;
}

.lyric-blocks {
  width: 100%;
}

.lyric-block {
  width: 100%;
}

.lyric-split {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  width: 100%;
  overflow: hidden;
}

.lyric-split-pane {
  flex: 1 1 50%;
  min-width: 0;
  max-width: 50%;
  height: 100%;
  overflow: hidden;
  position: relative;
}

.lyric-split-inner {
  width: 100%;
}

.lyric-split-left {
  padding-right: 1.2vw;
}

.lyric-split-right {
  padding-left: 1.2vw;
}
</style>
