import { describe, test, expect } from 'vitest';
import { timeEntryToString } from './formatter';
import { Parser, ParserHelper } from './parser';

const parserHelper = new ParserHelper();
const parser = new Parser(parserHelper);

describe('Parser', () => {
  test('parseTitle', () => {
    const value = ' Russia Goes Clubbing 249 (2013-07-17) (Live @ Zouk, Singapore) ';
    const actual = parser.parseTitle(value);
    const expected = 'Russia Goes Clubbing 249 (2013-07-17) (Live @ Zouk, Singapore)';
    expect(actual).toBe(expected);
  });
  test('parsePerformer', () => {
    const value = ' Bobina ';
    const actual = parser.parsePerformer(value);
    const expected = 'Bobina';
    expect(actual).toBe(expected);
  });
  test('parseFileName', () => {
    const value = ' Bobina - Russia Goes Clubbing #249 [Live @ Zouk, Singapore].mp3 ';
    const actual = parser.parseFileName(value);
    const expected = 'Bobina - Russia Goes Clubbing #249 [Live @ Zouk, Singapore].mp3';
    expect(actual).toBe(expected);
  });
  test('parseTracklist_1', () => {
    const value =
      '\
    02:41 Bobina - Miami "Echoes"';
    const actual = parser.parseTrackList(value);
    const expected = [
      {
        performer: 'Bobina',
        time: '02:41:00',
        title: "Miami 'Echoes'",
        track: 1,
      },
    ];
    expect(actual).toStrictEqual(expected);
  });
  test('parseTracklist_2', () => {
    const value =
      '\
02:41 Miami "Echoes"';
    const actual = parser.parseTrackList(value);
    const expected = [
      {
        performer: '',
        time: '02:41:00',
        title: "Miami 'Echoes'",
        track: 1,
      },
    ];
    expect(actual).toStrictEqual(expected);
  });
  test('parseRegionsList', () => {
    const regionsList: { [key: string]: string } = {
      ' Marker 06      01:10:38:52': '70:38:52',
      ' 22                     02:01:50.04': '121:50:04',
      ' 22                     02:01:50,04': '121:50:04',
      ' 5541.293333    7143.640000     19': '92:21:21',
      ' 50:10:01 \n': '50:10:01',
      '01 120:10.01 (Split)': '120:10:01',
      'Marker 02 0:09.623': '00:09:46',
    };

    Object.keys(regionsList).forEach((key: string) => {
      const actual = parser.parseTimings(key);
      const expected = regionsList[key];
      expect(timeEntryToString(actual[0])).toBe(expected);
    });
  });
});

describe('ParserHelper', () => {
  test('splitTitlePerformer', () => {
    const value = "02:41 Dinka - Elements (EDX's 5un5hine Remix)";
    const actual = parserHelper.splitTitlePerformer(value);
    const expected = {
      performer: '02:41 Dinka',
      title: "Elements (EDX's 5un5hine Remix)",
    };
    expect(actual).toStrictEqual(expected);
  });
  test('splitTitlePerformerTitleOnly', () => {
    const value = "02:41 Dinka  Elements (EDX's 5un5hine Remix)";
    const actual = parserHelper.splitTitlePerformer(value);
    const expected = {
      performer: '',
      title: "02:41 Dinka  Elements (EDX's 5un5hine Remix)",
    };
    expect(actual).toStrictEqual(expected);
  });
  test('removeDoubleQuotes', () => {
    const value = 'Elements (EDX "5un5hine" Remix)';
    const actual = parserHelper.removeDoubleQuotes(value);
    const expected = 'Elements (EDX 5un5hine Remix)';
    expect(actual).toBe(expected);
  });
  test('replaceDoubleQuotes', () => {
    const value = 'Elements (EDX "5un5hine" Remix)';
    const actual = parserHelper.replaceDoubleQuotes(value);
    const expected = "Elements (EDX '5un5hine' Remix)";
    expect(actual).toBe(expected);
  });
  test('separateTime', () => {
    const timePerformers: { [key: string]: { time: string; residue: string } } = {
      '[08:45] 03. 8 Ball': {
        time: '08:45',
        residue: '[] 03. 8 Ball',
      },
      '01.[18:02] Giuseppe': {
        time: '18:02',
        residue: '01.[] Giuseppe',
      },
      '10:57 02. Space Manoeuvres': {
        time: '10:57',
        residue: '02. Space Manoeuvres',
      },
      ' CJ Bolland ': {
        time: '',
        residue: 'CJ Bolland',
      },
      '04 Mr. Fluff': {
        time: '',
        residue: '04 Mr. Fluff',
      },
      '9999:53 T.O.M': {
        time: '9999:53',
        residue: 'T.O.M',
      },
      '999:02:28 Mossy': {
        time: '999:02:28',
        residue: 'Mossy',
      },
      '2:28 NO LEADING ZERO': {
        time: '2:28',
        residue: 'NO LEADING ZERO',
      },
      'School 1:42': {
        time: '1:42',
        residue: 'School',
      },
    };
    Object.keys(timePerformers).forEach((key) => {
      const actual = parserHelper.separateTime(key);
      const actualTime = actual.time;
      const actualPerformer = actual.residue;

      const expectedTime = timePerformers[key].time;
      const expectedPerformer = timePerformers[key].residue;

      expect(actualTime).toBe(expectedTime);
      expect(actualPerformer).toBe(expectedPerformer);
    });
  });
  test('cleanOffTime', () => {
    const performers: { [key: string]: string } = {
      '] Giuseppe': 'Giuseppe',
      '02. Space Manoeuvres': 'Space Manoeuvres',
      // a bare number only with bareNumbering, below
      '04 Mr. Fluff': '04 Mr. Fluff',
      '01 — Artist': '— Artist',
      'CJ Bolland': 'CJ Bolland',
      '08) CJ Bolland': 'CJ Bolland',
      '] 03. 8 Ball': '8 Ball',
    };
    Object.keys(performers).forEach((key) => {
      const actual = parserHelper.cleanOffTime(key);
      const expected = performers[key];
      expect(actual).toBe(expected);
    });
    expect(parserHelper.cleanOffTime('04 Mr. Fluff', true)).toBe('Mr. Fluff');
    expect(parserHelper.cleanOffTime('] 4 Mr. Fluff', true)).toBe('Mr. Fluff');
    expect(parserHelper.cleanOffTime('01. 50 Cent', true)).toBe('50 Cent');
    // nothing left after the number, or no match at all (`.` stops at a carriage return): the value is kept as is
    expect(parserHelper.cleanOffTime('02. ')).toBe('02. ');
    expect(parserHelper.cleanOffTime('03. CJ\rBolland')).toBe('03. CJ\rBolland');
  });
  test('castTime', () => {
    const times: { [key: string]: string } = {
      // h:m:s|m:s -> m:s:f
      '999:02:28': '59942:28:00',
      '9999:53': '9999:53:00',
      '3:28': '03:28:00',
      '1:02:28': '62:28:00',
      '56:63': '56:63:00',
      '246:10': '246:10:00',
      '': '00:00:00',
      '00:05:12': '05:12:00',
    };

    Object.keys(times).forEach(function (key) {
      const actual = parserHelper.castTime(key);
      const expected = times[key];
      expect(actual).toBe(expected);
    });
  });
});

