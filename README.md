# Tuna Lyrics (tuna-lyrics) Video Generator

Lyrics Video Generator.\
Inspired by https://github.com/univrsal/tuna \
99% of the code stolen from https://github.com/th-ch/youtube-music  \
Ported to be used with https://github.com/dtinth/html5-animation-video-renderer 

 


# Install
1. Download from [releases](https://github.com/AARP41298/tuna-lyrics/releases)
2. Unzip.
3. Mount in an http server.
    - [simple-http-server](https://github.com/TheWaWaR/simple-http-server)
      - Windows: `x86_64-pc-windows-msvc-simple-http-server.exe -i "C:\foo\bar\tuna-lyrics"`
      - URL: `http://localhost:8000/#/`
    - [Python](https://www.python.org/)
      - `py -m http.server --directory "C:\foo\bar\tuna-lyrics"`
      - URL: `http://localhost:8000/#/`
    - [Node](https://nodejs.org/es)
      - `npm install --global serve`
      - `serve "C:\foo\bar\tuna-lyrics"`
      - URL: `http://localhost:3000/#/`
4. Clone [html5-animation-video-renderer](https://github.com/AARP41298/html5-animation-video-renderer/tree/cgptfix). NOTE: Need more test.

| Param       | Description                                                               | Default | Default example                                                                           | Use example                                                                                                    |
|-------------|---------------------------------------------------------------------------|---------|-------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------|
| defaultText | The text to visualize if theres an empty line                             | ♪       | ![image](https://github.com/user-attachments/assets/483d8dbc-366a-4b58-a2d7-7d1c7a4ff56e) | defaultText=🎵<br> ![image](https://github.com/user-attachments/assets/0e66dce0-7faf-4b8e-ab50-8578b9d9fcb9)   |
| smallKanji  | Makes kanji smaller                                                       | false   | ![image](https://github.com/user-attachments/assets/9d054791-6488-4e2f-8666-8f93ce7fc800) | smallKanji=true <br> ![image](https://github.com/user-attachments/assets/865eaf0b-91b8-41a5-ade4-e4cb2590758c) |
| lrclibid    | Force to show the lyrics of the provided ID                               |         |                                                                                           | lrclibid=4799266                                                                                               |
| json        | Force to show the lyrics of the provided JSON. <br> Place in `public/lrc` |         |                                                                                           | json=cuando_te_vas                                                                                             |
| lrc         | Force to show the lyrics of the provided LRC file. <br> Place in `public/lrc` |     |                                                                                           | lrc=Maracas                                                                                                    |
| yaml        | Force to show the lyrics of the provided Lyricsfile (LRCGET's YAML, with word timing). <br> Place in `public/yaml`; `.yaml` is optional |  |                                               | yaml=Degs - Healing                                                                                            |
| fps         | Framerate target of the generated video                                   | 24      |                                                                                           | fps=60                                                                                                         |
| height      | Height target of the generated video                                      | 1080    |                                                                                           | height=1440                                                                                                    |
| width       | Width target of the generated video                                       | 1920    |                                                                                           | width=2160                                                                                                     |
| koreanRomanizer | Korean romanization: `laotouzi` ([McCune-Reischauer with sound changes](https://github.com/AARP41298/laotouzi2), as sung) or `es-hangul` (Revised Romanization) | laotouzi | <img src="docs/screenshots/ko-laotouzi.png" width="400" alt="laotouzi: sigani chinado naega sŏllel su itke"> | koreanRomanizer=es-hangul <br> <img src="docs/screenshots/ko-es-hangul.png" width="400" alt="es-hangul: siganni jinado naega seollel su itge"> |
| translate   | With `yaml`: shows the song's translation in that language above each line. See [Translations](#translations) | off | | translate=es |
| focus       | Where the current line is kept: `center`, `top`, or `bottom`, like subtitles, with room for the next line under it. | center | | focus=bottom |
| wordSync    | `false`: ignores the word timing, as if the lyrics only had line times (no underscores) | true | | wordSync=false |
| seek        | In browser: Load the lyrics at this frame (at `fps`), like the renderer does |  |                                                                                         | seek=480                                                                                                       |
| debugTime   | In browser: Visualize the desired timestamp of the lyrics (seconds). Edit it and press Enter to jump, no reload needed. |         |                                                                                           | debugTime=12.75                                                                                                |
| debugPreview | In browser: Play the lyrics in real time. Optional start in seconds; without one it starts at `debugTime` or 0. |         |                                                                                           | debugPreview <br> debugPreview=60                                                                              |
| debugBg     | In browser: Background that cycles through black, white, colors and gray (or a fixed CSS color) to check edges the transparent render hides on white. |         |                                                                                           | debugBg <br> debugBg=%23336                                                                                    |

Parameters go after `#/?` and are joined with `&`, e.g. `http://localhost:9000/#/?yaml=Degs - Healing&debugPreview=19&debugBg`.

### Silences
The intro before the first lyrics shows `defaultText` (♪) with the seconds left until they start, while the ring fills.
Mid-song silences (an empty line in the lyrics) first count 1, 2, 3 while their ring fills, like any line, then count down to the next lyrics while it empties. Silences under 2.5 seconds keep the 3.

### Word-synced lyrics
With word timing (Lyricsfile `yaml`), every word gets an underscore that fills with the line's progress color as it's sung.
Its length follows how long the word is sung, so quick words get short bars and held notes long ones;
a short word holding a long note gets a thicker bar when there's no room for a longer one.
A one-word line without word timing gets one too, timed by the line.
A word can also be timed by syllables: `syllables` in it (`text`, `start_ms`, `end_ms`, written by our LRCGET), each with its own underscore and no space between them. The older way, words that end in `-` (`sa-`, `te-`, `llites`), still works and shows the `-`.

<img src="docs/screenshots/underscore.png" alt="Word-synced line with duration underscores; the held 'do' fills a long bar">

#### Voice colors
A voice emoji in a line (🌹, 🎸, 🔴…) sets the progress color, and it carries on to the next lines until another one appears.
A line in parentheses, like `(🌹Ay, cúrame)`, uses the color of the emoji right after the `(`; without one it's black.
When a line starts with two or more voices (`🌹🎸Cú-ra-me`), its underscores fill with a strip that cycles through each voice's color, scrolling along the line like an LED strip.

A Lyricsfile can swap an emoji for an image just for that song with `metadata.emoji_images`:
```yaml
metadata:
  emoji_images:
    "🎸": /emoji/softbank-2014-guitar.png
```

A song without voice emojis can set its own color in `metadata.progress_color` (the default is navy `#1b123d`):
```yaml
metadata:
  progress_color: "#c54446"
```
`progress_track_color` changes the part that isn't filled yet (light gray by default), for colors too light to stand out on it.
`progress_glitter: true` gives the color a metallic sheen with glitter, e.g. silver:
```yaml
metadata:
  progress_color: "#b4c1d2"
  progress_track_color: "#1d3a52"
  progress_glitter: true
```

<img src="docs/screenshots/underscore-voices.png" alt="Duet line '🌹🎸Cú-ra-me' with underscores cycling between the rose's red and the guitar's orange; the guitar is SoftBank 2014 emoji art">


### Translations
A Lyricsfile can hold a translation of each line in any number of languages:
```yaml
lines:
  - text: 待ち続けて
    translations:
      es: Sigue esperando
      en: Keep waiting
```
`translate=es` in the URL shows the Spanish one, without animation. Lines without a translation show only the lyrics.

[`scripts/translate.js`](scripts/translate.js) fills them in with Google Translate (the lyrics are sent to Google). It takes a song from `public/yaml`
and the [language codes](https://cloud.google.com/translate/docs/languages), by default `es en`:
```
node scripts/translate.js "Anymore [TxdEVClPK-8]"
node scripts/translate.js "Anymore [TxdEVClPK-8]" fr pt-BR
node scripts/translate.js "Anymore [TxdEVClPK-8]" es -force
```
It only translates the lines that miss a translation, so the ones you corrected by hand stay.
`-force` replaces all of them in the given languages, corrections included.

Google gets short lyric lines wrong often, Japanese above all: check them in the file before rendering.


## How to use?
Follow the instructions of [html5-animation-video-renderer](https://github.com/AARP41298/html5-animation-video-renderer/tree/cgptfix)

### Examples
```
node render --url="http://localhost:9000/#/?lrclibid=3362532" --video=exports/girlfriend.mov --alpha --parallelism=1
node render --url="http://localhost:9000/#/?lrclibid=4799266" --video=exports/makelove.mov --alpha --parallelism=1
node render --url="http://localhost:9000/#/?lrclibid=1877161&smallKanji=true" --video=exports/fantastic.mov --alpha --parallelism=1
node render --url="http://localhost:9000/#/?json=fantastic&smallKanji=true" --video=exports/fantastic_json.mov --alpha --parallelism=1
node render --url="http://localhost:9000/#/?lrclibid=4508180&smallKanji=true" --video=exports/baby_baby0.mov --alpha --parallelism=1 --end=1200
node render --url="http://localhost:9000/#/?lrclibid=4508180&smallKanji=true" --video=exports/baby_baby_p15.mov --parallelism=15 --alpha
node render --url="http://localhost:9000/#/?lrclibid=4508180&smallKanji=true&height=1200&fps=30" --video=exports/baby_baby_final.mov --parallelism=15 --alpha
node render --url="http://localhost:9000/#/?lrclibid=23315439&smallKanji=true&height=2160&width=3840&fps=60" --video=exports/girlfriend_final.mov --parallelism=15 --alpha --end=3000
node render --url="http://localhost:9000/#/?json=cuando_te_vas&smallKanji=true&fps=50" --video=exports/cuando_te_vas.mov --parallelism=12 --alpha
node render --url="http://localhost:9000/#/?lrclibid=3362532&width=3840&height=2160&smallKanji=true&fps=60" --video=exports/girlfriend.mov --alpha --parallelism=15
```
### Premiere Pro
Turn off **Composite in Linear Color** (*Compuesto en color lineal*) in Sequence > Sequence Settings.
With it on, Premiere blends the transparent render in linear light: the faintest part of the word glow turns
into a visible gray, so the glow looks milky and ends in a hard, pixelated edge where its alpha reaches 0.

<img src="docs/screenshots/premiere-linear-color-setting.png" width="500" alt="Premiere Sequence Settings with 'Compuesto en color lineal' unchecked">

| Linear color on | Linear color off |
|---|---|
| <img src="docs/screenshots/premiere-linear-color-on.png" alt="Glow with a milky white halo and a hard edge"> | <img src="docs/screenshots/premiere-linear-color-off.png" alt="Glow fading out smoothly"> |

#### Final videos.
https://www.youtube.com/playlist?list=PLhuzr6DPRZXnk2Rxci9Apl-iPnH006aO0

# DEV
## Install the dependencies
```bash
yarn
# or
npm install
```

### Start the app in development mode (hot-code reloading, error reporting, etc.)
```bash
quasar dev
```


### Lint the files
```bash
yarn lint
# or
npm run lint
```


### Format the files
```bash
yarn format
# or
npm run format
```


### Build the app for production
```bash
quasar build
```

### Customize the configuration
See [Configuring quasar.config.js](https://v2.quasar.dev/quasar-cli-vite/quasar-config-js).
