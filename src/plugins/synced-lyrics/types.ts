import type {SongInfo} from 'src/providers/song-info';

export type SyncedLyricsPluginConfig = {
  enabled: boolean;
  preciseTiming: boolean;
  showTimeCodes: boolean;
  defaultTextString: string;
  showLyricsEvenIfInexact: boolean;
  lineEffect: LineEffect;
  romanization: boolean;
};

export type LineLyricsStatus = 'previous' | 'current' | 'upcoming';

export type LineWord = {
  timeInMs: number;
  word: string;
  duration?: number | undefined;
  /** A syllable with more of its word after it: no space between them. */
  joined?: boolean | undefined;
};

export type LineLyrics = {
  time: string;
  timeInMs: number;
  duration: number;

  text: string;
  status: LineLyricsStatus;
  /** Word- or segment-level sync; used for timed highlighting when present. */
  words?: LineWord[];
  /** Language code → translation; ?translate= picks the one shown above the line. */
  translations?: Record<string, string> | undefined;

  /** Circular-progress arc color derived from section emojis */
  progressColor?: string;
  /** Circular-progress track color (optional contrast override) */
  progressTrackColor?: string;
  /** 2+ colors for lines that start with several voice emojis (animated gradient) */
  progressColors?: string[] | undefined;
  /** Draws the progress color with a metallic sheen and glitter */
  progressGlitter?: boolean | undefined;
};

export type LineEffect = 'fancy' | 'scale' | 'offset' | 'focus';

export interface LyricResult {
  title: string;
  artists: string[];

  lyrics?: string;
  lines?: LineLyrics[] | undefined;

  duration?: number;

  /** Per-song emoji → image URL overrides (e.g. a specific vendor's emoji art) */
  emojiImages?: Record<string, string>;
  /** Progress color for lines before any voice emoji (Lyricsfile metadata.progress_color) */
  progressColor?: string;
  /** Track color that goes with it (metadata.progress_track_color) */
  progressTrackColor?: string;
  /** Glitter on it (metadata.progress_glitter) */
  progressGlitter?: boolean;
}

// prettier-ignore
export type SearchSongInfo = Pick<SongInfo, 'title' | 'alternativeTitle' | 'artist' | 'album' | 'songDuration' | 'videoId' | 'tags'>;

export interface LyricProvider {
  name: string;
  baseUrl: string;

  search(songInfo: SearchSongInfo): Promise<LyricResult | null>;
}
