import { describe, it, expect } from 'vitest';
import { cueGeneratorFactory } from './cue-generator';
import { cueTimeToDisplay } from './track-time';

describe('cueTimeToDisplay', () => {
  it('drops the frames', () => {
    expect(cueTimeToDisplay('23:55:00')).toBe('23:55');
    expect(cueTimeToDisplay('03:23:74')).toBe('03:23');
  });
  it('keeps minutes past 59 as they are', () => {
    expect(cueTimeToDisplay('112:04:12')).toBe('112:04');
  });
  it("reads the times the generator writes in a track's span", () => {
    const { cue, tracks } = cueGeneratorFactory().createWithDiagnostics({
      performer: 'P',
      title: 'T',
      fileName: 'f.mp3',
      fileType: 'MP3',
      trackList: 'A 00:00\nB 05:12\nC 1:52:04',
      regionsList: '00:00:00\n05:12:00\n112:04:33',
    });
    expect(tracks.map((span) => cueTimeToDisplay(span.time))).toStrictEqual(['00:00', '05:12', '112:04']);
    expect(cue).toContain('INDEX 01 112:04:33');
  });
});
