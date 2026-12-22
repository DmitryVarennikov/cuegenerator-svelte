<script module lang="ts">
  import type { CueTrackSpan } from '@cuegenerator-v2/core';
  import { untrack } from 'svelte';
  import { createCueBlocks, revealScrollTop } from '../cue-view';

  const newline = '\n';
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
</script>

<script lang="ts">
  let {
    cue,
    tracks,
    active,
    reveal = 0,
    onhover,
    paddingBottom,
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
    /** the track whose block the pointer is over, or undefined */
    onhover: (track: number | undefined) => void;
    /** room kept free at the bottom (the timing warning floats there) */
    paddingBottom?: string;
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
  const onpointerover = (event: PointerEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
    onhover(trackOf(event.target as Element));
  };
  const onpointermove = onpointerover;
  const onpointerleave = () => {
    pointer = undefined;
    onhover(undefined);
  };
  const onscroll = () => {
    if (pointer) onhover(trackOf(document.elementFromPoint(pointer.x, pointer.y)));
    // a reveal's smooth scroll only ever closes in on its target: farther from it, the box was scrolled by someone else
    if (heading === undefined || !element) return;
    const left = Math.abs(element.scrollTop - heading);
    if (left > toGo + 1) heading = undefined;
    else toGo = left;
  };
  /** Typing in the tracklist: its caret takes over, and the pointer here lights nothing until it moves again. */
  export function releasePointer() {
    pointer = undefined;
    onhover(undefined);
  }

  // Ctrl/Cmd+A selects the cue only, as in a text field, not the whole page; by the key's place too (`code`), for a
  // layout whose A key types another letter (ф, α), as a text field does. A Latin letter there (AZERTY's A key types
  // q) is that letter's shortcut, not this one
  const isSelectAll = ({ key, code }: KeyboardEvent) =>
    key.toLowerCase() === 'a' || (code === 'KeyA' && !/^[a-z]$/i.test(key));
  const onkeydown = (event: KeyboardEvent) => {
    userScrolls();
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || !isSelectAll(event)) return;
    event.preventDefault();
    window.getSelection()?.selectAllChildren(event.currentTarget as HTMLElement);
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

  // lit from the tracklist: bring the block into view, by the shortest scroll of the cue's own box (never the page).
  // Only when the track lit changed in the same update as a new request: what is lit changing for any other reason (a
  // hover here ending, a paste) leaves the box where the user put it. `active` is an index: after an edit (new
  // `tracks`) the same index can be another track, so new tracks count as a change too
  let settled: number | undefined;
  let settledTracks: readonly CueTrackSpan[] | undefined;
  let handled = 0;
  $effect(() => {
    const now = active;
    if (reveal !== handled && (now !== settled || tracks !== settledTracks)) untrack(() => revealBlock(now));
    handled = reveal;
    settled = now;
    settledTracks = tracks;
  });
  // where a smooth scroll to a block lit before is taking the box, until it gets there: the next reveal is measured
  // from there, not from the box's scrollTop on the way (which also lags behind the scroll under load). A block in
  // view at that moment would else be left alone, and the scroll still under way would carry it out of view. Kept only
  // where the browser tells the scroll's end (`scrollend`), and dropped when the user scrolls the box. A `scrollend`
  // short of the target may be a replaced scroll's, with this one still on its way: the target goes only once the box
  // stays put (this scroll cut short by one the box hears no input for: a script, find in page)
  let heading: number | undefined;
  // how far the box was from `heading` at its last scroll (counted from the first scroll on: the box's scrollTop lags,
  // and a scroll replaced in another direction may still move it on for a frame)
  let toGo = Infinity;
  const onscrollend = () => {
    const box = element;
    const target = heading;
    if (target === undefined || !box) return;
    const at = box.scrollTop;
    if (Math.abs(at - Math.min(target, box.scrollHeight - box.clientHeight)) < 1) heading = undefined;
    else
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (heading === target && box.scrollTop === at) heading = undefined;
        })
      );
  };
  // the user scrolls the box (the wheel, a key, the scrollbar, a touch): a reveal's scroll still under way gives way to
  // theirs (Chromium would carry on with it after the wheel or a scrollbar click), and its target goes with it
  const userScrolls = () => {
    if (heading === undefined || !element) return;
    heading = undefined;
    element.scrollTo({ top: element.scrollTop, behavior: 'instant' });
  };
  function revealBlock(track: number | undefined) {
    if (track === undefined || !element) return;
    const block = element.querySelector<HTMLElement>(`[data-track="${track}"]`);
    if (!block) return;
    const style = getComputedStyle(element);
    const top = revealScrollTop(
      { scrollTop: heading ?? element.scrollTop, clientHeight: element.clientHeight },
      { top: block.offsetTop, height: block.offsetHeight },
      { top: parseFloat(style.paddingTop), bottom: parseFloat(style.paddingBottom) }
    );
    if (top === undefined) return;
    // under a pixel away there is nothing to animate (and no scroll, so no end): an instant scroll still ends any
    // smooth one under way
    const smooth = !reducedMotion() && Math.abs(top - element.scrollTop) >= 1;
    heading = smooth && 'onscrollend' in element ? top : undefined;
    toGo = Infinity;
    element.scrollTo({ top, behavior: smooth ? 'smooth' : 'instant' });
  }
</script>

<!-- the cue as text, coloured by core's tokens. Every value is a text node (never markup): the cue holds what the
     user typed. A focusable, named region: a screen reader reads its lines as plain text, and the keyboard scrolls it -->
<!-- a box that scrolls must take keyboard focus (to scroll it, and select or copy its text); its listeners only light
     a track up on hover and keep Ctrl/Cmd+A and copy to the cue's own text -->
<!-- a known trade-off for the colours: the region has no caret, so from the keyboard only the whole cue can be selected
     (Ctrl/Cmd+A), or taken with Copy; the read-only textarea it replaced let Shift+arrows select a range -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  id="cue"
  bind:this={element}
  role="region"
  aria-labelledby="cue-label"
  aria-describedby={cue ? undefined : 'cue-empty-hint'}
  tabindex="0"
  style:padding-bottom={paddingBottom}
  {onpointerover}
  {onpointermove}
  {onpointerleave}
  {onscroll}
  {onscrollend}
  onwheel={userScrolls}
  onpointerdown={userScrolls}
  ontouchstart={userScrolls}
  {onkeydown}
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
