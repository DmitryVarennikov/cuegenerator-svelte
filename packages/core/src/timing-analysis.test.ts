import { describe, it, expect } from 'vitest';
import { Parser, ParserHelper } from './parser';
import { lengthsToStartTimes, looksLikeTrackLengths, timingWarning } from './timing-analysis';

const parser = new Parser(new ParserHelper());
const tracks = (trackList: string) => parser.parseTracks(trackList);

describe('looksLikeTrackLengths', () => {
  describe('rule (a): every line has a time, the first is not 0:00, it goes backwards, all under 15:00', () => {
    it('pasted lengths', () => {
      expect(looksLikeTrackLengths(tracks('A 4:11\nB 4:03\nC 3:32\nD 3:58'))).toBe(true);
    });
    it('lengths before the title, just under 15:00', () => {
      expect(looksLikeTrackLengths(tracks('14:59 A\n2:00 B'))).toBe(true);
    });
    it('not when the list only goes forward', () => {
      expect(looksLikeTrackLengths(tracks('A 4:11\nB 5:03\nC 7:32'))).toBe(false);
    });
    it('not when a line has no time', () => {
      expect(looksLikeTrackLengths(tracks('A 4:11\nB\nC 3:32'))).toBe(false);
    });
    it('not when the first time is 0:00', () => {
      expect(looksLikeTrackLengths(tracks('0:00 A\n4:00 B\n2:00 C'))).toBe(false);
    });
    it('not when the list resets to 0:00 (multi-disc)', () => {
      expect(looksLikeTrackLengths(tracks('3:00 A\n6:00 B\n0:00 C\n4:00 D'))).toBe(false);
    });
    it('not when a value is 15:00 or more', () => {
      expect(looksLikeTrackLengths(tracks('A 15:00\nB 4:03'))).toBe(false);
      expect(looksLikeTrackLengths(tracks('A 4:11\nB 1:00:00'))).toBe(false);
    });
  });

  describe('rule (b): every line ends with a bracketed time', () => {
    it('even when the times only go forward', () => {
      expect(looksLikeTrackLengths(tracks('A (4:38)\nB [5:10]\nC (6:00)'))).toBe(true);
    });
    it('not when one line has an unbracketed time', () => {
      expect(looksLikeTrackLengths(tracks('A (4:38)\nB 5:10\nC (6:00)'))).toBe(false);
    });
    it('not when a line starts with a time and ends with a bracketed one', () => {
      expect(looksLikeTrackLengths(tracks('0:00 A (4:38)\n4:38 B (5:10)'))).toBe(false);
    });
    it('not when a bracketed time is 0:00: those are start times', () => {
      expect(looksLikeTrackLengths(tracks('A - Song [00:00]\nB - Song [04:12]\nC - Song [08:55]'))).toBe(false);
      expect(looksLikeTrackLengths(tracks('A [0:00:00]\nB [0:45:10]\nC [1:30:00]'))).toBe(false);
    });
    it('not when an earlier start time comes before the bracketed one', () => {
      expect(looksLikeTrackLengths(tracks('#1 4:00 Song (4:38)\n#2 8:38 Song (5:10)'))).toBe(false);
    });
  });

  it('never for a single track', () => {
    expect(looksLikeTrackLengths(tracks('A (4:38)'))).toBe(false);
    expect(looksLikeTrackLengths(tracks('A 4:38'))).toBe(false);
  });
  it('never for an empty list', () => {
    expect(looksLikeTrackLengths([])).toBe(false);
  });
});

describe('lengthsToStartTimes', () => {
  it('starts at 0 and adds up the lengths of the tracks before; the last length is unused', () => {
    expect(lengthsToStartTimes(['04:11:00', '04:03:00', '03:32:00', '03:58:00'])).toStrictEqual([
      '00:00:00',
      '04:11:00',
      '08:14:00',
      '11:46:00',
    ]);
  });
  it('carries seconds into minutes and goes past 99 minutes', () => {
    expect(lengthsToStartTimes(['59:59:00', '59:59:00', '00:02:00', '00:01:00'])).toStrictEqual([
      '00:00:00',
      '59:59:00',
      '119:58:00',
      '120:00:00',
    ]);
  });
});

describe('timingWarning', () => {
  it.each([
    ['none for a single track', ['00:00:00'], 'none'],
    ['none for no tracks', [], 'none'],
    ['missing when every track is at 0', ['00:00:00', '00:00:00', '00:00:00'], 'missing'],
    ['partial when a later track is at 0', ['00:00:00', '03:00:00', '00:00:00'], 'partial'],
    ['partial wins over backwards', ['05:00:00', '03:00:00', '00:00:00'], 'partial'],
    ['backwards when a time is earlier than the one before', ['00:00:00', '05:00:00', '03:00:00'], 'backwards'],
    ['backwards by frames', ['00:00:00', '05:00:10', '05:00:09'], 'backwards'],
    ['none for increasing times', ['00:00:00', '05:00:00', '05:00:00', '120:00:00'], 'none'],
    ['none when the first track does not start at 0', ['02:00:00', '05:00:00'], 'none'],
  ])('%s', (_, times, expected) => {
    expect(timingWarning(times as string[])).toBe(expected);
  });
});
