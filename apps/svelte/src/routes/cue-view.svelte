<script module lang="ts">
  import type { CueTrackSpan } from '@cuegenerator-v2/core';
  import { createCueBlocks, revealScrollTop } from '../cue-view';

  const newline = '\n';
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
</script>

<script lang="ts">
  let {
    cue,
    tracks,
    active,
    reveal = false,
    onhover,
    paddingBottom,
    element = $bindable()
  }: {
    cue: string;
    tracks: readonly CueTrackSpan[];
    /** the track lit up (an index of `tracks`), from a hover here or in the tracklist, or the tracklist's caret */
    active?: number;
    /** scroll the active track's block into view: it was lit from the tracklist */
    reveal?: boolean;
    /** the track whose block the pointer is over, or undefined */
    onhover: (track: number | undefined) => void;
    /** room kept free at the bottom (the timing warning floats there) */
    paddingBottom?: string;
    element?: HTMLDivElement;
  } = $props();

  const blocksOf = createCueBlocks();
  const blocks = $derived(blocksOf(cue, tracks));

  const onpointerover = (event: PointerEvent) => {
    const block = (event.target as Element).closest<HTMLElement>('[data-track]');
    onhover(block ? Number(block.dataset.track) : undefined);
  };

  // Ctrl/Cmd+A selects the cue only, as in a text field, not the whole page
  const onkeydown = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'a') return;
    event.preventDefault();
    window.getSelection()?.selectAllChildren(event.currentTarget as HTMLElement);
  };

  // a copy from inside the cue is the cue's own text: its characters and newlines, whatever the browser would make of
  // the line elements (Range.toString() is the text of the nodes, never of their layout)
  const oncopy = (event: ClipboardEvent) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !event.clipboardData) return;
    const box = event.currentTarget as HTMLElement;
    const ranges = Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i));
    if (!ranges.every(range => box.contains(range.commonAncestorContainer))) return;
    event.clipboardData.setData('text/plain', ranges.map(range => range.toString()).join(''));
    event.preventDefault();
  };

  // lit from the tracklist: bring the block into view, by the shortest scroll of the cue's own box (never the page)
  $effect(() => {
    if (active === undefined || !reveal || !element) return;
    const block = element.querySelector<HTMLElement>(`[data-track="${active}"]`);
    if (!block) return;
    const style = getComputedStyle(element);
    const top = revealScrollTop(
      element,
      { top: block.offsetTop, height: block.offsetHeight },
      { top: parseFloat(style.paddingTop), bottom: parseFloat(style.paddingBottom) }
    );
    if (top !== undefined) element.scrollTo({ top, behavior: reducedMotion() ? 'instant' : 'smooth' });
  });
</script>

<!-- the cue as text, coloured by core's tokens. Every value is a text node (never markup): the cue holds what the
     user typed. A focusable, named region: a screen reader reads its lines as plain text, and the keyboard scrolls it -->
<!-- a box that scrolls must take keyboard focus (to scroll it, and select or copy its text); its listeners only light
     a track up on hover and keep Ctrl/Cmd+A and copy to the cue's own text -->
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
  onpointerleave={() => onhover(undefined)}
  {onkeydown}
  {oncopy}
>
  <!-- no whitespace between the tags: the box shows (and copies) its text nodes as they are, newlines included -->
  <!-- prettier-ignore -->
  <div class="cue-text">{#each blocks as block (block.key)}<span class={['block', { linked: block.track !== undefined && block.track === active }]} data-track={block.track}>{#each block.lines as line (line.key)}<span class="line">{#each line.tokens as token, i (i)}{#if token.kind === 'plain'}{token.text}{:else}<span class="tok-{token.kind}">{token.text}</span>{/if}{/each}{#if line.newline}{newline}{/if}</span>{/each}</span>{/each}</div>
</div>

<style>
  /* the box's look is the form's (form.svelte: the read-only surface, the border, the type); here, what is inside it */
  .cue-text {
    /* as wide as the longest line, at least the box: a lit block's tint runs the whole width, scrolled or not */
    width: max-content;
    min-width: 100%;
    padding: 0.5rem 0;
  }
  .block,
  .line {
    display: block;
  }
  .line {
    padding: 0 0.625rem;
    /* an empty line (a newline only) keeps its height */
    min-height: calc(var(--line-height-mono) * 1em);
  }
  .line:empty {
    min-height: 0;
  }
  .block {
    transition: background-color var(--duration-state) var(--ease-out);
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
