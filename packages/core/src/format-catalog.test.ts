import { describe, it, expect } from 'vitest';
import { cueGeneratorFactory } from './index';

// The golden master of every tracklist format the site reads: each entry's input, diagnostics and whole .cue, in
// __golden__/format-catalog.txt. A parser change that changes any output fails here, including formats its author never
// looked at. When the change is intended, run `npx vitest run src/format-catalog.test.ts -u` in packages/core, read the
// diff entry by entry and commit the new file with the change (CI never writes it). Add an entry for every new format.
// Synthetic inputs only: this repo is public, never paste a real saved cue here.
type Entry = { name: string; trackList: string; timings?: string };

const catalog: Entry[] = [
  // start times first
  { name: 'start times at the line start', trackList: '0:00 Intro\n3:45 Song\n1:02:03 Long One' },
  { name: 'numbered start times', trackList: '01. 00:00 Artist A - Title A\n02. 04:30 Artist B - Title B' },
  { name: 'bracketed start times', trackList: '[00:00] A - One\n[04:12] B - Two\n[08:55] C - Three' },
  {
    name: 'a bracketed start time after the numbering (leading space)',
    trackList: '01. [00:00] Song\n02. [18:02] Artist - Title\n03. (25:00) Artist - Title',
  },
  // times at the end of the line
  { name: 'a start time at the end', trackList: 'Wolfbrigade - Living In Vain 0:00\nArtist - Title 3:30' },
  {
    name: 'bracketed times at the end starting at 0:00',
    trackList: 'A - Song [00:00]\nB - Song [04:12]\nC - Song [08:55]',
  },
  { name: 'bracketed h:mm:ss at the end starting at 0:00', trackList: 'A [0:00:00]\nB [0:45:10]\nC [1:30:00]' },
  { name: 'time ranges', trackList: 'Intro 0:00 - 4:38\nSong Two 4:38 - 9:10\nSong Three 9:10 - 13:02' },
  {
    name: 'a bullet or label before the start time, a length at the end',
    trackList: '- 00:00 Song (4:38)\n#1 00:00 Song 4:38\nTrack 1 00:00 Song (4:38)',
  },
  // separators
  {
    name: 'a dash before the hyphen, the start time between them',
    trackList: '01 — 05:00 Artist - Title\nSide A — 06:00 Artist - Title\n#1 — 07:00 Artist - Title',
  },
  {
    name: 'en dash and horizontal bar numbered lists',
    trackList: '01 – 00:00 Artist A – Title A\n02 ― 04:30 Artist B ― Title B',
  },
  { name: 'a time inside the title', trackList: 'Artist - Live At The 9:30 Club\nArtist – Title 2:00 AM Mix' },
  // track lengths
  {
    name: 'Discogs-style lengths (increasing, bracketed)',
    trackList: '1. Artist - One (3:45)\n2. Artist - Two (4:10)\n3. Artist - Three (2:50)',
  },
  { name: 'lengths that go backwards', trackList: 'A - One 3:30\nB - Two 4:10\nC - Three 2:05' },
  {
    name: 'lengths under a Timings box',
    trackList: 'A - One 3:30\nB - Two 4:10\nC - Three 2:05',
    timings: '00:00:00\n03:30:00\n07:40:00',
  },
  {
    name: 'lengths under a filled Timings box that starts with a blank line',
    trackList: 'A - One 3:30\nB - Two 4:10\nC - Three 2:05',
    timings: '\n00:00:00\n03:30:00\n07:40:00',
  },
  {
    name: 'lengths under a filled Timings box that starts with a header',
    trackList: 'A - One 3:30\nB - Two 4:10\nC - Three 2:05',
    timings: 'Name\tStart\n00:00:00\n03:30:00\n07:40:00',
  },
  // numbering
  {
    name: 'a zero-padded list into 10+',
    trackList: Array.from({ length: 12 }, (_, i) => `${String(i + 1).padStart(2, '0')} Artist ${i + 1} - Title`).join(
      '\n'
    ),
  },
  {
    name: 'an unpadded list into 10+',
    trackList: Array.from({ length: 11 }, (_, i) => `${i + 1}. Artist - Title ${i + 1}`).join('\n'),
  },
  { name: 'performers that start with a number', trackList: '50 Cent - In Da Club\n21 Savage - X\nEminem - Y' },
  { name: '"50 Cent" in a zero-padded list', trackList: '01 A - X\n02 50 Cent - Y' },
  // the Timings box formats
  {
    name: 'Timings box: Adobe Audition markers',
    trackList: 'A - One\nB - Two',
    timings: 'Marker 01\t0:00.000\nMarker 02\t3:09.623',
  },
  { name: 'Timings box: Sound Forge', trackList: 'A - One\nB - Two', timings: '00:00:00.00\n00:03:09,46' },
  {
    name: 'Timings box: Audacity labels',
    trackList: 'A - One\nB - Two',
    timings: '0.000000\t0.000000\tOne\n189.623000',
  },
  // the rest
  { name: 'no times at all', trackList: 'A - One\nB - Two' },
  { name: 'CRLF line endings', trackList: '00:00 A - One\r\n03:30 B - Two\r\n' },
  { name: 'blank lines between tracks', trackList: '00:00 One\n\n   \n03:00 Two\n' },
];

const render = ({ name, trackList, timings = '' }: Entry): string => {
  const { cue, diagnostics } = cueGeneratorFactory().createWithDiagnostics({
    performer: 'Global Artist',
    title: 'Album',
    fileName: 'album.mp3',
    fileType: 'MP3',
    trackList,
    regionsList: timings,
  });
  const block = (label: string, text: string) => `${label}:\n${text.replace(/\r/g, '\\r').replace(/^/gm, '  | ')}\n`;
  return (
    `### ${name}\n` +
    block('tracklist', trackList) +
    (timings ? block('timings', timings) : '') +
    `diagnostics: ${JSON.stringify(diagnostics)}\n` +
    block('cue', cue.trimEnd())
  );
};

describe('format catalog', () => {
  it('gives the same diagnostics and .cue for every format as the golden master', async () => {
    await expect(catalog.map(render).join('\n')).toMatchFileSnapshot('./__golden__/format-catalog.txt');
  });
});
