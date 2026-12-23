import { describe, it, expect } from 'vitest';
import * as core from './index';

describe('public API', () => {
  it('exports the cue generator factory and class', () => {
    expect(
      core.cueGeneratorFactory().create({
        performer: 'P',
        title: 'T',
        fileName: 'f.mp3',
        fileType: 'MP3',
        trackList: 'Song',
        regionsList: '',
      })
    ).toContain('TITLE "Song"');
    expect(core.CueGenerator).toBeDefined();
  });
  it('exports the file types, MP3 first', () => {
    expect(core.fileTypes).toStrictEqual(['MP3', 'AAC', 'AIFF', 'ALAC', 'BINARY', 'FLAC', 'MOTOROLA', 'WAVE']);
    expect(Object.isFrozen(core.fileTypes)).toBe(true);
  });
  it('exports the cue tokenizer', () => {
    expect(core.tokenizeCue('TRACK 01')).toStrictEqual([core.tokenizeCueLine('TRACK 01')]);
  });
  it('exports the display form of a cue time', () => {
    expect(core.cueTimeToDisplay('23:55:00')).toBe('23:55');
  });
  it('exports the number of a track as the cue writes it', () => {
    expect(core.cueTrackNumber(3)).toBe('03');
  });
});

describe('public types', () => {
  it('compile against the contract', () => {
    const props: core.CueProps = {
      performer: 'P',
      title: 'T',
      fileName: 'f.mp3',
      fileType: 'MP3',
      trackList: 'A',
      regionsList: '',
    };
    const warning: core.TimingWarning = 'backwards';
    const source: core.TimingsSource = 'timingsBox';
    const result: { cue: string; diagnostics: core.CueDiagnostics } = core
      .cueGeneratorFactory()
      .createWithDiagnostics(props);
    expect([warning, source, result.diagnostics.durationsConverted]).toStrictEqual(['backwards', 'timingsBox', false]);
  });
  it('give the track map and the cue tokens their types', () => {
    const spans: core.CueTrackSpan[] = core.cueGeneratorFactory().createWithDiagnostics({
      performer: 'P',
      title: 'T',
      fileName: 'f.mp3',
      fileType: 'MP3',
      trackList: '\nA',
      regionsList: '',
    }).tracks;
    const kind: core.CueTokenKind = 'time';
    const tokens: core.CueToken[] = core.tokenizeCueLine('    INDEX 01 00:00:00');
    expect(spans).toStrictEqual([{ track: 1, time: '00:00:00', sourceLine: 1, cueStartLine: 3, cueEndLine: 6 }]);
    expect(tokens.at(-1)).toStrictEqual({ kind, text: '00:00:00' });
  });
});
