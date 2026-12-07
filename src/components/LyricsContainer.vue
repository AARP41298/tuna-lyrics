<script setup lang="ts">
import {computed, onBeforeUnmount, ref, watch} from "vue";


import LoadingKaomoji from "components/LoadingKaomoji.vue";
// import {currentLyrics} from "src/plugins/synced-lyrics/providers";
import SyncedLine from "components/SyncedLine.vue";
import OverlayMessage from "components/OverlayMessage.vue";
import {LRCLib} from "src/plugins/synced-lyrics/providers/LRCLib";
import type {LineLyrics, LyricResult} from "src/plugins/synced-lyrics/types";
import {setKoreanRomanizer} from "src/plugins/synced-lyrics/renderer/utils";
import {useRoute} from "vue-router";

const route = useRoute();
// Korean romanizer: laotouzi (default, as sung) or ?koreanRomanizer=es-hangul
// (Revised Romanization). Set before the lines (re)mount and romanize.
watch(() => route.query.koreanRomanizer, (value) => {
  setKoreanRomanizer(value === 'es-hangul' ? 'es-hangul' : 'laotouzi');
}, {immediate: true});

// Params are read when a line mounts. Editing the URL (e.g. adding ?focus=top)
// only changes the hash, so remount the lines with the new params instead of
// needing a page reload; the fetched lyrics and the clock are kept.
const paramsKey = computed(() => JSON.stringify(route.query));

// ?sideMargin=50 (px) or any CSS length (5%, 3vw, 2rem): space kept free on
// the left and right; lines wrap inside it.
function sideMarginCss(): string {
  const raw = route.query.sideMargin;
  const value = String((Array.isArray(raw) ? raw[0] : raw) ?? '').trim();
  if (/^\d+(\.\d+)?$/.test(value)) return `${value}px`;
  if (/^\d+(\.\d+)?(px|%|vw|vh|em|rem)$/.test(value)) return value;
  return '0px';
}
// ?focus=top scrolls the current line to the top (see SyncedLine): no room
// above, so the messages and the lines before the first one starts sit at
// the top too, and a full screen of room below so the last lines get there.
const containerStyle = computed(() => ({
  paddingTop: route.query.focus === 'top' ? '0px' : '50vh',
  paddingBottom: route.query.focus === 'top' ? '100vh' : '50vh',
  paddingLeft: sideMarginCss(),
  paddingRight: sideMarginCss(),
}));

const currentTime = ref(0);
// const FETCH_URL = 'http://localhost:1608/';
const protocol = window.location.protocol === 'https:' ? 'https' : 'http'
const host = window.location.hostname
const FETCH_URL = `${protocol}://${host}:26538/api/v1/song`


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

const lines = ref<LineLyrics[] | undefined>(undefined);
const lyrics = ref<string | undefined>('');
const searchResult = ref<LyricResult | null>(null);

const LRCLibClass = new LRCLib();
const REFRESH_INTERVAL_MS = 1000;



// Playback clock: song position = anchorMs + (performance.now() - anchorAt).
// Each API sample nudges the anchor instead of counting interval ticks, so
// throttled timers (hidden OBS sources) can't accumulate drift.
let anchorMs = 0;
let anchorAt = performance.now();
// Errors above this are real jumps (seek, song change): apply them at once.
const SNAP_MS = 750;
// Below that, move this fraction of the way per sample to absorb network jitter.
const SMOOTHING = 0.35;

function clockNow(at = performance.now()) {
  return isPaused.value ? anchorMs : anchorMs + (at - anchorAt);
}

function syncClock(elapsedMs: number, paused: boolean, rtt: number, at: number) {
  // The server read the position about halfway through the request.
  const sample = elapsedMs + (paused ? 0 : rtt / 2);
  const error = sample - clockNow(at);
  const snap = paused !== isPaused.value || Math.abs(error) > SNAP_MS;
  anchorMs = snap ? sample : clockNow(at) + error * SMOOTHING;
  anchorAt = at;
  isPaused.value = paused;
}

function fetch_data() {
  const startTime = performance.now();
  fetch(FETCH_URL)
    .then(response => response.json())
    .then(async data => {
      const endTime = performance.now();
      const elapsedMs = data['elapsedMilliseconds'] ?? (data['elapsedSeconds'] * 1000);
      if (data['title'] != title.value) {
        // New song: don't smooth from the old song's position.
        anchorMs = elapsedMs;
        anchorAt = endTime;
      }
      syncClock(elapsedMs, data['isPaused'], endTime - startTime, endTime);

      if (data['title'] != title.value) {
        document.documentElement.scrollTo({top: 0, behavior: "smooth"});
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
        if (searchResult.value) {
          lines.value = searchResult.value.lines
          lyrics.value = searchResult.value.lyrics!
        } else {
          lines.value = undefined
          lyrics.value = undefined
        }
      }
    })
    .catch(function (error) {
      console.error(error);
      // Do nothing
    });

}

const requestInteral = setInterval(fetch_data, REFRESH_INTERVAL_MS);
let frame = 0;
function tick() {
  currentTime.value = clockNow();
  frame = requestAnimationFrame(tick);
}
frame = requestAnimationFrame(tick);

onBeforeUnmount(() => {
  clearInterval(requestInteral);
  cancelAnimationFrame(frame);
})

</script>

<template>
  <div
    class="lyric-container row justify-center"
    :style="containerStyle"
  >
    <LoadingKaomoji v-if="fetching==='fetching'"/>
    <!-- Only timed lines can follow the song; plain lyrics have no timing. -->
    <OverlayMessage v-else-if="!lines?.length">
      {{ lyrics ? 'No synced lyrics found' : 'No lyrics found' }}
    </OverlayMessage>

    <div v-else :key="paramsKey">
      <SyncedLine
        v-for="(l, i) in lines" :key="i"
        :line="l"
        :current="currentTime"
        :durationMs="durationMs"
      />
    </div>
  </div>
</template>

<style scoped>
</style>
