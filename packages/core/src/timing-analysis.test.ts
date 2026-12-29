import { describe, it, expect } from 'vitest';
import { Parser, ParserHelper } from './parser';
import { lengthsToStartTimes, looksLikeTrackLengths, timingWarning } from './timing-analysis';

const parser = new Parser(new ParserHelper());
const tracks = (trackList: string) => parser.parseTracks(trackList);

describe('looksLikeTrackLengths', () => {
  describe('rule (a): every line has a time, none is 0:00, it goes backwards, often enough when some are 15:00 or more', () => {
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
    it('one drop is enough when all are under 15:00', () => {
      expect(looksLikeTrackLengths(tracks('A 3:00\nB 4:00\nC 5:00\nD 6:00\nE 7:00\nF 14:59\nG 8:00'))).toBe(true);
    });

    describe('with a time of 15:00 or more', () => {
      it.each([
        ['first, exactly 15:00', 'A 15:00\nB 4:03'],
        ['in the middle', 'A 4:11\nB 15:00\nC 3:32'],
        ['last', 'A 4:11\nB 3:32\nC 22:40'],
        ['over an hour', 'A 5:00\nB 1:04:10\nC 4:30'],
        ['exactly half of the times', 'A 4:00\nB 16:00\nC 3:00\nD 17:00'],
        [
          'just over a quarter of the steps go backwards',
          'A 3:00\nB 4:00\nC 16:00\nD 3:10\nE 4:10\nF 5:10\nG 3:20\nH 4:20\nI 5:20\nJ 3:30\nK 4:30\nL 5:30',
        ],
      ])('lengths: %s', (_, trackList) => {
        expect(looksLikeTrackLengths(tracks(trackList))).toBe(true);
      });

      it.each([
        ['the list only goes forward', 'A 4:11\nB 1:00:00'],
        ['just over half of the times', 'A 16:00\nB 3:00\nC 17:00\nD 4:00\nE 18:00\nF 5:00\nG 19:00'],
        ['exactly a quarter of the steps go backwards', 'A 3:00\nB 4:00\nC 16:00\nD 5:00\nE 6:00'],
        ['just under a quarter of the steps go backwards', 'A 3:00\nB 4:00\nC 15:00\nD 5:00\nE 6:00\nF 7:00'],
        ['start times with one typo', '0:30 A\n4:10 B\n8:20 C\n12:05 D\n16:40 E\n2:15 F\n24:30 G\n28:10 H'],
        [
          'start times that start over (multi-disc)',
          '2:00 A\n6:00 B\n10:00 C\n14:00 D\n18:00 E\n22:00 F\n3:00 G\n7:00 H\n11:00 I\n15:00 J\n19:00 K',
        ],
        ['the first time is 0:00', '0:00 A\n15:00 B\n4:00 C'],
        ['a later time is 0:00', '4:00 A\n15:00 B\n0:00 C\n3:00 D'],
        ['a line has no time', 'A 4:11\nB 15:00\nC\nD 3:32'],
        ['a single track', 'A 15:00'],
      ])('not lengths: %s', (_, trackList) => {
        expect(looksLikeTrackLengths(tracks(trackList))).toBe(false);
      });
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
