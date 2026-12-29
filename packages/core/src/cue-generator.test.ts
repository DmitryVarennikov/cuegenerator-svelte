import { describe, it, expect } from 'vitest';
import { cueGeneratorFactory } from './cue-generator';
import { Formatter } from './formatter';
import { Parser } from './parser';

describe('cueFactory', () => {
  it('factory instantiates a cue generator with the default parser and formatter', () => {
    const gnerator = cueGeneratorFactory();
    expect(gnerator.parser).toBeInstanceOf(Parser);
    expect(gnerator.formatter).toBeInstanceOf(Formatter);
  });
  it('cue generator should create a cue', () => {
    const generator = cueGeneratorFactory();
    const actual = generator.create({
      performer: 'Marilyn Manson',
      title: 'We Are Chaos',
      fileName: 'we-are-chaos.mp3',
      fileType: 'mp3',
      trackList: '01. Red Black and Blue',
      regionsList: '',
    });

    const expected = `PERFORMER "Marilyn Manson"
TITLE "We Are Chaos"
FILE "we-are-chaos.mp3" mp3
  TRACK 01 AUDIO
    PERFORMER "Marilyn Manson"
    TITLE "Red Black and Blue"
    INDEX 01 00:00:00
`;
    expect(actual).toEqual(expected);
  });
});

describe('CueGenerator.create', () => {
  const generator = cueGeneratorFactory();
  const make = (trackList: string, regionsList = '') =>
    generator.create({
      performer: 'Global',
      title: 'Album',
      fileName: 'album.mp3',
      fileType: 'MP3',
      trackList,
      regionsList,
    });

  it('returns an empty string when performer, title, file name and track list are all empty', () => {
    const actual = generator.create({
      performer: '',
      title: '',
      fileName: '',
      fileType: 'MP3',
      trackList: '',
      regionsList: '01:00:00',
    });
    expect(actual).toBe('');
  });

  it.each([
    ['performer', { performer: 'P', title: '', fileName: '', trackList: '' }],
    ['title', { performer: '', title: 'T', fileName: '', trackList: '' }],
    ['file name', { performer: '', title: '', fileName: 'f.mp3', trackList: '' }],
    ['track list', { performer: '', title: '', fileName: '', trackList: 'Song' }],
  ])('creates a cue when only the %s is given', (_, props) => {
    expect(generator.create({ ...props, fileType: 'MP3', regionsList: '' })).not.toBe('');
  });

  it('takes a time at the end of the line after the separator (C1.1)', () => {
    expect(make('Wolfbrigade - Living In Vain 3:30')).toContain(`  TRACK 01 AUDIO
    PERFORMER "Wolfbrigade"
    TITLE "Living In Vain"
    INDEX 00 00:00:00
    INDEX 01 03:30:00
`);
  });

  it('takes the part after the separator as the time when it is only a time (C1.2)', () => {
    expect(make('Big Sleep - 07:21')).toContain(`  TRACK 01 AUDIO
    PERFORMER "Global"
    TITLE "Big Sleep"
    INDEX 00 00:00:00
    INDEX 01 07:21:00
`);
  });

  it.each(['Song Of India (4:38)', 'Song Of India [4:38]'])(
    'removes a bracketed time at the end together with its brackets (C1.3): %s',
    (line) => {
      const cue = make(line);
      expect(cue).toContain('    TITLE "Song Of India"\n');
      expect(cue).toContain('    INDEX 01 04:38:00\n');
      expect(cue).not.toMatch(/\(\)|\[\]/);
    }
  );

  it('splits performer and title on an en dash (C1.4)', () => {
    expect(make('Artist – Song')).toContain('    PERFORMER "Artist"\n    TITLE "Song"\n');
  });

  it.each([
    ['1. Song', 'Song'],
    ['1) Song', 'Song'],
    ['12. Song', 'Song'],
    ['1.  Oneiroscope  00:00', 'Oneiroscope'],
  ])('strips leading numbering (C1.5): %s', (line, title) => {
    expect(make(line)).toContain(`    TITLE "${title}"\n`);
  });

  it('numbers tracks from 10 on without a leading zero', () => {
    const lines = Array.from({ length: 10 }, (_, i) => `Song ${i + 1}`).join('\n');
    const cue = make(lines);
    expect(cue).toContain('  TRACK 09 AUDIO\n');
    expect(cue).toContain('  TRACK 10 AUDIO\n');
  });

  it('lets the Timings box override the times of the track list', () => {
    const cue = make('Song One 1:00\nSong Two 2:00', '00:00:00\n05:00:00');
    expect(cue).toContain('    INDEX 01 00:00:00\n');
    expect(cue).toContain('    INDEX 01 05:00:00\n');
    expect(cue).not.toContain('02:00:00');
  });
});

