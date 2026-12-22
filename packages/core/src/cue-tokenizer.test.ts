import { describe, it, expect } from 'vitest';
import { cueGeneratorFactory } from './cue-generator';
import { tokenizeCue, tokenizeCueLine } from './cue-tokenizer';
import type { CueToken } from './cue-tokenizer';

const kinds = (tokens: CueToken[]) => tokens.map(({ kind, text }) => [kind, text]);

describe('tokenizeCueLine', () => {
  it.each([
    [
      'PERFORMER "Global Artist"',
      [
        ['keyword', 'PERFORMER'],
        ['plain', ' '],
        ['string', '"Global Artist"'],
      ],
    ],
    [
      'FILE "album.mp3" MP3',
      [
        ['keyword', 'FILE'],
        ['plain', ' '],
        ['string', '"album.mp3"'],
        ['plain', ' '],
        ['keyword', 'MP3'],
      ],
    ],
    [
      '  TRACK 01 AUDIO',
      [
        ['plain', '  '],
        ['keyword', 'TRACK'],
        ['plain', ' '],
        ['number', '01'],
        ['plain', ' '],
        ['keyword', 'AUDIO'],
      ],
    ],
    [
      '    INDEX 01 120:10:01',
      [
        ['plain', '    '],
        ['keyword', 'INDEX'],
        ['plain', ' '],
        ['number', '01'],
        ['plain', ' '],
        ['time', '120:10:01'],
      ],
    ],
    [
      'REM GENRE "Electronic"',
      [
        ['keyword', 'REM'],
        ['plain', ' GENRE '],
        ['string', '"Electronic"'],
      ],
    ],
  ])('splits %j', (line, expected) => {
    expect(kinds(tokenizeCueLine(line))).toStrictEqual(expected);
  });

  it.each(['WAVE', 'AIFF', 'BINARY', 'MOTOROLA', 'FLAC', 'AAC', 'ALAC', 'MP3'])('reads the file type %s', (type) => {
    expect(tokenizeCueLine(`FILE "a" ${type}`).at(-1)).toStrictEqual({ kind: 'keyword', text: type });
  });

  it('reads keywords in upper case only, and only as whole words', () => {
    expect(kinds(tokenizeCueLine('track TRACKS'))).toStrictEqual([['plain', 'track TRACKS']]);
  });

  it('keeps a keyword, a time or a number inside quotes in the string', () => {
    expect(kinds(tokenizeCueLine('TITLE "TRACK 01 at 00:00:00"'))).toStrictEqual([
      ['keyword', 'TITLE'],
      ['plain', ' '],
      ['string', '"TRACK 01 at 00:00:00"'],
    ]);
  });

  it('takes an empty quoted value as a string', () => {
    expect(kinds(tokenizeCueLine('TITLE ""'))).toStrictEqual([
      ['keyword', 'TITLE'],
      ['plain', ' '],
      ['string', '""'],
    ]);
  });

  it('takes everything from the first quote to the last as one string', () => {
    // a global performer typed with quotes of its own, on the header line and on a TRACK block
    expect(kinds(tokenizeCueLine('PERFORMER "Guns "N" Roses"'))).toStrictEqual([
      ['keyword', 'PERFORMER'],
      ['plain', ' '],
      ['string', '"Guns "N" Roses"'],
    ]);
    expect(kinds(tokenizeCueLine('    PERFORMER "Guns "N" Roses"'))).toStrictEqual([
      ['plain', '    '],
      ['keyword', 'PERFORMER'],
      ['plain', ' '],
      ['string', '"Guns "N" Roses"'],
    ]);
    // a keyword or a time inside a quoted title stays in the string
    expect(kinds(tokenizeCueLine('TITLE "The "TRACK" 01:02:03 Album"'))).toStrictEqual([
      ['keyword', 'TITLE'],
      ['plain', ' '],
      ['string', '"The "TRACK" 01:02:03 Album"'],
    ]);
    // what follows the last quote is tokenized again
    expect(kinds(tokenizeCueLine('FILE "a "b" c.mp3" MP3'))).toStrictEqual([
      ['keyword', 'FILE'],
      ['plain', ' '],
      ['string', '"a "b" c.mp3"'],
      ['plain', ' '],
      ['keyword', 'MP3'],
    ]);
  });

  it('leaves a single quote without its closing one plain', () => {
    expect(kinds(tokenizeCueLine('"open'))).toStrictEqual([['plain', '"open']]);
    expect(kinds(tokenizeCueLine('TITLE "open 01'))).toStrictEqual([
      ['keyword', 'TITLE'],
      ['plain', ' "open '],
      ['number', '01'],
    ]);
  });

  it('tokenizes a cue whose header values carry quotes, every line joining back', () => {
    const cue = cueGeneratorFactory().create({
      performer: 'Guns "N" Roses',
      title: 'The "TRACK" 01:02:03 Album',
      fileName: 'a "b" c.mp3',
      fileType: 'MP3',
      trackList: 'Song\nArtist - Other',
      regionsList: '',
    });
    const lines = tokenizeCue(cue);
    expect(lines.map((tokens) => tokens.map(({ text }) => text).join(''))).toStrictEqual(cue.split('\n'));
    expect(lines.map((tokens) => tokens.filter(({ kind }) => kind === 'string').map(({ text }) => text))).toStrictEqual(
      [
        ['"Guns "N" Roses"'],
        ['"The "TRACK" 01:02:03 Album"'],
        ['"a "b" c.mp3"'],
        [],
        ['"Guns "N" Roses"'],
        ['"Song"'],
        [],
        [],
        ['"Artist"'],
        ['"Other"'],
        [],
        [],
      ]
    );
  });

  it('leaves what is no time or number plain', () => {
    expect(kinds(tokenizeCueLine('1:00 00:00:0 0a 12'))).toStrictEqual([
      ['plain', '1:00 00:00:0 0a '],
      ['number', '12'],
    ]);
  });

  it('gives no token for an empty line', () => {
    expect(tokenizeCueLine('')).toStrictEqual([]);
  });

  it.each(['\tTRACK\t01  AUDIO ', '  INDEX 01 00:00:00\r', 'TITLE "x" "y" z', ' " " "', 'ünïcode "ß" 01'])(
    'joins back into %j',
    (line) => {
      expect(
        tokenizeCueLine(line)
          .map(({ text }) => text)
          .join('')
      ).toBe(line);
    }
  );
});