describe('Parser.parseTrackList characterization (behaviour kept as is)', () => {
  const cases: Array<[string, { performer: string; title: string; time: string }]> = [
    ['10:57 02. Space Manoeuvres', { performer: '', title: 'Space Manoeuvres', time: '10:57:00' }],
    // a zero-padded bare number is the track number even on a line of its own: see 'a bare leading number'
    ['04 Mr. Fluff', { performer: '', title: 'Mr. Fluff', time: '00:00:00' }],
    ['9999:53 T.O.M', { performer: '', title: 'T.O.M', time: '9999:53:00' }],
    ['999:02:28 Mossy', { performer: '', title: 'Mossy', time: '59942:28:00' }],
    ['School 1:42', { performer: '', title: 'School', time: '01:42:00' }],
    ['01. Artist - Title', { performer: 'Artist', title: 'Title', time: '00:00:00' }],
    ['02:41 Bobina - Miami 3:30', { performer: 'Bobina', title: 'Miami 3:30', time: '02:41:00' }],
    ['Artist 3:30 - Title', { performer: 'Artist', title: 'Title', time: '03:30:00' }],
    ['Artist - Title 9:30 Remix', { performer: 'Artist', title: 'Title 9:30 Remix', time: '00:00:00' }],
    ['0:00 Intro', { performer: '', title: 'Intro', time: '00:00:00' }],
    ['Artist — Title', { performer: 'Artist', title: 'Title', time: '00:00:00' }],
    ['Artist - Title - Remix', { performer: 'Artist', title: 'Title Remix', time: '00:00:00' }],
  ];
  test.each(cases)('%s', (line, expected) => {
    const [actual] = parser.parseTrackList(line);
    expect(actual).toStrictEqual({ track: 1, ...expected });
  });

  test('skips blank lines without counting them as tracks', () => {
    const actual = parser.parseTrackList('00:00 One\n\n   \n03:00 Two\n');
    expect(actual.map(({ track, title }) => [track, title])).toStrictEqual([
      [1, 'One'],
      [2, 'Two'],
    ]);
  });
});