describe('CueGenerator.createWithDiagnostics', () => {
  const generator = cueGeneratorFactory();
  const props = (trackList: string, regionsList = '') => ({
    performer: 'Global',
    title: 'Album',
    fileName: 'album.mp3',
    fileType: 'MP3',
    trackList,
    regionsList,
  });
  const indexes = (cue: string) => cue.match(/INDEX 01 \S+/g)?.map((line) => line.slice('INDEX 01 '.length));

  it('returns no cue and empty diagnostics when performer, title, file name and track list are empty', () => {
    const actual = generator.createWithDiagnostics({
      ...props('', '01:00:00'),
      performer: '',
      title: '',
      fileName: '',
    });
    expect(actual).toStrictEqual({
      cue: '',
      diagnostics: { timingWarning: 'none', durationsConverted: false, timingsSource: 'none' },
      tracks: [],
    });
  });

  it('create() returns the cue of createWithDiagnostics()', () => {
    const input = props('A 4:11\nB 4:03\nC 3:32');
    expect(generator.create(input)).toBe(generator.createWithDiagnostics(input).cue);
  });

  describe('track lengths are converted to start times', () => {
    it('rule (a): pasted lengths that go backwards (C2.1)', () => {
      const { cue, diagnostics } = generator.createWithDiagnostics(props('A 4:11\nB 4:03\nC 3:32\nD 3:58'));
      expect(indexes(cue)).toStrictEqual(['00:00:00', '04:11:00', '08:14:00', '11:46:00']);
      expect(cue).not.toContain('INDEX 00');
      expect(cue).toContain('    TITLE "A"\n');
      expect(diagnostics).toStrictEqual({
        timingWarning: 'none',
        durationsConverted: true,
        timingsSource: 'tracklist',
      });
    });

    it.each([
      ['first', 'A 15:00\nB 4:03\nC 3:32', ['00:00:00', '15:00:00', '19:03:00']],
      ['in the middle', 'A 4:11\nB 15:03\nC 3:32', ['00:00:00', '04:11:00', '19:14:00']],
      ['last', 'A 4:11\nB 3:32\nC 15:03', ['00:00:00', '04:11:00', '07:43:00']],
      ['over an hour', 'A 5:00\nB 1:04:10\nC 4:30\nD 3:00', ['00:00:00', '05:00:00', '69:10:00', '73:40:00']],
    ])('rule (a): lengths with a track of 15:00 or more, %s', (_, trackList, times) => {
      const { cue, diagnostics } = generator.createWithDiagnostics(props(trackList));
      expect(indexes(cue)).toStrictEqual(times);
      expect(diagnostics).toStrictEqual({
        timingWarning: 'none',
        durationsConverted: true,
        timingsSource: 'tracklist',
      });
    });

    it('rule (b): a bracketed time at the end of every line, even when increasing (C2.2)', () => {
      const { cue, diagnostics } = generator.createWithDiagnostics(props('Artist - A (4:38)\nB [5:10]\nC (6:00)'));
      expect(indexes(cue)).toStrictEqual(['00:00:00', '04:38:00', '09:48:00']);
      expect(cue).toContain('    PERFORMER "Artist"\n    TITLE "A"\n');
      expect(diagnostics).toStrictEqual({
        timingWarning: 'none',
        durationsConverted: true,
        timingsSource: 'tracklist',
      });
    });
  });

  describe('nothing is converted otherwise (C2.3)', () => {
    it.each([
      ['an increasing list without brackets', 'A 4:11\nB 5:03\nC 7:32', ['04:11:00', '05:03:00', '07:32:00'], 'none'],
      ['a list where a line has no time', 'A 4:11\nB\nC 3:32', ['04:11:00', '00:00:00', '03:32:00'], 'partial'],
      [
        'a list that resets to 0:00 (multi-disc)',
        '0:00 A\n4:00 B\n0:00 C\n3:00 D',
        ['00:00:00', '04:00:00', '00:00:00', '03:00:00'],
        'partial',
      ],
      [
        'start times past 15:00 with one typo',
        '0:30 A\n4:10 B\n8:20 C\n12:05 D\n16:40 E\n2:15 F\n24:30 G',
        ['00:30:00', '04:10:00', '08:20:00', '12:05:00', '16:40:00', '02:15:00', '24:30:00'],
        'backwards',
      ],
      [
        'start times past 15:00 that start over (multi-disc)',
        '3:00 A\n9:00 B\n14:00 C\n19:00 D\n2:00 E\n8:00 F\n16:00 G',
        ['03:00:00', '09:00:00', '14:00:00', '19:00:00', '02:00:00', '08:00:00', '16:00:00'],
        'backwards',
      ],
      [
        'five start times past 15:00 with one typo',
        '4:10 A\n8:20 B\n16:40 C\n2:15 D\n24:30 E',
        ['04:10:00', '08:20:00', '16:40:00', '02:15:00', '24:30:00'],
        'backwards',
      ],
      [
        'start times past 15:00 of three discs of three tracks',
        '3:00 A\n9:00 B\n16:00 C\n3:10 D\n9:20 E\n16:30 F\n2:50 G\n8:40 H\n15:20 I',
        ['03:00:00', '09:00:00', '16:00:00', '03:10:00', '09:20:00', '16:30:00', '02:50:00', '08:40:00', '15:20:00'],
        'backwards',
      ],
      [
        'a list where most values are 15:00 or more',
        'A 16:00\nB 3:00\nC 17:00\nD 4:00\nE 18:00',
        ['16:00:00', '03:00:00', '17:00:00', '04:00:00', '18:00:00'],
        'backwards',
      ],
      ['a single bracketed line', 'A (4:38)', ['04:38:00'], 'none'],
      [
        'bracketed start times from 0:00',
        'A - Song [00:00]\nB - Song [04:12]\nC - Song [08:55]',
        ['00:00:00', '04:12:00', '08:55:00'],
        'none',
      ],
      [
        'bracketed start times from 0:00:00',
        'A [0:00:00]\nB [0:45:10]\nC [1:30:00]',
        ['00:00:00', '45:10:00', '90:00:00'],
        'none',
      ],
      [
        'start times followed by bracketed lengths',
        'Track 1 00:00 Song (4:38)\nTrack 2 4:38 Song (3:10)',
        ['00:00:00', '04:38:00'],
        'none',
      ],
      [
        'start times after the separator followed by bracketed lengths',
        '01 – 00:30 A – Song (4:38)\n02 – 05:08 B – Song (3:10)',
        ['00:30:00', '05:08:00'],
        'none',
      ],
    ])('%s', (_, trackList, times, warning) => {
      const input = props(trackList);
      const { cue, diagnostics } = generator.createWithDiagnostics(input);
      expect(indexes(cue)).toStrictEqual(times);
      expect(diagnostics).toStrictEqual({
        timingWarning: warning,
        durationsConverted: false,
        timingsSource: 'tracklist',
      });
    });

    it.each([
      ['lengths', 'A 4:11\nB 4:03\nC 3:32'],
      ['lengths with a track of 15:00 or more', 'A 4:11\nB 15:03\nC 3:32'],
      ['bracketed lengths', 'A (4:11)\nB (4:03)\nC (3:32)'],
    ])('%s when the Timings box has entries', (_, trackList) => {
      const { cue, diagnostics } = generator.createWithDiagnostics(props(trackList, '00:00:00\n05:00:00\n09:00:00'));
      expect(indexes(cue)).toStrictEqual(['00:00:00', '05:00:00', '09:00:00']);
      expect(diagnostics).toStrictEqual({
        timingWarning: 'none',
        durationsConverted: false,
        timingsSource: 'timingsBox',
      });
    });
  });

  describe('a filled Timings box that yields no entries', () => {
    const lengths = 'A - One 3:30\nB - Two 4:10\nC - Three 2:05';

    it.each([
      ['a blank first line', '\n00:00:00\n03:30:00\n07:40:00'],
      ['a header line', 'Name\tStart\n00:00:00\n03:30:00\n07:40:00'],
    ])('still stops the conversion: %s', (_, regionsList) => {
      const { cue, diagnostics } = generator.createWithDiagnostics(props(lengths, regionsList));
      expect(indexes(cue)).toStrictEqual(['03:30:00', '04:10:00', '02:05:00']);
      expect(diagnostics).toStrictEqual({
        timingWarning: 'backwards',
        durationsConverted: false,
        timingsSource: 'tracklist',
      });
    });

    it('a box with only whitespace counts as empty', () => {
      const { cue, diagnostics } = generator.createWithDiagnostics(props(lengths, ' \n\t\n'));
      expect(indexes(cue)).toStrictEqual(['00:00:00', '03:30:00', '07:40:00']);
      expect(diagnostics.durationsConverted).toBe(true);
    });
  });

  describe('diagnostics (C2.5)', () => {
    it.each([
      ['none: no times anywhere', 'A\nB\nC', '', 'missing', 'none'],
      ['none: a single track without a time', 'A', '', 'none', 'none'],
      ['tracklist: one line with a time', 'A\nB 3:00', '', 'none', 'tracklist'],
      ['tracklist: a line at 0:00 counts as a time', '0:00 A\nB', '', 'missing', 'tracklist'],
      ['tracklist: backwards start times', '0:00 A\n5:00 B\n3:00 C', '', 'backwards', 'tracklist'],
      ['tracklist: increasing start times', '0:00 A\n5:00 B\n9:00 C', '', 'none', 'tracklist'],
      ['timingsBox: overrides every track', 'A\nB', '00:00:00\n05:00:00', 'none', 'timingsBox'],
      ['timingsBox: fewer entries than tracks', 'A\nB\nC', '00:00:00\n05:00:00', 'partial', 'timingsBox'],
      ['timingsBox: all entries at 0', '0:00 A\n3:00 B', '00:00:00\n00:00:00', 'missing', 'timingsBox'],
      ['timingsBox: backwards entries', 'A\nB', '05:00:00\n03:00:00', 'backwards', 'timingsBox'],
    ])('%s', (_, trackList, regionsList, timingWarning, timingsSource) => {
      const { diagnostics } = generator.createWithDiagnostics(props(trackList, regionsList));
      expect(diagnostics).toStrictEqual({ timingWarning, durationsConverted: false, timingsSource });
    });
  });
});

