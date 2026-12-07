declare module 'laotouzi-hangul-romanizer' {
  /** McCune-Reischauer with sound changes; non-Hangul text is returned untouched. */
  export function romanize(text: string): string;
  export function romanizeWord(word: string): string;
}