describe('Parser.parseTrackList time at the end of the line', () => {
  const cases: Array<[string, { performer: string; title: string; time: string }]> = [
    ['Wolfbrigade - Living In Vain 3:30', { performer: 'Wolfbrigade', title: 'Living In Vain', time: '03:30:00' }],
    ['Artist - Title 1:02:03', { performer: 'Artist', title: 'Title', time: '62:03:00' }],
    ['Big Sleep - 07:21', { performer: '', title: 'Big Sleep', time: '07:21:00' }],
    ['Artist - Title - 07:21', { performer: 'Artist', title: 'Title', time: '07:21:00' }],
    ['Song Of India (4:38)', { performer: '', title: 'Song Of India', time: '04:38:00' }],
    ['Song [4:38]', { performer: '', title: 'Song', time: '04:38:00' }],
    ['Artist - Song (Original Mix) (1:04:38)', { performer: 'Artist', title: 'Song (Original Mix)', time: '64:38:00' }],
    ['Song(4:38)', { performer: '', title: 'Song', time: '04:38:00' }],
    ['1.  Oneiroscope  00:00', { performer: '', title: 'Oneiroscope', time: '00:00:00' }],
  ];
  test.each(cases)('%s', (line, expected) => {
    const [actual] = parser.parseTrackList(line);
    expect(actual).toStrictEqual({ track: 1, ...expected });
  });

  test('a time that is not at the end and not at the start stays in the title when there is a separator', () => {
    const [actual] = parser.parseTrackList('Artist - Title 9:30 Remix');
    expect(actual.time).toBe('00:00:00');
  });
});

// origin/main read the start time from these lines; a time at the end must not take its place
describe('Parser.parseTrackList an earlier time wins over a time at the end of the line', () => {
  const cases: Array<[string, { performer: string; title: string; time: string }]> = [
    ['Intro 0:00 - 4:38', { performer: '', title: 'Intro', time: '00:00:00' }],
    ['Song Two 4:38 - 9:10', { performer: '', title: 'Song Two', time: '04:38:00' }],
    ['Song Three 9:10 - 13:02', { performer: '', title: 'Song Three', time: '09:10:00' }],
    ['Artist - Song 0:00 - 4:38', { performer: 'Artist', title: 'Song', time: '00:00:00' }],
    ['- 00:00 Song (4:38)', { performer: '', title: '- Song', time: '00:00:00' }],
    ['#1 00:00 Song 4:38', { performer: '', title: '#1 Song', time: '00:00:00' }],
    ['Track 1 00:00 Song (4:38)', { performer: '', title: 'Track 1 Song', time: '00:00:00' }],
    ['Track 2 4:38 Song [3:10]', { performer: '', title: 'Track 2 Song', time: '04:38:00' }],
    ['Artist 3:30 - Title 4:00', { performer: 'Artist', title: 'Title', time: '03:30:00' }],
  ];
  test.each(cases)('%s', (line, expected) => {
    const [actual] = parser.parseTrackList(line);
    expect(actual).toStrictEqual({ track: 1, ...expected });
  });

  test('a list of time ranges starts every track at the first time of its range', () => {
    const actual = parser.parseTrackList('Intro 0:00 - 4:38\nSong Two 4:38 - 9:10\nSong Three 9:10 - 13:02');
    expect(actual.map(({ title, time }) => [title, time])).toStrictEqual([
      ['Intro', '00:00:00'],
      ['Song Two', '04:38:00'],
      ['Song Three', '09:10:00'],
    ]);
  });

  test('a time inside the title after the separator does not count as an earlier time', () => {
    const [actual] = parser.parseTrackList('Artist - Title 9:30 Remix 3:30');
    expect(actual).toStrictEqual({ track: 1, performer: 'Artist', title: 'Title 9:30 Remix', time: '03:30:00' });
  });
});

describe('Parser.parseTrackList brackets around a leading time', () => {
  const cases: Array<[string, { performer: string; title: string; time: string }]> = [
    ['01. [00:00] Song', { performer: '', title: 'Song', time: '00:00:00' }],
    ['01. [18:02] Artist - Title', { performer: 'Artist', title: 'Title', time: '18:02:00' }],
    ['01. (00:00) Artist - Title', { performer: 'Artist', title: 'Title', time: '00:00:00' }],
    ['[08:45] 03. 8 Ball', { performer: '', title: '8 Ball', time: '08:45:00' }],
    ['01.[18:02] Giuseppe', { performer: '', title: 'Giuseppe', time: '18:02:00' }],
    ['[05:00] Artist - Title', { performer: 'Artist', title: 'Title', time: '05:00:00' }],
    ['(05:00) Artist - Title', { performer: 'Artist', title: 'Title', time: '05:00:00' }],
  ];
  test.each(cases)('%s', (line, expected) => {
    const [actual] = parser.parseTrackList(line);
    expect(actual).toStrictEqual({ track: 1, ...expected });
  });
});

