import { describe, it, expect } from 'vitest';
import { counterChars, cueCountParts, formatCueCount, toCueCount } from './counter';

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

describe('cueCountParts', () => {
  it('splits the sentence into the number and the words', () => {
    expect(cueCountParts(48213, 'en-US')).toEqual({ number: '48,213', words: 'cues made' });
    expect(cueCountParts(1, 'de-DE')).toEqual({ number: '1', words: 'cue made' });
  });
});

describe('counterChars', () => {
  it('marks nothing to roll without a previous number', () => {
    expect(counterChars('42')).toEqual([{ char: '4' }, { char: '2' }]);
  });
  it('rolls only the characters that changed', () => {
    expect(counterChars('43', '42')).toEqual([{ char: '4' }, { char: '3', from: '2' }]);
    expect(counterChars('48,220', '48,219')).toEqual([
      { char: '4' },
      { char: '8' },
      { char: ',' },
      { char: '2' },
      { char: '2', from: '1' },
      { char: '0', from: '9' }
    ]);
  });
  it('aligns the numbers on the right: a new leading digit rolls in from nothing', () => {
    expect(counterChars('1,000', '999')).toEqual([
      { char: '1', from: '' },
      { char: ',', from: '' },
      { char: '0', from: '9' },
      { char: '0', from: '9' },
      { char: '0', from: '9' }
    ]);
  });
  it('rolls nothing when the number is the same', () => {
    expect(counterChars('42', '42').some(c => c.from !== undefined)).toBe(false);
  });
});
