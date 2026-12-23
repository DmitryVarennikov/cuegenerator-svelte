import { describe, expect, it, vi } from 'vitest';
import { cueGeneratorFactory, tokenizeCueLine } from '@cuegenerator-v2/core';
import {
  createCueBlocks,
  createMoveTracker,
  lineAtOffset,
  revealScrollTop,
  stepTrack,
  tracksBySourceLine
} from './cue-view';

const generator = cueGeneratorFactory();
const make = (trackList: string) =>
  generator.createWithDiagnostics({
    performer: 'Various',
    title: 'Live',
    fileName: 'mix.mp3',
    fileType: 'MP3',
    trackList,
    regionsList: ''
  });

/** The text the blocks render: every token, and a newline after each line that has one. */
const textOf = (blocks: ReturnType<ReturnType<typeof createCueBlocks>>) =>
  blocks
    .flatMap(b => b.lines)
    .map(line => line.tokens.map(t => t.text).join('') + (line.newline ? '\n' : ''))
    .join('');

describe('createCueBlocks', () => {
  it('renders exactly the cue: its lines, its newlines, with core’s tokens', () => {
    const { cue, tracks } = make('Kerala 00:00\n\nBaby 05:12\n<img src=x onerror=alert(1)> 09:00');
    const blocks = createCueBlocks()(cue, tracks);
    expect(textOf(blocks)).toBe(cue);
    const lines = blocks.flatMap(b => b.lines);
    expect(lines.map(l => l.tokens)).toEqual(cue.split('\n').map(tokenizeCueLine));
    // the last line (the cue ends with a newline) has none after it
    expect(lines.at(-1)).toMatchObject({ newline: false, tokens: [] });
  });

  it('groups the lines: the header, then one block per TRACK block, then the rest', () => {
    const { cue, tracks } = make('Kerala 00:00\n\nBaby 05:12');
    const blocks = createCueBlocks()(cue, tracks);
    const texts = cue.split('\n');
    expect(blocks.map(b => [b.key, b.track])).toEqual([
      ['before-0', undefined],
      ['track-0', 0],
      ['track-1', 1],
      ['after', undefined]
    ]);
    expect(blocks[1].lines).toHaveLength(tracks[0].cueEndLine - tracks[0].cueStartLine + 1);
    expect(blocks[1].lines[0].tokens.map(t => t.text).join('')).toBe(texts[tracks[0].cueStartLine]);
    expect(blocks[2].lines[0].tokens[1]).toEqual({ kind: 'keyword', text: 'TRACK' });
    expect('track' in blocks[0]).toBe(false);
  });

  it('is one block when there are no tracks, and none for no cue', () => {
    const { cue, tracks } = make('');
    expect(createCueBlocks()(cue, tracks).map(b => b.key)).toEqual(['after']);
    expect(createCueBlocks()('', [])).toEqual([]);
  });

  it('keeps a block between tracks that are not next to each other', () => {
    const blocks = createCueBlocks()('A\nB\nC\nD', [
      { cueStartLine: 0, cueEndLine: 0 },
      { cueStartLine: 2, cueEndLine: 3 }
    ]);
    expect(blocks.map(b => b.key)).toEqual(['track-0', 'before-1', 'track-1']);
  });

  it('gives each line of a block its own key, the same text included', () => {
    const blocks = createCueBlocks()('X\nX\nX', []);
    const keys = blocks[0].lines.map(l => l.key);
    expect(new Set(keys).size).toBe(3);
  });

  it('reuses the line objects (and tokens) of the lines that did not change', () => {
    const tokenize = vi.fn(tokenizeCueLine);
    const blocksOf = createCueBlocks(tokenize);
    const before = make('Kerala 00:00\nBaby 05:12\nRatio 09:47');
    const first = blocksOf(before.cue, before.tracks);
    const calls = tokenize.mock.calls.length;

    const after = make('Kerala 00:00\nBaby (edit) 05:12\nRatio 09:47');
    const second = blocksOf(after.cue, after.tracks);
    // only the changed TITLE line was tokenized again
    expect(tokenize.mock.calls.length - calls).toBe(1);
    expect(second[1].lines).toEqual(first[1].lines);
    second[1].lines.forEach((line, i) => expect(line).toBe(first[1].lines[i]));
    second[3].lines.forEach((line, i) => expect(line).toBe(first[3].lines[i]));
    expect(second[2].lines.filter((line, i) => line !== first[2].lines[i])).toHaveLength(1);
  });

  it('keeps no line it no longer shows', () => {
    const tokenize = vi.fn(tokenizeCueLine);
    const blocksOf = createCueBlocks(tokenize);
    blocksOf('A\nB', []);
    blocksOf('C', []);
    blocksOf('A\nB', []);
    expect(tokenize.mock.calls.map(([line]) => line)).toEqual(['A', 'B', 'C', 'A', 'B']);
  });
});