describe('CueGenerator.createWithDiagnostics tracks', () => {
  const generator = cueGeneratorFactory();
  const make = (trackList: string, regionsList = '', performer = 'Global') =>
    generator.createWithDiagnostics({
      performer,
      title: 'Album',
      fileName: 'album.mp3',
      fileType: 'MP3',
      trackList,
      regionsList,
    });
  // the lines of each track's block, and its tracklist line, as the map gives them
  const blocks = (trackList: string, regionsList = '', performer = 'Global') => {
    const { cue, tracks } = make(trackList, regionsList, performer);
    const cueLines = cue.split('\n');
    const sourceLines = trackList.split('\n');
    return tracks.map(({ sourceLine, cueStartLine, cueEndLine }) => ({
      source: sourceLines[sourceLine],
      block: cueLines.slice(cueStartLine, cueEndLine + 1),
    }));
  };

  it('is empty when the track list is empty', () => {
    expect(make('').tracks).toStrictEqual([]);
    expect(make('', '00:00:00\n03:00:00').tracks).toStrictEqual([]);
    expect(make(' \n\n').tracks).toStrictEqual([]);
  });

  it('maps each track to its tracklist line, blank lines counted, and its TRACK block', () => {
    const trackList = '\n0:00 A - One\n\n   \n3:00 B - Two\r\n\n7:15 Three\n';
    expect(make(trackList).tracks).toStrictEqual([
      { track: 1, time: '00:00:00', sourceLine: 1, cueStartLine: 3, cueEndLine: 6 },
      { track: 2, time: '03:00:00', sourceLine: 4, cueStartLine: 7, cueEndLine: 10 },
      { track: 3, time: '07:15:00', sourceLine: 6, cueStartLine: 11, cueEndLine: 14 },
    ]);
    expect(blocks(trackList)).toStrictEqual([
      {
        source: '0:00 A - One',
        block: ['  TRACK 01 AUDIO', '    PERFORMER "A"', '    TITLE "One"', '    INDEX 01 00:00:00'],
      },
      {
        source: '3:00 B - Two\r',
        block: ['  TRACK 02 AUDIO', '    PERFORMER "B"', '    TITLE "Two"', '    INDEX 01 03:00:00'],
      },
      {
        source: '7:15 Three',
        block: ['  TRACK 03 AUDIO', '    PERFORMER "Global"', '    TITLE "Three"', '    INDEX 01 07:15:00'],
      },
    ]);
  });

  it('counts the INDEX 00 line of a first track that does not start at 0', () => {
    expect(make('2:00 A\n5:00 B').tracks).toStrictEqual([
      { track: 1, time: '02:00:00', sourceLine: 0, cueStartLine: 3, cueEndLine: 7 },
      { track: 2, time: '05:00:00', sourceLine: 1, cueStartLine: 8, cueEndLine: 11 },
    ]);
    expect(blocks('2:00 A\n5:00 B')[0].block).toStrictEqual([
      '  TRACK 01 AUDIO',
      '    PERFORMER "Global"',
      '    TITLE "A"',
      '    INDEX 00 00:00:00',
      '    INDEX 01 02:00:00',
    ]);
  });

  it('gives the time the Timings box writes, not the one in the tracklist', () => {
    const { cue, tracks } = make('0:00 A\n\n1:00 B\n2:00 C', '00:00:00\n05:00:00\n09:30:00');
    expect(tracks.map(({ time, sourceLine }) => [time, sourceLine])).toStrictEqual([
      ['00:00:00', 0],
      ['05:00:00', 2],
      ['09:30:00', 3],
    ]);
    expect(cue).toContain('INDEX 01 09:30:00');
  });

  it('keeps the tracklist time of a track the Timings box has no entry for', () => {
    expect(make('A\nB\n4:00 C', '00:00:00\n05:00:00').tracks.map(({ time }) => time)).toStrictEqual([
      '00:00:00',
      '05:00:00',
      '04:00:00',
    ]);
  });

  it('gives the start times that converted track lengths become', () => {
    const { diagnostics, tracks } = make('A 4:11\n\nB 4:03\nC 3:32');
    expect(diagnostics.durationsConverted).toBe(true);
    expect(tracks.map(({ time, sourceLine }) => [time, sourceLine])).toStrictEqual([
      ['00:00:00', 0],
      ['04:11:00', 2],
      ['08:14:00', 3],
    ]);
  });

  it('numbers tracks past 9 as the TRACK line does', () => {
    const trackList = Array.from({ length: 11 }, (_, i) => `Song ${i + 1}`).join('\n\n');
    const { tracks } = make(trackList);
    expect(tracks[10]).toStrictEqual({ track: 11, time: '00:00:00', sourceLine: 20, cueStartLine: 43, cueEndLine: 46 });
    expect(blocks(trackList)[10].block[0]).toBe('  TRACK 11 AUDIO');
  });

  it('stays on the right lines when the global performer carries a newline', () => {
    // the header and every track without its own performer write it with its newline
    const performer = 'Two\nLines';
    expect(make('A\nB', '', performer).tracks).toStrictEqual([
      { track: 1, time: '00:00:00', sourceLine: 0, cueStartLine: 4, cueEndLine: 8 },
      { track: 2, time: '00:00:00', sourceLine: 1, cueStartLine: 9, cueEndLine: 13 },
    ]);
    expect(blocks('A\nB', '', performer)[1].block).toStrictEqual([
      '  TRACK 02 AUDIO',
      '    PERFORMER "Two',
      'Lines"',
      '    TITLE "B"',
      '    INDEX 01 00:00:00',
    ]);
  });
});
