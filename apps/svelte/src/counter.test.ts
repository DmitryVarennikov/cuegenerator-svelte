import { describe, it, expect } from 'vitest';
import { formatCueCount, toCueCount } from './counter';

describe('toCueCount', () => {
  it('keeps a whole number above zero', () => {
    expect(toCueCount(1)).toBe(1);
    expect(toCueCount(48213)).toBe(48213);
  });
  it('gives undefined for no count: zero, a negative, a fraction, a non-number, nothing', () => {
    for (const value of [0, -1, 1.5, NaN, Infinity, '42', null, undefined, { counter: 42 }]) {
      expect(toCueCount(value)).toBeUndefined();
    }
  });
});

describe('formatCueCount', () => {
  it("writes the count as a sentence, with the locale's thousands separator", () => {
    expect(formatCueCount(48213, 'en-US')).toBe('48,213 cues made');
    expect(formatCueCount(48213, 'de-DE')).toBe('48.213 cues made');
    expect(formatCueCount(1234567, 'en-US')).toBe('1,234,567 cues made');
  });
  it('reads one cue in the singular', () => {
    expect(formatCueCount(1, 'en-US')).toBe('1 cue made');
    expect(formatCueCount(2, 'en-US')).toBe('2 cues made');
  });
  it("takes the runtime's locale by default", () => {
    expect(formatCueCount(48213)).toBe(`${(48213).toLocaleString()} cues made`);
  });
});
