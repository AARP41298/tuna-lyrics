export type EmojiProgressColor = {
  /** Fill / arc color for the circular progress */
  color: string;
  /** Optional track (background ring) when the fill needs contrast */
  trackColor?: string;
};

/** Default arc color when no emoji has been seen yet */
export const DEFAULT_PROGRESS_COLOR = '#1b123d';

/** Default track when no override is set (Quasar grey-3-ish) */
export const DEFAULT_PROGRESS_TRACK_COLOR = '#e0e0e0';

/** Progress color for lines that are only a parenthetical annotation */
export const ANNOTATION_PROGRESS_COLOR = '#000000';
export const ANNOTATION_PROGRESS_TRACK_COLOR = '#9e9e9e';

/**
 * Emoji → progress colors.
 * Keys are stored without U+FE0F so ☀️ and ☀ match the same entry.
 */
export const EMOJI_PROGRESS_COLORS: Record<string, EmojiProgressColor> = {
  // Section / member markers (BiiiG color circles)
  '🔴': {color: '#e53935'},
  '🔵': {color: '#1e88e5'},
  '🟡': {color: '#fdd835', trackColor: '#9e9e9e'},

  // BIGBANG-style member markers
  '🐰': {color: '#ccc4d5', trackColor: '#ff9286'},
  '🐲': {color: '#f50a8c'},
  '☀': {color: '#fdce38'},
  '🐯': {color: '#fd8827'},
  '🐼': {color: '#423f6c', trackColor: '#f2f2f2'},

  // Other lyrics markers used in local LRC files
  '🌸': {color: '#ec407a'},
  '🥷': {color: '#455a64'},
  '🤖': {color: '#78909c'},
  '🗣': {color: '#8d6e63'},
  '🎩': {color: '#543b66'},
  '👠': {color: '#d81b60'},
  '🗿': {color: '#795548'},
  '👨': {color: '#42a5f5'},
  '🎤': {color: '#ab47bc'},
  '🎙': {color: '#b5aebc'},
  // '🎙': {color: '#601824'}, //saco rojo marco antonio
  '🪶': {color: '#a1887f'},
  '🕺': {color: '#26a69a'},
  '💃': {color: '#ef5350'},
  '👨‍🎤': {color: '#009af2'},
  '🧑🏻‍🎤': {color: '#fd711e'},
  '🌹': {color: '#ff2828'},
  '🎸': {color: '#f7a21b'},
};

function stripVariationSelectors(text: string): string {
  return text.replace(/\uFE0F/g, '');
}

/** Keys without U+FE0F; later map entries win when two keys normalize the same. */
const NORMALIZED_EMOJI_COLORS: Record<string, EmojiProgressColor> = {};
for (const [key, value] of Object.entries(EMOJI_PROGRESS_COLORS)) {
  NORMALIZED_EMOJI_COLORS[stripVariationSelectors(key)] = value;
}

const NORMALIZED_EMOJI_KEYS = Object.keys(NORMALIZED_EMOJI_COLORS).sort(
  (a, b) => b.length - a.length,
);

/** Drop parenthetical annotations so emojis inside them do not change color. */
function textOutsideParentheses(text: string): string {
  return text.replace(/\([^()]*\)/g, '');
}

/**
 * True when the whole line is annotation(s) in parentheses, e.g. "(Big big big big)".
 * Does not match empty silence lines or lines with lyrics outside (...).
 */
export function isAnnotationOnlyLine(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  return textOutsideParentheses(trimmed).trim() === '';
}

/**
 * Last known-color emoji in the line (outside parentheses), or null.
 * Mid-line emojis count; emojis only inside (...) do not.
 */
export function findLastProgressEmoji(text: string): string | null {
  const haystack = stripVariationSelectors(textOutsideParentheses(text));
  if (!haystack) return null;

  const taken: {start: number; end: number}[] = [];
  let bestIndex = -1;
  let bestKey: string | null = null;

  for (const needle of NORMALIZED_EMOJI_KEYS) {
    let from = 0;
    let idx: number;
    while ((idx = haystack.indexOf(needle, from)) !== -1) {
      const end = idx + needle.length;
      const overlaps = taken.some((range) => idx < range.end && end > range.start);
      if (!overlaps) {
        taken.push({start: idx, end});
        if (
          idx > bestIndex ||
          (idx === bestIndex &&
            bestKey !== null &&
            needle.length > bestKey.length)
        ) {
          bestIndex = idx;
          bestKey = needle;
        }
      }
      from = idx + Math.max(1, needle.length);
    }
  }

  return bestKey;
}

/** Voice markers in a line, including those inside (...), in appearance order. */
export function findLineVoiceEmojis(text: string): string[] {
  const haystack = stripVariationSelectors(text);
  if (!haystack) return [];

  const taken: {start: number; end: number}[] = [];
  const found: {index: number; key: string}[] = [];

  for (const needle of NORMALIZED_EMOJI_KEYS) {
    let from = 0;
    let idx: number;
    while ((idx = haystack.indexOf(needle, from)) !== -1) {
      const end = idx + needle.length;
      const overlaps = taken.some((range) => idx < range.end && end > range.start);
      if (!overlaps) {
        taken.push({start: idx, end});
        found.push({index: idx, key: needle});
      }
      from = idx + Math.max(1, needle.length);
    }
  }

  found.sort((a, b) => a.index - b.index);
  const unique: string[] = [];
  for (const item of found) {
    if (!unique.includes(item.key)) unique.push(item.key);
  }
  return unique;
}

