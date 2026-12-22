import { describe, expect, it } from 'vitest';
import { cueGeneratorFactory } from '@cuegenerator-v2/core';
import { trackSummary } from './track-summary';

describe('trackSummary', () => {
  it('is empty without tracks', () => {
    expect(trackSummary([])).toBe('');
  });
  it('is "1 track" for one', () => {
    expect(trackSummary([{ time: '05:00:00' }])).toBe('1 track');
  });
  it("counts the tracks and gives the last one's start", () => {
    expect(trackSummary([{ time: '00:00:00' }, { time: '05:12:00' }, { time: '112:04:33' }])).toBe(
      '3 tracks · last at 112:04'
    );
  });
  it("reads core's tracks, not the cue text", () => {
    const { tracks } = cueGeneratorFactory().createWithDiagnostics({
      performer: 'Bonobo',
      title: 'Live',
      fileName: 'mix.mp3',
      fileType: 'MP3',
      trackList: '01. Bonobo – Kerala 00:00\n02. Four Tet – Baby 05:12\n03. Floating Points – Ratio 23:55',
      regionsList: ''
    });
    expect(trackSummary(tracks)).toBe('3 tracks · last at 23:55');
  });
});
