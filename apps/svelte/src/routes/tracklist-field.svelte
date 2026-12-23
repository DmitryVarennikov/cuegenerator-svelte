<script module lang="ts">
  import { untrack } from 'svelte';
  import { createMoveTracker, lineAtOffset } from '../cue-view';
  import { createRevealGate, createRevealScroll } from '../reveal-scroll';
</script>

<script lang="ts">
  let {
    value = $bindable(''),
    placeholder,
    litLine,
    reveal = 0,
    onpointerline,
    onpointermoved,
    oncaretline,
    ontype,
    describedby
  }: {
    value?: string;
    placeholder?: string;
    /** the tracklist line to light up (its track is lit), or undefined */
    litLine?: number;
    /**
     * bumped on each hover over the cue that lit another track: when the line lit changes with it, it scrolls into view
     */
    reveal?: number;
    /**
     * the line under the pointer (blank lines too), also after a scroll under a still pointer; undefined when the
     * pointer leaves, or a key or an edit hands over to the caret (until the pointer moves again)
     */
    onpointerline: (line: number | undefined) => void;
    /** the pointer moved over the field (never a scroll under a still pointer, nor the browser's event for one) */
    onpointermoved?: () => void;
    /**
     * the line the caret is on, or undefined when the field loses focus; `reveal` is false for a paste, whose caret
     * lights its track but must not scroll the cue
     */
    oncaretline: (line: number | undefined, reveal: boolean) => void;
    /** a key or an edit in the field: the caret takes over from the pointer, here and over the cue */
    ontype?: () => void;
    /** the id of what describes the field (the track lit) */
    describedby?: string;
  } = $props();

  let textarea: HTMLTextAreaElement | undefined = $state();
  let backdrop: HTMLDivElement | undefined = $state();
  // the backdrop leaves out the textarea's vertical scrollbar, so its lines wrap at the same width as the text's
  let scrollbar = $state(0);

  // one element per line of the text (blank lines counted), behind the textarea's own text, laid out as it is
  const lines = $derived(value.split('\n'));

  const syncScroll = () => {
    if (textarea && backdrop) backdrop.scrollTop = textarea.scrollTop;
  };
  // where the pointer last was over the field (undefined once it left, or the caret took over)
  let pointer: { x: number; y: number } | undefined;
  // the pointer's last place over the field, kept when it leaves or typing hands over: a pointer event there (or the
  // first one the field gets) is the browser's own, after a scroll under a still pointer, and no move
  const moved = createMoveTracker();
  const onscroll = () => {
    syncScroll();
    // a scroll under a still pointer (the wheel) brings another line under it
    if (pointer) onpointerline(lineAtY(pointer.y));
    scroll.onscroll();
  };
  const measure = () => {
    if (!textarea) return;
    const style = getComputedStyle(textarea);
    const borders = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    scrollbar = Math.max(0, textarea.offsetWidth - textarea.clientWidth - borders);
    syncScroll();
  };
  $effect(() => {
    if (!textarea) return;
    const observer = new ResizeObserver(measure);
    observer.observe(textarea);
    return () => observer.disconnect();
  });
  // the text's height decides the scrollbar; the backdrop has rendered the new lines by now
  $effect(() => {
    void lines;
    measure();
  });

  /** The line whose box the pointer's height falls in: a binary search of the backdrop's line boxes. */
  const lineAtY = (y: number): number | undefined => {
    const boxes = backdrop?.children;
    if (!boxes?.length) return undefined;
    let low = 0;
    let high = boxes.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      const { top, bottom } = boxes[mid].getBoundingClientRect();
      if (y < top) high = mid - 1;
      else if (y >= bottom) low = mid + 1;
      else return mid;
    }
    return undefined;
  };
  const onpointermove = (event: PointerEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
    if (moved(pointer.x, pointer.y)) onpointermoved?.();
    onpointerline(lineAtY(event.clientY));
  };
  const onpointerleave = () => {
    pointer = undefined;
    onpointerline(undefined);
  };
  // the caret's line, last reported (undefined while the field has no focus)
  let caretAt: number | undefined;
  /** The line of the caret: the moving end of a selection (Shift+arrows, a drag), not where it started. */
  const caretLine = (ta: HTMLTextAreaElement) =>
    lineAtOffset(ta.value, ta.selectionDirection === 'backward' ? ta.selectionStart : ta.selectionEnd);
  const caret = (reveal = true) => {
    if (!textarea) return;
    caretAt = caretLine(textarea);
    oncaretline(caretAt, reveal);
  };
  // the caret moved (a key, held or not, a click, a drag): its track follows at once, and only when its line changed
  const follow = () => {
    if (!textarea || document.activeElement !== textarea) return;
    if (caretLine(textarea) !== caretAt) caret();
  };
  $effect(() => {
    document.addEventListener('selectionchange', follow);
    return () => document.removeEventListener('selectionchange', follow);
  });
  // typing: the caret lights its track, not a line the pointer was left on
  const handOver = () => {
    pointer = undefined;
    onpointerline(undefined);
    ontype?.();
  };
  // for a browser that fires no selectionchange for a text field: a key, a click or a drag has moved the caret by the
  // next frame
  const followNextFrame = () => requestAnimationFrame(follow);
  const onkeydown = () => {
    scroll.userScrolls();
    handOver();
    followNextFrame();
  };
  const oninput = (event: Event) => {
    handOver();
    const { inputType } = event as InputEvent;
    caret(inputType !== 'insertFromPaste' && inputType !== 'insertFromDrop');
  };

  // lit from the cue: bring the line into view, by the shortest scroll of the textarea (the backdrop follows), as the
  // cue does (reveal-scroll.ts): measured from where a reveal's scroll under way is going, and only when the line lit
  // changed in the same update as a new request
  const scroll = createRevealScroll(() => textarea);
  const revealGate = createRevealGate();
  $effect(() => {
    const now = litLine;
    if (revealGate(reveal, [now])) untrack(() => revealLine(now));
  });
  function revealLine(lit: number | undefined) {
    if (lit === undefined || !textarea || !backdrop) return;
    const line = backdrop.children[lit] as HTMLElement | undefined;
    if (!line) return;
    const style = getComputedStyle(textarea);
    scroll.reveal(
      { top: line.offsetTop, height: line.offsetHeight },
      { top: parseFloat(style.paddingTop), bottom: parseFloat(style.paddingBottom) }
    );
  }
