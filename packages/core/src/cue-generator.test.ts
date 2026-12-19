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
      trackList: '01 Red Black and Blue',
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