describe('tracksBySourceLine', () => {
  it('maps each tracklist line that made a track to that track, blank lines to none', () => {
    const { tracks } = make('Kerala 00:00\n\nBaby 05:12');
    const map = tracksBySourceLine(tracks);
    expect(map.get(0)).toBe(0);
    expect(map.get(1)).toBeUndefined();
    expect(map.get(2)).toBe(1);
  });
});

describe('lineAtOffset', () => {
  it('counts the newlines before the caret', () => {
    const text = 'ab\n\ncd';
    expect([0, 1, 2, 3, 4, 5, 6].map(offset => lineAtOffset(text, offset))).toEqual([0, 0, 0, 1, 2, 2, 2]);
    expect(lineAtOffset('', 0)).toBe(0);
  });
});

describe('revealScrollTop', () => {
  const box = { scrollTop: 100, clientHeight: 200 };
  it('leaves an item in view where it is', () => {
    expect(revealScrollTop(box, { top: 100, height: 50 })).toBeUndefined();
    expect(revealScrollTop(box, { top: 250, height: 50 })).toBeUndefined();
  });
  it('scrolls up to an item above the view, down to one below it, by the least', () => {
    expect(revealScrollTop(box, { top: 40, height: 50 })).toBe(40);
    expect(revealScrollTop(box, { top: 280, height: 50 })).toBe(130);
  });
  it('keeps the insets clear: padding, a warning floating over the bottom', () => {
    const inset = { top: 8, bottom: 60 };
    expect(revealScrollTop(box, { top: 104, height: 20 }, inset)).toBe(96);
    expect(revealScrollTop(box, { top: 230, height: 20 }, inset)).toBe(110);
    expect(revealScrollTop(box, { top: 110, height: 20 }, inset)).toBeUndefined();
  });
  it('shows the top of an item taller than the view, never past the top', () => {
    expect(revealScrollTop(box, { top: 150, height: 400 })).toBe(150);
    expect(revealScrollTop(box, { top: 4, height: 20 }, { top: 8, bottom: 0 })).toBe(0);
  });
});

describe('stepTrack', () => {
  // five blocks 100px tall from 50px down (a header above them); the view shows 120 to 380
  const blocks = [0, 1, 2, 3, 4].map(track => ({ track, top: 50 + track * 100, height: 100 }));
  const view = { top: 120, bottom: 380 };

  it('steps from the lit track, down and up', () => {
    expect(stepTrack(2, 1, blocks, view)).toBe(3);
    expect(stepTrack(2, -1, blocks, view)).toBe(1);
  });
  it('stays on the first and the last track', () => {
    expect(stepTrack(0, -1, blocks, view)).toBe(0);
    expect(stepTrack(4, 1, blocks, view)).toBe(4);
  });
  it('with none lit, takes the first block wholly in view going down, the last going up', () => {
    // blocks 1 (150-250) and 2 (250-350) are wholly in view
    expect(stepTrack(undefined, 1, blocks, view)).toBe(1);
    expect(stepTrack(undefined, -1, blocks, view)).toBe(2);
  });
  it('with no block wholly in view, takes one partly in view', () => {
    const tall = [0, 1].map(track => ({ track, top: track * 500, height: 500 }));
    expect(stepTrack(undefined, 1, tall, { top: 400, bottom: 600 })).toBe(0);
    expect(stepTrack(undefined, -1, tall, { top: 400, bottom: 600 })).toBe(1);
  });
  it('with no block in view at all, takes the first or the last', () => {
    expect(stepTrack(undefined, 1, blocks, { top: 0, bottom: 40 })).toBe(0);
    expect(stepTrack(undefined, -1, blocks, { top: 0, bottom: 40 })).toBe(4);
  });
  it('a lit track with no block (gone in an edit) counts as none lit', () => {
    expect(stepTrack(9, 1, blocks, view)).toBe(1);
  });
  it('gives nothing without tracks', () => {
    expect(stepTrack(undefined, 1, [], view)).toBeUndefined();
    expect(stepTrack(1, -1, [], view)).toBeUndefined();
  });
});

describe('createMoveTracker', () => {
  it('takes an event at another place than the last one as a move, one at the same place as none', () => {
    const moved = createMoveTracker();
    moved(10, 20);
    expect(moved(10, 20)).toBe(false);
    expect(moved(11, 20)).toBe(true);
    expect(moved(11, 21)).toBe(true);
    expect(moved(11, 21)).toBe(false);
  });
  it('takes the first event, with nothing to compare it with, as no move', () => {
    expect(createMoveTracker()(10, 20)).toBe(false);
  });
});