describe('Parser.parseTrackList separators', () => {
  const cases: Array<[string, { performer: string; title: string }]> = [
    ['Artist – Song', { performer: 'Artist', title: 'Song' }], // en dash
    ['Artist ― Song', { performer: 'Artist', title: 'Song' }], // horizontal bar
    // a hyphen wins wherever it is in the line, then an em dash, an en dash, a horizontal bar (origin/main tried hyphen, then em dash)
    ['Artist – Song - Remix', { performer: 'Artist – Song', title: 'Remix' }],
    ['Artist — Song - Remix', { performer: 'Artist — Song', title: 'Remix' }],
    ['Artist - Song – Remix', { performer: 'Artist', title: 'Song – Remix' }],
    ['Artist ― Song — Remix', { performer: 'Artist ― Song', title: 'Remix' }],
    ['Artist ― Song – Remix', { performer: 'Artist ― Song', title: 'Remix' }],
  ];
  test.each(cases)('%s', (line, expected) => {
    const [actual] = parser.parseTrackList(line);
    expect(actual).toStrictEqual({ track: 1, time: '00:00:00', ...expected });
  });

  // origin/main read 05:00 from these lines: a dash before the hyphen must not pull the start time into the title
  const startTimeBeforeHyphen: Array<[string, { performer: string; title: string; time: string }]> = [
    ['01 — 05:00 Artist - Title', { performer: '— Artist', title: 'Title', time: '05:00:00' }],
    ['Side A — 05:00 Artist - Title', { performer: 'Side A — Artist', title: 'Title', time: '05:00:00' }],
    ['#1 — 05:00 Artist - Title', { performer: '#1 — Artist', title: 'Title', time: '05:00:00' }],
    ['01 ― 05:00 Artist - Title', { performer: '― Artist', title: 'Title', time: '05:00:00' }],
    ['Artist — Title 05:00 - Remix', { performer: 'Artist — Title', title: 'Remix', time: '05:00:00' }],
  ];
  test.each(startTimeBeforeHyphen)('%s', (line, expected) => {
    const [actual] = parser.parseTrackList(line);
    expect(actual).toStrictEqual({ track: 1, ...expected });
  });
});

// origin/main never split at an en dash or a horizontal bar, so it found these start times anywhere in the line
describe('Parser.parseTrackList a start time right after the separator', () => {
  const lists: Array<[string, string]> = [
    ['en dash', '01 – 00:00 Artist A – Title A\n02 – 04:30 Artist B – Title B\n03 – 09:10 Artist C – Title C'],
    ['horizontal bar', '01 ― 00:00 Artist A ― Title A\n02 ― 04:30 Artist B ― Title B\n03 ― 09:10 Artist C ― Title C'],
    ['hyphen', '01 - 00:00 Artist A - Title A\n02 - 04:30 Artist B - Title B\n03 - 09:10 Artist C - Title C'],
    ['em dash', '01 — 00:00 Artist A — Title A\n02 — 04:30 Artist B — Title B\n03 — 09:10 Artist C — Title C'],
  ];
  test.each(lists)('a numbered list split at the %s starts every track at its time', (_, value) => {
    const actual = parser.parseTracks(value);
    expect(actual.map(({ performer, title, time, hasTime }) => [performer, title, time, hasTime])).toStrictEqual([
      ['Artist A', 'Title A', '00:00:00', true],
      ['Artist B', 'Title B', '04:30:00', true],
      ['Artist C', 'Title C', '09:10:00', true],
    ]);
  });

  const cases: Array<[string, { performer: string; title: string; time: string }]> = [
    ['01 - 00:30 Artist - Title', { performer: 'Artist', title: 'Title', time: '00:30:00' }],
    ['1. – 00:30 Artist – Title', { performer: 'Artist', title: 'Title', time: '00:30:00' }],
    ['#2 – 04:30 Artist – Title', { performer: 'Artist', title: 'Title', time: '04:30:00' }],
    ['01 – [05:00] Artist – Title', { performer: 'Artist', title: 'Title', time: '05:00:00' }],
    ['01 – (05:00) Artist – Title', { performer: 'Artist', title: 'Title', time: '05:00:00' }],
    ['01 – 00:00 Artist 3:30 – Title', { performer: 'Artist 3:30', title: 'Title', time: '00:00:00' }],
    // nothing left to split: the global performer
    ['01 – 00:00 Title', { performer: '', title: 'Title', time: '00:00:00' }],
    // the start time wins over a time at the end of the line
    ['01 – 00:00 Artist – Title (4:38)', { performer: 'Artist', title: 'Title', time: '00:00:00' }],
    // not a track number in front: it stays the performer
    ['Artist – 3:30 Title', { performer: 'Artist', title: 'Title', time: '03:30:00' }],
    ['Side A – 00:00 Artist – Title', { performer: 'Side A', title: 'Artist Title', time: '00:00:00' }],
    // a time before the separator still comes first
    ['01 — 05:00 Artist - 06:00 Title', { performer: '— Artist', title: '06:00 Title', time: '05:00:00' }],
    // a time glued to a word, or one only opening a bracket, is no start time
    ['01 – 00:00Artist – Title', { performer: '01', title: '00:00Artist Title', time: '00:00:00' }],
    ['Artist – (12:30 Mix) Title', { performer: 'Artist', title: '(12:30 Mix) Title', time: '00:00:00' }],
  ];
  test.each(cases)('%s', (line, expected) => {
    const [actual] = parser.parseTrackList(line);
    expect(actual).toStrictEqual({ track: 1, ...expected });
  });
});

