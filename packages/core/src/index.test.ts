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
});
