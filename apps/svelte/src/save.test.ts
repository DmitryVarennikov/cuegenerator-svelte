import { describe, it, expect } from 'vitest';
import { buildCounterPayload, isResave } from './save';
import type { CueState } from './types';

const input = {
  performer: 'Kreator',
  title: 'Outcast',
  fileName: 'outcast.aac',
  fileType: 'AAC',
  trackList: 'Forever\nPhobia',
  regionsList: '00:00:00\n03:23:00'
};
const cue = 'PERFORMER "Kreator"\nTITLE "Outcast"\nFILE "outcast.aac" AAC\n';
const cueState: CueState = { input, output: { cue } };

describe('isResave', () => {
  it('is not a re-save when nothing was saved before', () => {
    expect(isResave(cueState, undefined)).toBe(false);
  });
  it('is a re-save when the cue equals the last saved one', () => {
    expect(isResave(cueState, { input: { ...input }, output: { cue } })).toBe(true);
  });
  it('is a re-save when only input that does not change the cue differs', () => {
    expect(isResave(cueState, { input: { ...input, trackList: input.trackList + '\n' }, output: { cue } })).toBe(true);
  });
  it('is not a re-save when the cue differs from the last saved one', () => {
    expect(isResave(cueState, { input, output: { cue: cue.replace('Outcast', 'Endorama') } })).toBe(false);
  });
});

describe('buildCounterPayload', () => {
  it('sends the cue, its input, the clientId and the appVersion', () => {
    expect(buildCounterPayload(cueState, { clientId: 'client-id', appVersion: 'abc1234' })).toEqual({
      ...input,
      cue,
      clientId: 'client-id',
      appVersion: 'abc1234'
    });
  });
  it('leaves out a missing clientId and appVersion', () => {
    const payload = buildCounterPayload(cueState, {});
    expect(payload).toEqual({ ...input, cue });
    expect(Object.keys(payload)).not.toContain('clientId');
    expect(Object.keys(payload)).not.toContain('appVersion');
  });
  it('sends the diagnostics of the cue', () => {
    const diagnostics = { timingWarning: 'missing', durationsConverted: false, timingsSource: 'none' } as const;
    const payload = buildCounterPayload({ input, output: { cue, diagnostics } }, { appVersion: 'dev' });
    expect(payload).toEqual({ ...input, cue, appVersion: 'dev', diagnostics });
  });
});