describe('tokenizeCue', () => {
  it('gives the tokens of each line of the cue, in order', () => {
    const cue = cueGeneratorFactory().create({
      performer: 'Global',
      title: 'Album',
      fileName: 'album.mp3',
      fileType: 'WAVE',
      trackList: '\n2:00 A - "One"\n\n5:00 B',
      regionsList: '',
    });
    const lines = tokenizeCue(cue);
    expect(lines).toHaveLength(cue.split('\n').length);
    expect(lines.map((tokens) => tokens.map(({ text }) => text).join(''))).toStrictEqual(cue.split('\n'));
    expect(lines.map((tokens) => tokens.filter(({ kind }) => kind !== 'plain').map(({ kind }) => kind))).toStrictEqual([
      ['keyword', 'string'],
      ['keyword', 'string'],
      ['keyword', 'string', 'keyword'],
      ['keyword', 'number', 'keyword'],
      ['keyword', 'string'],
      ['keyword', 'string'],
      ['keyword', 'number', 'time'],
      ['keyword', 'number', 'time'],
      ['keyword', 'number', 'keyword'],
      ['keyword', 'string'],
      ['keyword', 'string'],
      ['keyword', 'number', 'time'],
      [],
    ]);
  });

  it('gives one empty line for an empty cue', () => {
    expect(tokenizeCue('')).toStrictEqual([[]]);
  });
});
