import { describe, expect, it } from 'vitest';
import { cueGeneratorFactory } from '@cuegenerator-v2/core';
import { exampleCueInput, placeholders } from './examples';

const generator = cueGeneratorFactory();
const input = { performer: '', title: '', fileName: '', fileType: 'MP3', trackList: '', regionsList: '' };

describe('the placeholders teach input that core reads as shown', () => {
  it('the Tracklist example: one track a line, with its start time', () => {
    const { cue, tracks, diagnostics } = generator.createWithDiagnostics({
      ...input,
      trackList: placeholders.trackList
    });
    expect(tracks.map(track => track.time)).toEqual(['00:00:00', '05:12:00', '09:47:00']);
    expect(diagnostics.timingWarning).toBe('none');
    expect(cue).toContain('PERFORMER "Bonobo"\n    TITLE "Kerala"');
    expect(cue).toContain('PERFORMER "Four Tet"\n    TITLE "Baby"');
  });

  it('the Timings example: the same start times, from an Audacity label export', () => {
    const { tracks, diagnostics } = generator.createWithDiagnostics({
      ...input,
      trackList: 'Kerala\nBaby\nRatio',
      regionsList: placeholders.regionsList
    });
    expect(diagnostics.timingsSource).toBe('timingsBox');
    expect(tracks.map(track => track.time)).toEqual(['00:00:00', '05:12:00', '09:47:00']);
  });

  it('the example cue is a short cue of two tracks', () => {
    const { cue, tracks } = generator.createWithDiagnostics(exampleCueInput);
    expect(tracks).toHaveLength(2);
    expect(cue).toMatch(/^PERFORMER "Bonobo"\nTITLE "Live at Glastonbury"\nFILE "mix.mp3" MP3\n/);
  });
});