// origin/main read a time in brackets anywhere in a line it did not split, i.e. one with an en dash or a horizontal bar
describe('Parser.parseTrackList a time alone in brackets inside the title', () => {
  const cases: Array<[string, { performer: string; title: string; time: string }]> = [
    ['Artist – Title (05:00) [Label]', { performer: 'Artist', title: 'Title [Label]', time: '05:00:00' }],
    ['Artist – Title [05:00] (Remix)', { performer: 'Artist', title: 'Title (Remix)', time: '05:00:00' }],
    ['Artist ― Title (05:00) [Label]', { performer: 'Artist', title: 'Title [Label]', time: '05:00:00' }],
    ['Artist – Title (05:00) [Label] 4:38', { performer: 'Artist', title: 'Title [Label]', time: '05:00:00' }],
    // a time sharing its brackets with words is part of the title
    ['Artist – Title (12:30 Mix)', { performer: 'Artist', title: 'Title (12:30 Mix)', time: '00:00:00' }],
    // origin/main split these and never looked into the title: no time
    ['Artist - Title (05:00) [Label]', { performer: 'Artist', title: 'Title (05:00) [Label]', time: '00:00:00' }],
    ['Artist — Title [05:00] (Remix)', { performer: 'Artist', title: 'Title [05:00] (Remix)', time: '00:00:00' }],
  ];
  test.each(cases)('%s', (line, expected) => {
    const [actual] = parser.parseTrackList(line);
    expect(actual).toStrictEqual({ track: 1, ...expected });
  });
});

// a bare time inside the title is part of it ("Live At The 9:30 Club", "2:00 AM Mix"), whatever the separator
describe('Parser.parseTrackList a bare time inside the title', () => {
  const cases: Array<[string, { performer: string; title: string; time: string }]> = [
    ['Artist – Live At The 9:30 Club', { performer: 'Artist', title: 'Live At The 9:30 Club', time: '00:00:00' }],
    ['Artist – Title 2:00 AM Mix', { performer: 'Artist', title: 'Title 2:00 AM Mix', time: '00:00:00' }],
    ['Artist – Title 9:30 Remix', { performer: 'Artist', title: 'Title 9:30 Remix', time: '00:00:00' }],
    ['Artist ― Title 9:30 Remix', { performer: 'Artist', title: 'Title 9:30 Remix', time: '00:00:00' }],
    ['Artist – Title 1:02:30 Remix', { performer: 'Artist', title: 'Title 1:02:30 Remix', time: '00:00:00' }],
    ['Artist - Title 9:30 Remix', { performer: 'Artist', title: 'Title 9:30 Remix', time: '00:00:00' }],
    ['Artist — Title 9:30 Remix', { performer: 'Artist', title: 'Title 9:30 Remix', time: '00:00:00' }],
    // a time alone in brackets in the title, or at the end of the line, is still the start time
    ['Artist – Title 9:30 Remix (05:00)', { performer: 'Artist', title: 'Title 9:30 Remix', time: '05:00:00' }],
    [
      'Artist – Title (05:00) Remix 9:30 Edit',
      { performer: 'Artist', title: 'Title Remix 9:30 Edit', time: '05:00:00' },
    ],
    ['Artist – Title 9:30 Remix 4:38', { performer: 'Artist', title: 'Title 9:30 Remix', time: '04:38:00' }],
    // a time opening the title is read as the start time right after the separator, as on main and before it
    ['Jay-Z – 4:44 (Live)', { performer: 'Jay-Z', title: '(Live)', time: '04:44:00' }],
    // and a time that makes the whole title is a time at the end of the line, as on main and before it
    ['Artist – 4:44', { performer: '', title: 'Artist', time: '04:44:00' }],
  ];
  test.each(cases)('%s', (line, expected) => {
    const [actual] = parser.parseTrackList(line);
    expect(actual).toStrictEqual({ track: 1, ...expected });
  });
});

describe('Parser.parseTrackList leading numbering', () => {
  const cases: Array<[string, { performer: string; title: string; time: string }]> = [
    ['1. Song', { performer: '', title: 'Song', time: '00:00:00' }],
    ['1) Song', { performer: '', title: 'Song', time: '00:00:00' }],
    ['12. Song', { performer: '', title: 'Song', time: '00:00:00' }],
    ['123. Song 4:00', { performer: '', title: 'Song', time: '04:00:00' }],
    ['1. Artist - Song', { performer: 'Artist', title: 'Song', time: '00:00:00' }],
    ['1. Artist - Song 3:30', { performer: 'Artist', title: 'Song', time: '03:30:00' }],
    ['1.5 Song', { performer: '', title: '1.5 Song', time: '00:00:00' }],
    ['808 State - Pacific', { performer: '808 State', title: 'Pacific', time: '00:00:00' }],
    // numbering with punctuation goes whether or not the other lines are numbered
    ['01. Artist - Title', { performer: 'Artist', title: 'Title', time: '00:00:00' }],
    ['01) Artist - Title', { performer: 'Artist', title: 'Title', time: '00:00:00' }],
    ['01). Artist - Title', { performer: 'Artist', title: 'Title', time: '00:00:00' }],
    ['50. Cent - In Da Club', { performer: 'Cent', title: 'In Da Club', time: '00:00:00' }],
    ['2Pac - Changes', { performer: '2Pac', title: 'Changes', time: '00:00:00' }],
    ['Blink-182 - All The Small Things', { performer: 'Blink-182', title: 'All The Small Things', time: '00:00:00' }],
  ];
  test.each(cases)('%s', (line, expected) => {
    const [actual] = parser.parseTrackList(line);
    expect(actual).toStrictEqual({ track: 1, ...expected });
  });
});

