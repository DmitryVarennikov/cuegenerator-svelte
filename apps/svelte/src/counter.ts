/** The count of cues made, as the API gives it: a whole number above zero, or undefined for anything else. */
export const toCueCount = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;

/** The counter as a sentence, with the locale's thousands separator: "48,213 cues made", "1 cue made". */
export const formatCueCount = (count: number, locale?: string): string =>
  `${count.toLocaleString(locale)} ${count === 1 ? 'cue' : 'cues'} made`;
