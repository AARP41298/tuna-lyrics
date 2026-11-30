/**
 * Korean romanization with the laotouzi romanizer
 * (github.com/AARP41298/laotouzi2): McCune-Reischauer with sound changes, so
 * lines read the way they're sung (맛있다 → masitta, 한국말 → han'gungmal).
 * Only Hangul is touched; Latin text, digits and punctuation pass through.
 */
import * as laotouzi from 'laotouzi-hangul-romanizer';

export const romanizeLaotouzi = (hangul: string): string => laotouzi.romanize(hangul);
