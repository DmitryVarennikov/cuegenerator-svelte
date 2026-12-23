<script module lang="ts">
  import type { CueTrackSpan } from '@cuegenerator-v2/core';
  import { untrack } from 'svelte';
  import { createCueBlocks, createMoveTracker, stepTrack } from '../cue-view';
  import { createRevealGate, createRevealScroll } from '../reveal-scroll';

  const newline = '\n';
</script>

<script lang="ts">
  let {
    cue,
    tracks,
    active,
    reveal = 0,
    onhover,
    paddingBottom,
    describedby,
    element = $bindable()
  }: {
    cue: string;
    tracks: readonly CueTrackSpan[];
    /** the track lit up (an index of `tracks`), from a hover here or in the tracklist, or the tracklist's caret */
    active?: number;
    /**
     * bumped on each interaction with the tracklist (its caret, typed or moved, or the pointer onto another of its
     * lines; never a paste): when the track lit changes with it, its block scrolls into view
     */
    reveal?: number;
    /**
     * the track whose block the pointer is over, or the arrow keys lit (until the pointer moves, here or over the
     * tracklist, or the cue loses focus), or undefined
     */
    onhover: (track: number | undefined) => void;
    /** room kept free at the bottom (the timing warning floats there) */
    paddingBottom?: string;
    /** the id of what describes the cue (the track lit), while there is a cue */
    describedby?: string;
    element?: HTMLDivElement;
  } = $props();

  const blocksOf = createCueBlocks();
  const blocks = $derived(blocksOf(cue, tracks));

  const trackOf = (target: Element | null) => {
    const block = target?.closest<HTMLElement>('[data-track]');
    return block && element?.contains(block) ? Number(block.dataset.track) : undefined;
  };
  // where the pointer last was over the cue (undefined once it left, or the caret took over): a scroll under a still
  // pointer brings another block under it, which lights up in turn
  let pointer: { x: number; y: number } | undefined;
  // whether the arrow keys lit the track, until the pointer moves: a pointer event where it last was (or the first one
  // the cue gets) is the browser's own, after a scroll moved the blocks under it, and leaves the key's track lit
  let keyed = false;
  // the pointer's last place over the cue, kept when it leaves or typing hands over
  const moved = createMoveTracker();
  const onpointerover = (event: PointerEvent) => {
    const at = { x: event.clientX, y: event.clientY };
    if (!moved(at.x, at.y) && keyed) return;
    keyed = false;
    pointer = at;
    onhover(trackOf(event.target as Element));
  };
  const onpointermove = onpointerover;
  const onpointerleave = () => {
    pointer = undefined;
    keyed = false;
    onhover(undefined);
  };
  const onscroll = () => {
    if (pointer) onhover(trackOf(document.elementFromPoint(pointer.x, pointer.y)));
    scroll.onscroll();
  };
  /** Typing in the tracklist: its caret takes over, and the pointer here lights nothing until it moves again. */
  export function releasePointer() {
    pointer = undefined;
    keyed = false;
    onhover(undefined);
  }
  /**
   * The pointer moved outside the cue (over the tracklist): it ends a track the arrow keys lit, as a move over the cue
   * does. True when it did
   */
  export function releaseKeys(): boolean {
    if (!keyed) return false;
    keyed = false;
    onhover(undefined);
    return true;
  }

  // Ctrl/Cmd+A selects the cue only, as in a text field, not the whole page; by the key's place too (`code`), for a
  // layout whose A key types another letter (ф, α), as a text field does. A Latin letter there (AZERTY's A key types
  // q) is that letter's shortcut, not this one
  const isSelectAll = ({ key, code }: KeyboardEvent) =>
    key.toLowerCase() === 'a' || (code === 'KeyA' && !/^[a-z]$/i.test(key));
  const onkeydown = (event: KeyboardEvent) => {
    const step = stepOf(event);
    if (step && stepByKey(event, step)) return;
    // ArrowDown or ArrowUp past the last or the first track scrolls the cue natively: a reveal under way ends at its
    // target first, and the key's scroll goes on from there (stopped on the way, it would leave the lit block part
    // hidden). Any other key stops a reveal where the box is, as the user's input does
    if (step) scroll.finish();
    else scroll.userScrolls();
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || !isSelectAll(event)) return;
    event.preventDefault();
    window.getSelection()?.selectAllChildren(event.currentTarget as HTMLElement);
  };

  // ArrowDown and ArrowUp step through the TRACK blocks (from the track lit, or the first or last in view), each lit
  // here and in the tracklist and brought into view in both, as a hover does; past the first or the last track they
  // scroll the cue, as the other keys (Page Up/Down, Home, End, Space) do, so its header and its end stay in reach, the
  // track still lit. The key's track stays lit until the pointer moves (over the cue or the tracklist), or the cue
  // loses focus
  const stepOf = (event: KeyboardEvent): 1 | -1 | 0 =>
    event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      ? 0
      : event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowUp'
          ? -1
          : 0;
  const stepByKey = (event: KeyboardEvent, step: 1 | -1): boolean => {
    if (!element) return false;
    const style = getComputedStyle(element);
    const top = scroll.viewTop(element) + parseFloat(style.paddingTop);
    const view = {
      top,
      bottom: top + element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
    };
    const trackBlocks = [...element.querySelectorAll<HTMLElement>('[data-track]')].map(block => ({
      track: Number(block.dataset.track),
      top: block.offsetTop,
      height: block.offsetHeight
    }));
    const track = stepTrack(active, step, trackBlocks, view);
    if (track === undefined || track === active) return false;
    event.preventDefault();
    // the pointer lights nothing more until it moves (the scroll to come would bring another block under it)
    keyed = true;
    pointer = undefined;
    onhover(track);
    revealBlock(track);
    return true;
  };
  // leaving the cue ends a track the keys lit, as a hover ending does
  const onblur = () => {
    releaseKeys();
  };

  // a copy from inside the cue is the cue's own text, character for character: the browser's own copy text matches it
  // but for what it rewrites on the way to the clipboard (a non-breaking space as a space, CRLF newlines on Windows)
  // (Range.toString() is the text of the nodes, never of their layout)
  const oncopy = (event: ClipboardEvent) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !event.clipboardData) return;
    const box = event.currentTarget as HTMLElement;
    const ranges = Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i));
    if (!ranges.every(range => box.contains(range.commonAncestorContainer))) return;
    event.clipboardData.setData('text/plain', ranges.map(range => range.toString()).join(''));
    event.preventDefault();
  };

  // lit from the tracklist: bring the block into view, by the shortest scroll of the cue's own box (never the page),
  // measured from where a reveal's scroll under way is going (reveal-scroll.ts). Only when the track lit changed in the
  // same update as a new request; `active` is an index: after an edit (new `tracks`) the same index can be another
  // track, so new tracks count as a change too
  const scroll = createRevealScroll(() => element);
  const revealGate = createRevealGate();
  $effect(() => {
    const now = active;
    if (revealGate(reveal, [now, tracks])) untrack(() => revealBlock(now));
  });
  function revealBlock(track: number | undefined) {
    if (track === undefined || !element) return;
    const block = element.querySelector<HTMLElement>(`[data-track="${track}"]`);
    if (!block) return;
    const style = getComputedStyle(element);
    scroll.reveal(
      { top: block.offsetTop, height: block.offsetHeight },
      { top: parseFloat(style.paddingTop), bottom: parseFloat(style.paddingBottom) }
    );
  }