// A zero-padded bare number ("01 ") always comes off its own line.
// A paste is a numbered tracklist when at least 75% of its lines, and at least 2, open with a bare number
// and at least 2/3 of those numbers are in sequence: 1 to 3 above the last one in sequence, or a restart at 0 or 1.
// Then one bare number comes off every line that has one; otherwise only zero-padded ones do ("50 Cent - In Da Club")
describe('Parser.parseTrackList a bare leading number', () => {
  const performersAndTitles = (value: string) =>
    parser.parseTrackList(value).map(({ performer, title }) => [performer, title]);
  const performers = (value: string) => parser.parseTrackList(value).map(({ performer }) => performer);
  const padded = (n: number) => String(n).padStart(2, '0');

  test('belongs to the performer on a line of its own', () => {
    expect(performersAndTitles('50 Cent - In Da Club')).toStrictEqual([['50 Cent', 'In Da Club']]);
  });

  test('belongs to the performer in a list where most lines have no number', () => {
    expect(performers('50 Cent - X\nEminem - Y\nDr. Dre - Z')).toStrictEqual(['50 Cent', 'Eminem', 'Dr. Dre']);
  });

  test('belongs to the performer when only 2 of 3 lines open with a number', () => {
    const value = '0:00 2 Unlimited - No Limit\n3:00 Eminem - Lose Yourself\n6:00 3 Doors Down - Kryptonite';
    expect(performers(value)).toStrictEqual(['2 Unlimited', 'Eminem', '3 Doors Down']);
  });

  // 3 of 4 lines open with a bare number, but 01, 50, 21 are not in sequence: only the zero-padded one comes off
  test('belongs to the performer when the numbers are not in sequence, next to a zero-padded line', () => {
    const value = '01 A - X\n50 Cent - Y\n21 Savage - Z\nEminem - W';
    expect(performers(value)).toStrictEqual(['A', '50 Cent', '21 Savage', 'Eminem']);
    expect(performers('01 A - X\n50 Cent - Y')).toStrictEqual(['A', '50 Cent']);
  });

  test('is taken off when zero-padded, even on a line of its own', () => {
    expect(performersAndTitles('01 Intro')).toStrictEqual([['', 'Intro']]);
    expect(performersAndTitles('01 Song')).toStrictEqual([['', 'Song']]);
  });

  test.each([
    ['on two lines', '01 Artist A - Title A\n02 Artist B - Title B', ['Artist A', 'Artist B']],
    ['with a gap', '01 A - X\n02 B - Y\n04 C - Z', ['A', 'B', 'C']],
  ])('is taken off a zero-padded list %s', (_, value, expected) => {
    expect(performers(value)).toStrictEqual(expected);
  });

  const letters = 'ABCDEFGHIJK'.split('');
  test.each([
    ['09 and 10', '09 A - X\n10 B - Y', ['A', 'B']],
    ['01 to 11', letters.map((letter, i) => `${padded(i + 1)} ${letter} - X`).join('\n'), letters],
    ['08 to 11', '08 A - X\n09 B - X\n10 C - X\n11 D - X', ['A', 'B', 'C', 'D']],
  ])('is taken off the 10+ numbers of a zero-padded list, %s', (_, value, expected) => {
    expect(performers(value)).toStrictEqual(expected);
  });

  test('is taken off the 10+ numbers of a zero-padded list of titles', () => {
    expect(performersAndTitles('09 A\n10 B')).toStrictEqual([
      ['', 'A'],
      ['', 'B'],
    ]);
  });

  test('is taken off a list that starts again (two discs)', () => {
    const disc1 = 'ABCDEFGHIJKL'.split('');
    const disc2 = 'MNOPQRSTUV'.split('');
    const value = [
      ...disc1.map((p, i) => `${padded(i + 1)} ${p} - X`),
      ...disc2.map((p, i) => `${padded(i + 1)} ${p} - X`),
    ];
    expect(performers(value.join('\n'))).toStrictEqual([...disc1, ...disc2]);
  });

  test('takes only one number off: the second belongs to the name', () => {
    expect(performersAndTitles('05 21 Savage - X\n06 B - Y')).toStrictEqual([
      ['21 Savage', 'X'],
      ['B', 'Y'],
    ]);
  });

  test('keeps "50 Cent" whole in a zero-padded list', () => {
    expect(performersAndTitles('01 A - X\n02 50 Cent - Y')).toStrictEqual([
      ['A', 'X'],
      ['50 Cent', 'Y'],
    ]);
  });

  // accepted: a line without a track number inside a numbered list is unusual, so its bare number is taken as one
  // 50 is out of sequence, but 3 of 4 numbers are in it, and 13 counts on from 11
  test('is taken off a stray unnumbered line in a numbered list too', () => {
    expect(performers('10 A - X\n11 B - Y\n50 Cent - Z\n13 D - W')).toStrictEqual(['A', 'B', 'Cent', 'D']);
    expect(performers('1 Giant Leap - X\n2 Unlimited - Y\n50 Cent - Z')).toStrictEqual([
      'Giant Leap',
      'Unlimited',
      'Cent',
    ]);
  });

  test.each([
    // 1, 2 in sequence, 6 not: 2 of 3
    ['jumping once', '1 A - X\n2 B - Y\n6 C - Z', ['A', 'B', 'C']],
    // the first 1 is not followed by a number above it; the second 1 starts the sequence: 2 of 3
    ['repeated', '1 A - X\n1 B - Y\n2 C - Z', ['A', 'B', 'C']],
  ])('is taken off when 2/3 of the numbers are in sequence: %s', (_, value, expected) => {
    expect(performers(value)).toStrictEqual(expected);
  });

  test.each([
    // none in sequence: only the zero-padded 09 comes off
    ['decreasing', '10 A - X\n09 B - Y', ['10 A', 'B']],
    ['decreasing, not padded', '3 A - X\n2 B - Y\n1 C - Z', ['3 A', '2 B', '1 C']],
    ['jumping', '50 Cent - In Da Club\n2 Unlimited - No Limit', ['50 Cent', '2 Unlimited']],
  ])('stays when the numbers are not in sequence: %s', (_, value, expected) => {
    expect(performers(value)).toStrictEqual(expected);
  });

  test('is taken off a zero-padded list stepping up by 3', () => {
    expect(performersAndTitles('01 A\n02 B\n05 C')).toStrictEqual([
      ['', 'A'],
      ['', 'B'],
      ['', 'C'],
    ]);
  });

  test.each([
    [
      'starting at 7',
      '7 Artist A - Title A\n8 Artist B - Title B\n9 Artist C - Title C',
      ['Artist A', 'Artist B', 'Artist C'],
    ],
    [
      'with a gap (disc 2)',
      '13 Artist A - Title A\n14 Artist B - Title B\n16 Artist C - Title C',
      ['Artist A', 'Artist B', 'Artist C'],
    ],
  ])('is taken off 3 increasing lines %s', (_, value, expected) => {
    expect(performers(value)).toStrictEqual(expected);
  });

  test('is taken off the lines of a consecutively numbered list, and only the track number', () => {
    const value = '1 Eminem - Lose Yourself\n2 Dr. Dre - Still D.R.E.\n3 50 Cent - In Da Club';
    expect(performersAndTitles(value)).toStrictEqual([
      ['Eminem', 'Lose Yourself'],
      ['Dr. Dre', 'Still D.R.E.'],
      ['50 Cent', 'In Da Club'],
    ]);
  });

  test.each([
    ['zero-padded', '01 Artist A - Title A\n02 Artist B - Title B\n03 Artist C - Title C'],
    ['single-digit', '1 Artist A - Title A\n2 Artist B - Title B\n3 Artist C - Title C'],
    ['from zero', '00 Artist A - Title A\n01 Artist B - Title B\n02 Artist C - Title C'],
    ['before a start time', '01 00:00 Artist A - Title A\n02 04:30 Artist B - Title B\n03 09:10 Artist C - Title C'],
    ['after a start time', '00:00 01 Artist A - Title A\n04:30 02 Artist B - Title B\n09:10 03 Artist C - Title C'],
  ])('is taken off a %s list', (_, value) => {
    expect(performersAndTitles(value).filter(([performer]) => performer)).toStrictEqual([
      ['Artist A', 'Title A'],
      ['Artist B', 'Title B'],
      ['Artist C', 'Title C'],
    ]);
  });

  test('is taken off a list with 2 headings among 10 tracks', () => {
    const tracks = 'ABCDEFGHIJ'.split('').map((p, i) => `${i + 1} ${p} - X`);
    const value = ['Side A', ...tracks.slice(0, 5), 'Side B', ...tracks.slice(5)].join('\n');
    expect(performers(value)).toStrictEqual(['', 'A', 'B', 'C', 'D', 'E', '', 'F', 'G', 'H', 'I', 'J']);
  });

  // 3 of 5 lines open with a number: under 75%
  test('stays when headings make up too many of the lines', () => {
    const value = 'Side A\n1 Artist A - Title A\n2 Artist B - Title B\nSide B\n3 Artist C - Title C';
    expect(performers(value)).toStrictEqual(['', '1 Artist A', '2 Artist B', '', '3 Artist C']);
  });

  test('is taken off a list of titles only', () => {
    expect(performersAndTitles('1 Song One\n2 Song Two\n3 Song Three')).toStrictEqual([
      ['', 'Song One'],
      ['', 'Song Two'],
      ['', 'Song Three'],
    ]);
  });

  test('is taken off a list of 2 titles', () => {
    expect(performersAndTitles('1 Song One\n2 Song Two')).toStrictEqual([
      ['', 'Song One'],
      ['', 'Song Two'],
    ]);
  });

  test('is taken off 2 non-padded lines (disc 2)', () => {
    expect(performers('13 A - X\n14 B - Y')).toStrictEqual(['A', 'B']);
  });

  // accepted trade-off: 2 of 2 lines open with a bare number, so the paste reads as numbered
  test('is taken off names when both of 2 lines open with a number in sequence', () => {
    expect(performers('1 Giant Leap - My Culture\n2 Unlimited - No Limit')).toStrictEqual(['Giant Leap', 'Unlimited']);
  });

  test('leaves numbering with punctuation to be taken off as before', () => {
    const value = '01. 50 Cent - In Da Club\n02. 2Pac - Changes\n03. Blink-182 - All The Small Things';
    expect(performersAndTitles(value)).toStrictEqual([
      ['50 Cent', 'In Da Club'],
      ['2Pac', 'Changes'],
      ['Blink-182', 'All The Small Things'],
    ]);
  });

  test('leaves "2Pac" and "Blink-182" alone in a numbered list', () => {
    const value = '1 2Pac - Changes\n2 Blink-182 - All The Small Things\n3 50 Cent - In Da Club';
    expect(performersAndTitles(value)).toStrictEqual([
      ['2Pac', 'Changes'],
      ['Blink-182', 'All The Small Things'],
      ['50 Cent', 'In Da Club'],
    ]);
  });
});