/**
 * Known-color emojis at the very start of the text, in order (e.g. "🌹🎙️Cú-ra-me").
 * A leading "(" and whitespace are skipped so "(🌹Ay…)" yields ["🌹"].
 */
export function findLeadingProgressEmojis(text: string): string[] {
  let rest = stripVariationSelectors(text).replace(/^[\s(]+/, '');
  const found: string[] = [];
  let matched = true;
  while (matched && rest) {
    matched = false;
    for (const key of NORMALIZED_EMOJI_KEYS) {
      if (rest.startsWith(key)) {
        if (!found.includes(key)) found.push(key);
        rest = rest.slice(key.length).replace(/^\s+/, '');
        matched = true;
        break;
      }
    }
  }
  return found;
}

export type ProgressColorState = {
  progressColor: string;
  progressTrackColor: string;
  /** Two or more colors when the line starts with several voice emojis (animated gradient). */
  progressColors?: string[] | undefined;
  /** Only the song's own color glitters; a voice emoji's color replaces it. */
  progressGlitter?: boolean | undefined;
};

/** A song's own progress color, used before the first voice emoji. */
export type SongProgressStyle = {
  progressColor?: string;
  progressTrackColor?: string;
  progressGlitter?: boolean;
};

function gradientColors(emojis: string[]): string[] | undefined {
  const colors = emojis
    .map((emoji) => NORMALIZED_EMOJI_COLORS[emoji]?.color)
    .filter((color): color is string => !!color);
  return colors.length >= 2 ? colors : undefined;
}

function colorFromEmoji(emoji: string | null): ProgressColorState | null {
  if (!emoji) return null;
  const entry = NORMALIZED_EMOJI_COLORS[stripVariationSelectors(emoji)];
  if (!entry) return null;
  return {
    progressColor: entry.color,
    progressTrackColor: entry.trackColor ?? DEFAULT_PROGRESS_TRACK_COLOR,
  };
}

/**
 * Colors a lyric line (not annotation-only) sets for itself and the lines
 * after it: its last emoji's color, plus a gradient when it starts with 2+
 * voice emojis. Null when the line has no emoji outside (...).
 */
function lineEmojiState(text: string): ProgressColorState | null {
  const fromEmoji = colorFromEmoji(findLastProgressEmoji(text));
  if (!fromEmoji) return null;
  return {
    ...fromEmoji,
    progressColors: gradientColors(findLeadingProgressEmojis(text)),
  };
}

/** Next non-empty line's emoji colors, if any. */
function findUpcomingEmojiState<T extends {text: string}>(
  lines: T[],
  fromIndex: number,
): ProgressColorState | null {
  for (let i = fromIndex; i < lines.length; i++) {
    const text = lines[i]?.text ?? '';
    if (!text.trim()) continue;
    return lineEmojiState(text);
  }
  return null;
}

/**
 * Walk lyrics in order and carry the last emoji color forward
 * until another (non-parenthetical) emoji appears.
 *
 * Empty lines (♪ / line zero) preview the next non-empty line's emoji
 * color when present; otherwise they keep the carried color.
 *
 * Annotation-only lines like "(Big big big big)" use black (or the color of
 * an emoji right after the "(") and do not change the carried section color.
 *
 * Lines starting with 2+ known emojis (e.g. "🌹🎸…") also get progressColors
 * for an animated multi-color underline. Like a single color, that gradient
 * carries over to the following lines until another emoji replaces it.
 *
 * `song` replaces the default colors before the first emoji (a song's own
 * style, e.g. Lyricsfile metadata.progress_color).
 */
export function applyEmojiProgressColors<T extends {text: string}>(
  lines: T[],
  song: SongProgressStyle = {},
): (T & ProgressColorState)[] {
  let carried: ProgressColorState = {
    progressColor: song.progressColor ?? DEFAULT_PROGRESS_COLOR,
    progressTrackColor: song.progressTrackColor ?? DEFAULT_PROGRESS_TRACK_COLOR,
    progressColors: undefined,
    progressGlitter: song.progressGlitter,
  };

  return lines.map((line, index) => {
    if (!line.text.trim()) {
      const upcoming = findUpcomingEmojiState(lines, index + 1);
      return {...line, ...(upcoming ?? carried)};
    }

    if (isAnnotationOnlyLine(line.text)) {
      // "(🌹Ay…)" uses the leading emoji's color; plain "(Oy)" stays black.
      // Either way the carried section color is left untouched.
      const leading = findLeadingProgressEmojis(line.text);
      const fromLeading = colorFromEmoji(leading[0] ?? null);
      return {
        ...line,
        progressColor: fromLeading?.progressColor ?? ANNOTATION_PROGRESS_COLOR,
        progressTrackColor:
          fromLeading?.progressTrackColor ?? ANNOTATION_PROGRESS_TRACK_COLOR,
        progressColors: gradientColors(leading),
      };
    }

    carried = lineEmojiState(line.text) ?? carried;
    return {...line, ...carried};
  });
}