</script>

<div class="tracklist-field">
  <!-- decoration: the text is the textarea's; the backdrop only tints a line behind it -->
  <!-- prettier-ignore -->
  <div class="backdrop" bind:this={backdrop} aria-hidden="true" style:right={`${scrollbar}px`}>{#each lines as line, i (i)}<span class={['source-line', { linked: i === litLine }]}>{line || '\u200b'}</span>{/each}</div>
  <textarea
    name="trackList"
    id="trackList"
    autocomplete="off"
    aria-describedby={describedby}
    {placeholder}
    bind:this={textarea}
    bind:value
    {onscroll}
    onscrollend={scroll.onscrollend}
    onwheel={scroll.userScrolls}
    onpointerdown={scroll.userScrolls}
    ontouchstart={scroll.userScrolls}
    {onpointermove}
    {onpointerleave}
    {onkeydown}
    onpointerup={followNextFrame}
    onselect={followNextFrame}
    {oninput}
    onfocus={() => caret()}
    onblur={() => {
      caretAt = undefined;
      oncaretline(undefined, false);
    }}></textarea>
</div>

<style>
  /* the textarea over its backdrop: the same box, type and wrapping, so each backdrop line sits behind its text line */
  .tracklist-field {
    position: relative;
    min-width: 0;
    min-height: 0;
  }
  .backdrop,
  textarea {
    box-sizing: border-box;
    margin: 0;
    padding: 0.5rem 0.625rem;
    border: 1px solid transparent;
    border-radius: var(--radius);
    font-family: var(--font-mono);
    font-size: var(--font-size-mono);
    line-height: var(--line-height-mono);
    /* a textarea's own wrapping */
    white-space: pre-wrap;
    overflow-wrap: break-word;
    tab-size: 8;
  }
  .backdrop {
    position: absolute;
    inset: 0;
    overflow: hidden;
    color: transparent;
    background-color: var(--color-surface);
    pointer-events: none;
    user-select: none;
  }
  .source-line {
    display: block;
    /* the tint reaches the box's edges, as the cue's does */
    margin: 0 -0.625rem;
    padding: 0 0.625rem;
  }
  .source-line.linked {
    background-color: var(--color-linked);
    box-shadow: inset 3px 0 0 var(--color-linked-edge);
  }
  textarea {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    min-width: 0;
    background-color: transparent;
    color: var(--color-text-on-surface);
    border-color: var(--color-border-on-surface);
    resize: none;
  }
  textarea::placeholder {
    color: var(--color-placeholder);
    opacity: 1;
  }
  textarea:focus-visible {
    outline-offset: 1px;
  }
  /* 16px on narrow screens (iOS zooms into a field with smaller text), the backdrop with it */
  @media (max-width: 760px) {
    .backdrop,
    textarea {
      font-size: var(--font-size-body);
    }
    textarea {
      height: 12em;
    }
  }
</style>