describe('Parser.parseTracks', () => {
  test('keeps the index of the line each track came from, blank lines counted', () => {
    const actual = parser.parseTracks('\n0:00 Intro\n  \r\n\nSong\r\n\t\nLast\n');
    expect(actual.map(({ track, title, line }) => [track, title, line])).toStrictEqual([
      [1, 'Intro', 1],
      [2, 'Song', 4],
      [3, 'Last', 6],
    ]);
  });
  test('parseTrackList leaves the line out', () => {
    expect(parser.parseTrackList('\nSong')).toStrictEqual([
      { track: 1, performer: '', title: 'Song', time: '00:00:00' },
    ]);
  });

  test('tells a line without a time from a line at 0:00', () => {
    const actual = parser.parseTracks('0:00 Intro\nNo Time Here\nArtist - Song 3:30');
    expect(actual.map(({ time, hasTime }) => [time, hasTime])).toStrictEqual([
      ['00:00:00', true],
      ['00:00:00', false],
      ['03:30:00', true],
    ]);
  });

  test('marks a time in brackets at the end only when that time is the one in use', () => {
    const lines = [
      'Song (4:38)',
      'Song [4:38]',
      'Song 4:38',
      '#1 00:00 Song (4:38)',
      'Song [0:00] - [4:38]',
      '0:00 A (4:38)',
      '02 – 04:30 Artist – Song (4:38)',
      'Artist – Song (05:00) [Label] (4:38)',
    ];
    const actual = parser.parseTracks(lines.join('\n'));
    expect(actual.map(({ time, timeInBrackets }) => [time, timeInBrackets])).toStrictEqual([
      ['04:38:00', true],
      ['04:38:00', true],
      ['04:38:00', false],
      ['00:00:00', false],
      ['00:00:00', false],
      ['00:00:00', false],
      ['04:30:00', false],
      ['05:00:00', false],
    ]);
  });
});

