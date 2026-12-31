import {defineStore} from 'pinia';

// Lyric font sizes in vh, tuned at 16:9. vh already follows the output
// height, so 1080, 1440 and 2160 get the same layout with no extra scaling.
const s = 3.8;
const b = 5.8;
const m = 6.8;

const REFERENCE_HEIGHT = 1080;
const REFERENCE_ASPECT = 16 / 9;

/**
 * Narrower than 16:9 (4:3, 1:1, vertical): shrink so lines wrap like they do
 * at 16:9. Wider (ultrawide): keep the height-based size, lines just get
 * more room.
 */
function aspectFit(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  return Math.min(1, width / height / REFERENCE_ASPECT);
}

export const useHeightStore = defineStore('height', {
  state: () => ({
    height: REFERENCE_HEIGHT,
    width: REFERENCE_HEIGHT * REFERENCE_ASPECT,
    smallFont: s,
    baseFont: b,
    maxFont: m,
    /** How much a shape narrower than 16:9 shrinks the text: outlines, glow and rings follow it. */
    fit: 1,
  }),

  getters: {
    /** Output height relative to 1080p, for sizes in px or rem. */
    scale: (state) => state.height / REFERENCE_HEIGHT,
  },

  actions: {
    setSize(newWidth: number, newHeight: number) {
      this.height = newHeight;
      this.width = newWidth;

      const fit = aspectFit(newWidth, newHeight);
      this.fit = fit;
      this.smallFont = s * fit;
      this.baseFont = b * fit;
      this.maxFont = m * fit;
    },
  },
});
