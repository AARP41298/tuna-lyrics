// Translates a Lyricsfile with Google Translate and saves the result in it,
// under each line's `translations`. Run without arguments for the usage.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMap, isSeq, parseDocument } from 'yaml';

const USAGE = `Usage: node scripts/translate.js <song> [language...] [-force]

  song       File name in public/yaml (".yaml" is optional), or a path
  language   Language codes, e.g. es en fr pt-BR (default: es en)
  -force     Replace the translations the song already has in those languages.
             Without it, only the lines that miss one are translated.

Example: node scripts/translate.js "Anymore [TxdEVClPK-8]" es en`;

const DEFAULT_LANGUAGES = ['es', 'en'];
const YAML_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'yaml');

// Same endpoint as https://github.com/pear-devs/pear-desktop/pull/4884
const ENDPOINT = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t';
/** Google rejects very large requests, so lines are sent in chunks. */
const MAX_CHARS_PER_REQUEST = 3000;
const ATTEMPTS = 3;
const RETRY_MS = 2000;

/** Lyric text as it should be translated: one line, (kanji|reading) → kanji, no emojis. */
const cleanLine = (text) =>
  text
    .replace(/\(([^|)]+)\|([^)]+)\)/g, '$1')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Letters only, to tell a translation from the same words written differently. */
const letters = (text) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

async function request(text, language) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${ENDPOINT}&tl=${encodeURIComponent(language)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `q=${encodeURIComponent(text)}`,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      // A block page is HTML, which fails here as well.
      const [segments] = await response.json();
      return segments.map((segment) => segment[0] ?? '').join('');
    } catch (error) {
      if (attempt >= ATTEMPTS) {
        throw new Error(`Google Translate failed for "${language}": ${error.message}`);
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS * attempt));
    }
  }
}

/** One translation per text, in order. */
async function translateChunk(texts, language) {
  const translated = await request(texts.join('\n'), language);
  if (texts.length === 1) return [translated.replace(/\s+/g, ' ').trim()];

  const lines = translated.split('\n').map((line) => line.trim());
  if (lines.length === texts.length) return lines;

  // Google merged or split lines; smaller requests keep them aligned.
  const half = Math.ceil(texts.length / 2);
  return [
    ...(await translateChunk(texts.slice(0, half), language)),
    ...(await translateChunk(texts.slice(half), language)),
  ];
}

/** Text → translation. Repeated texts are sent once; unchanged ones are left out. */
async function translateTexts(texts, language) {
  const chunks = [];
  let size = 0;
  for (const text of new Set(texts)) {
    if (chunks.length && size + text.length < MAX_CHARS_PER_REQUEST) {
      chunks.at(-1).push(text);
    } else {
      chunks.push([text]);
      size = 0;
    }
    size += text.length + 1;
  }

  const translations = new Map();
  for (const chunk of chunks) {
    (await translateChunk(chunk, language)).forEach((translation, i) => {
      if (translation && letters(translation) !== letters(chunk[i])) {
        translations.set(chunk[i], translation);
      }
    });
  }
  return translations;
}

function setTranslation(doc, line, language, translation) {
  if (!isMap(line.get('translations'))) {
    line.delete('translations');
    const afterText = line.items.findIndex((pair) => String(pair.key) === 'text') + 1;
    line.items.splice(afterText, 0, doc.createPair('translations', {}));
  }
  line.setIn(['translations', language], translation);
}

function removeTranslation(line, language) {
  const translations = line.get('translations');
  if (!isMap(translations)) return;
  translations.delete(language);
  if (!translations.items.length) line.delete('translations');
}

function findSong(song) {
  const name = /\.ya?ml$/i.test(song) ? song : `${song}.yaml`;
  const path = [join(YAML_DIR, name), name].find(existsSync);
  if (!path) throw new Error(`Song not found: ${join(YAML_DIR, name)}`);
  return path;
}

/** Google answers in English for codes that don't exist, instead of failing. */
function isLanguage(code) {
  try {
    return Boolean(new Intl.DisplayNames('en', { type: 'language', fallback: 'none' }).of(code));
  } catch {
    return false;
  }
}

async function main(args) {
  const isFlag = (arg) => /^-/.test(arg);
  const force = args.some((arg) => /^--?force$/i.test(arg));
  const unknown = args.find((arg) => isFlag(arg) && !/^--?force$/i.test(arg));
  const [song, ...requested] = args.filter((arg) => !isFlag(arg));
  if (unknown) throw new Error(`Unknown option "${unknown}"\n\n${USAGE}`);
  if (!song) {
    console.log(USAGE);
    return;
  }
  const badLanguage = requested.find((code) => !isLanguage(code));
  if (badLanguage) {
    throw new Error(
      `"${badLanguage}" is not a language code. Put the song name in quotes.\n\n${USAGE}`,
    );
  }
  const languages = requested.length ? [...new Set(requested)] : DEFAULT_LANGUAGES;

  const path = findSong(song);
  const source = readFileSync(path, 'utf8');
  const doc = parseDocument(source);
  if (doc.errors.length) throw doc.errors[0];
  const lines = doc.get('lines');
  if (!isSeq(lines)) throw new Error('The song has no synced lines');

  console.log(basename(path));
  let changed = false;
  for (const language of languages) {
    const pending = lines.items
      .map((line) => ({ line, text: cleanLine(String(line.get('text') ?? '')) }))
      .filter(
        ({ line, text }) => letters(text) && (force || !line.getIn(['translations', language])),
      );
    const translations = await translateTexts(
      pending.map(({ text }) => text),
      language,
    );

    let count = 0;
    for (const { line, text } of pending) {
      const translation = translations.get(text);
      if (translation) {
        setTranslation(doc, line, language, translation);
        count++;
      } else {
        removeTranslation(line, language);
      }
    }
    changed ||= count > 0 || force;
    const kept = lines.items.filter((line) => line.getIn(['translations', language])).length;
    console.log(`  ${language}: ${count} lines translated, ${kept - count} kept as they were`);
  }

  if (!changed) return;
  // Written once at the end, so a failed request leaves the file untouched.
  const output = doc.toString({ lineWidth: 0 });
  writeFileSync(path, source.includes('\r\n') ? output.replace(/\r?\n/g, '\r\n') : output);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
