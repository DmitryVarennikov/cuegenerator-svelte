/** The count of cues made, as the API gives it: a whole number above zero, or undefined for anything else. */
export const toCueCount = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;

/** The counter's two parts: the number, with the locale's thousands separator, and the words after it. */
export const cueCountParts = (count: number, locale?: string): { number: string; words: string } => ({
  number: count.toLocaleString(locale),
  words: count === 1 ? 'cue made' : 'cues made'
});

/** The counter as a sentence, with the locale's thousands separator: "48,213 cues made", "1 cue made". */
export const formatCueCount = (count: number, locale?: string): string => {
  const { number, words } = cueCountParts(count, locale);
  return `${number} ${words}`;
};

/** One character of the counter's number; `from` is the character it rolls from, set only when it changed. */
export type CounterChar = { char: string; from?: string };

/**
 * The characters of the number `to`, each with the one it replaces in `from` (aligned on the right, as the units stay
 * the units): only a character that changed has a `from` ('' where `to` is longer). Without `from`, nothing rolls.
 */
export function counterChars(to: string, from?: string): CounterChar[] {
  const chars = [...to];
  if (from === undefined) return chars.map(char => ({ char }));
  const old = [...from];
  const offset = chars.length - old.length;
  return chars.map((char, i) => {
    const previous = old[i - offset] ?? '';
    return previous === char ? { char } : { char, from: previous };
  });
}
