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

  it('leaves a quote without its closing one plain', () => {
    // a global performer with a quote of its own: PERFORMER "a"b"
    expect(kinds(tokenizeCueLine('PERFORMER "a"b"'))).toStrictEqual([
      ['keyword', 'PERFORMER'],
      ['plain', ' '],
      ['string', '"a"'],
      ['plain', 'b"'],
    ]);
    expect(kinds(tokenizeCueLine('"open'))).toStrictEqual([['plain', '"open']]);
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
