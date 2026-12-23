import { tokenizeCueLine, type CueToken, type CueTrackSpan } from '@cuegenerator-v2/core';

/**
 * What the cue box renders: the cue's lines with core's tokens, grouped in blocks (the lines before the first track,
 * then each track's TRACK block, from core's track spans). The app only groups what core returns: it parses nothing.
 */

/** One line of the cue: its tokens, and whether a newline follows it (every line but the last). */
export type CueLine = { key: string; tokens: CueToken[]; newline: boolean };
/** A run of the cue's lines: `track` is the index of the track (in core's `tracks`) whose TRACK block it is. */
export type CueBlock = { key: string; track?: number; lines: CueLine[] };

/**
 * Makes the cue's blocks, reusing the line objects of the last call for the lines that did not change: the page's
 * keyed `{#each}` then leaves those lines' elements alone, so typing re-renders only the lines it changed.
 */
export function createCueBlocks(tokenizeLine: (line: string) => CueToken[] = tokenizeCueLine) {
  let previous = new Map<string, CueLine>();
  return (cue: string, tracks: readonly Pick<CueTrackSpan, 'cueStartLine' | 'cueEndLine'>[]): CueBlock[] => {
    const current = new Map<string, CueLine>();
    const texts = cue === '' ? [] : cue.split('\n');
    const block = (key: string, from: number, to: number, track?: number): CueBlock => {
      // a line's key is its text and how many lines of the block had that text before it, so keys stay unique
      const seen = new Map<string, number>();
      const lines: CueLine[] = [];
      for (let i = from; i < to; i++) {
        const text = texts[i];
        const nth = seen.get(text) ?? 0;
        seen.set(text, nth + 1);
        const newline = i < texts.length - 1;
        const key = `${nth}${newline ? '\n' : ''}:${text}`;
        const line = current.get(key) ?? previous.get(key) ?? { key, tokens: tokenizeLine(text), newline };
        current.set(key, line);
        lines.push(line);
      }
      return track === undefined ? { key, lines } : { key, track, lines };
    };
    const blocks: CueBlock[] = [];
    let next = 0;
    tracks.forEach((span, i) => {
      if (span.cueStartLine > next) blocks.push(block(`before-${i}`, next, span.cueStartLine));
      blocks.push(block(`track-${i}`, span.cueStartLine, span.cueEndLine + 1, i));
      next = span.cueEndLine + 1;
    });
    if (next < texts.length) blocks.push(block('after', next, texts.length));
    previous = current;
    return blocks;
  };
}

/** The index of the track (in core's `tracks`) that each tracklist line became; a line that made none has no entry. */
export const tracksBySourceLine = (tracks: readonly Pick<CueTrackSpan, 'sourceLine'>[]): Map<number, number> =>
  new Map(tracks.map((span, i) => [span.sourceLine, i]));

/** The 0-based line of `text` (split on '\n') that the caret at `offset` is on. */
export function lineAtOffset(text: string, offset: number): number {
  let line = 0;
  for (let at = text.indexOf('\n'); at !== -1 && at < offset; at = text.indexOf('\n', at + 1)) line++;
  return line;
}

/**
 * The scrollTop that brings an item into a scrolled box's view by the shortest scroll, or undefined when it is in view
 * already. `item.top` is measured from the top of the box's content; `inset` is what the box keeps clear of its view
 * at the top and bottom (its padding, what floats over it). An item taller than the view shows its top.
 */
export function revealScrollTop(
  box: { scrollTop: number; clientHeight: number },
  item: { top: number; height: number },
  inset: { top: number; bottom: number } = { top: 0, bottom: 0 }
): number | undefined {
  const viewTop = box.scrollTop + inset.top;
  const viewBottom = box.scrollTop + box.clientHeight - inset.bottom;
  const itemBottom = item.top + item.height;
  if (item.top >= viewTop && itemBottom <= viewBottom) return undefined;
  if (item.top < viewTop || item.height > viewBottom - viewTop) return Math.max(0, item.top - inset.top);
  return itemBottom - box.clientHeight + inset.bottom;
}

/**
 * The track the arrow keys light next in the cue: the one after (`1`) or before (`-1`) the track lit, the first or the
 * last track staying put. With none lit, the first block in the view going down, the last going up: wholly in view, or
 * else partly. `blocks` are the TRACK blocks, in order (`track` an index of core's tracks), measured from the top of the
 * box's content as `view` is. Undefined when there is no track.
 */
export function stepTrack(
  lit: number | undefined,
  step: 1 | -1,
  blocks: readonly { track: number; top: number; height: number }[],
  view: { top: number; bottom: number }
): number | undefined {
  if (blocks.length === 0) return undefined;
  if (lit !== undefined) {
    const at = blocks.findIndex(block => block.track === lit);
    if (at !== -1) return blocks[Math.min(blocks.length - 1, Math.max(0, at + step))].track;
  }
  const whole = blocks.filter(block => block.top >= view.top && block.top + block.height <= view.bottom);
  const partly = blocks.filter(block => block.top < view.bottom && block.top + block.height > view.top);
  const seen = whole.length ? whole : partly.length ? partly : blocks;
  return (step === 1 ? seen[0] : seen[seen.length - 1]).track;
}

/**
 * Tells a pointer's moves over a box from the browser's own pointer events where it already was (after a scroll under
 * a still pointer): given each event's client position, true when it is at another place than the last event's. The
 * first event, with no place to compare it with, is no move (a real move sends more events, at new places).
 */
export function createMoveTracker() {
  let last: { x: number; y: number } | undefined;
  return (x: number, y: number): boolean => {
    const moved = last !== undefined && (last.x !== x || last.y !== y);
    last = { x, y };
    return moved;
  };
}