</script>

<!-- the cue as text, coloured by core's tokens. Every value is a text node (never markup): the cue holds what the
     user typed. A focusable, named region: a screen reader reads its lines as plain text, and the keyboard scrolls it -->
<!-- a box that scrolls must take keyboard focus (to scroll it, and select or copy its text); its listeners only light
     a track up (on hover, or by ArrowUp/ArrowDown) and keep Ctrl/Cmd+A and copy to the cue's own text -->
<!-- a known trade-off for the colours: the region has no caret, so from the keyboard only the whole cue can be selected
     (Ctrl/Cmd+A), or taken with Copy; the read-only textarea it replaced let Shift+arrows select a range -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  id="cue"
  bind:this={element}
  role="region"
  aria-labelledby="cue-label"
  aria-describedby={cue ? describedby : 'cue-empty-hint'}
  tabindex="0"
  style:padding-bottom={paddingBottom}
  {onpointerover}
  {onpointermove}
  {onpointerleave}
  {onscroll}
  onscrollend={scroll.onscrollend}
  onwheel={scroll.userScrolls}
  onpointerdown={scroll.userScrolls}
  ontouchstart={scroll.userScrolls}
  {onkeydown}
  {onblur}
  {oncopy}
>
  <!-- no whitespace between the tags: the box shows its text nodes as they are, newlines included. Only those newlines
       break the lines: every element inside is inline (a block is an inline-block, its lines plain spans), so the
       browser's own text of a selection (a drag, the primary selection, Selection.toString) is the cue's, with no line
       break added for an element's box. A block's last newline goes after it, in the outer text, to start the next
       block's row -->
  <!-- prettier-ignore -->
  <div class="cue-text">{#each blocks as block (block.key)}<span class={['block', { linked: block.track !== undefined && block.track === active }]} data-track={block.track}>{#each block.lines as line, j (line.key)}<span class="line">{#each line.tokens as token, i (i)}{#if token.kind === 'plain'}{token.text}{:else}<span class="tok-{token.kind}">{token.text}</span>{/if}{/each}{#if line.newline && j < block.lines.length - 1}{newline}{/if}</span>{/each}</span>{#if block.lines.at(-1)?.newline}{newline}{/if}{/each}</div>
</div>

<style>
  /* the box's look is the form's (form.svelte: the read-only surface, the border, the type); here, what is inside it */
  .cue-text {
    /* as wide as the longest line, at least the box: a lit block's tint runs the whole width, scrolled or not */
    width: max-content;
    min-width: 100%;
    padding: 0.5rem 0;
    /* no strut of its own: each row is as tall as the block on it, and the mark at the end as tall as itself */
    line-height: 0;
  }
  /* one row of the box per block, started by the newline before it; as wide as the box, so its tint and edge run the
     whole width */
  .block {
    display: inline-block;
    vertical-align: top;
    box-sizing: border-box;
    min-width: 100%;
    padding: 0 0.625rem;
    transition: background-color var(--duration-state) var(--ease-out);
  }
  .line {
    line-height: var(--line-height-mono);
  }
  /* the cue's last line when empty (the cue ends with its newline): a 1px mark after that newline, so the browser
     counts it in a selection's text (Chromium drops a final newline that nothing visible follows) */
  .line:empty {
    display: inline-block;
    vertical-align: top;
    height: 1px;
  }
  .block.linked {
    background-color: var(--color-linked);
    box-shadow: inset 3px 0 0 var(--color-linked-edge);
  }
  .tok-keyword {
    color: var(--color-cue-keyword);
  }
  .tok-string,
  .tok-number {
    color: var(--color-cue-value);
  }
  .tok-time {
    color: var(--color-cue-time);
  }
</style>