describe('Parser.parseTimings', () => {
  test('returns no entries when no line has a known format', () => {
    expect(parser.parseTimings('')).toStrictEqual([]);
    expect(parser.parseTimings('no timings here\n1:2')).toStrictEqual([]);
  });
  test('detects the format on the first line and skips lines that do not match', () => {
    const actual = parser.parseTimings('01:00:00\ngarbage\n02:30:15');
    expect(actual).toStrictEqual([
      { mn: 1, sc: 0, fr: 0 },
      { mn: 2, sc: 30, fr: 15 },
    ]);
  });
});

describe('Parser.parseTrackList long lines', () => {
  test('a long line with a long run of spaces is parsed in linear time', () => {
    const line = 'a' + ' '.repeat(100000) + 'x';
    const started = Date.now();
    const [actual] = parser.parseTrackList(line);
    expect(Date.now() - started).toBeLessThan(500);
    expect(actual.time).toBe('00:00:00');
  });

  test('a long line split at an en dash is looked through for start times in linear time', () => {
    const line = '01 – ' + '(1:'.repeat(50000) + ' ' + '[2:'.repeat(50000) + ' x';
    const started = Date.now();
    const [actual] = parser.parseTrackList(line);
    expect(Date.now() - started).toBeLessThan(500);
    expect(actual.time).toBe('00:00:00');
  });

  test('a time glued to a word at the end of the line is not taken off the end', () => {
    const [actual] = parser.parseTrackList('Artist - Track12:30');
    expect(actual).toStrictEqual({ track: 1, performer: 'Artist', title: 'Track12:30', time: '00:00:00' });
  });
});
