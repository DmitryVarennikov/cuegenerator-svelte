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
