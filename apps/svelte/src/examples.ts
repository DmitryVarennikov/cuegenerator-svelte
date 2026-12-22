import type { CueInputState } from './types';

/**
 * The empty form's examples: each field's placeholder shows the kind of value it takes, so the format needs no help
 * page. They are real input: `examples.test.ts` checks that core reads them as shown.
 */
export const placeholders = {
  performer: 'e.g. Bonobo',
  title: 'e.g. Live at Glastonbury',
  fileName: 'e.g. mix.mp3',
  // one track a line, its start time at the end
  trackList: '01. Bonobo – Kerala 00:00\n02. Four Tet – Baby 05:12\n03. Floating Points – Ratio 09:47',
  // an Audacity label export: start, end and label, tab-separated, in seconds
  regionsList: '0.000000\t0.000000\t1\n312.000000\t312.000000\t2\n587.000000\t587.000000\t3'
} as const;

/** The input of the dimmed example cue the empty output shows: two tracks, to keep it short. */
export const exampleCueInput: CueInputState = {
  performer: 'Bonobo',
  title: 'Live at Glastonbury',
  fileName: 'mix.mp3',
  fileType: 'MP3',
  trackList: placeholders.trackList.split('\n').slice(0, 2).join('\n'),
  regionsList: ''
};
