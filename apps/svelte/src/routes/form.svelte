<script module lang="ts">
  import type { Snippet } from 'svelte';
  import { cueGeneratorFactory, fileTypes } from '@cuegenerator-v2/core';
  import { cueStore } from '../stores';
  import type { CueInputState } from '../types';
  import { exampleCueInput, placeholders } from '../examples';
  import { linkedTrackDescription, trackSummary } from '../track-summary';
  import { tracksBySourceLine } from '../cue-view';
  import OutputHeader from './output-header.svelte';
  import TimingWarning from './timing-warning.svelte';
  import CueView from './cue-view.svelte';
  import TracklistField from './tracklist-field.svelte';

  const cueGenerator = cueGeneratorFactory();
  const exampleCue = cueGenerator.create(exampleCueInput);
</script>

<script lang="ts">
  // the initial values; the inputs below edit them in place. `restore` goes above the fields (the Restore button)
  let {
    performer = '',
    title = '',
    fileName = '',
    fileType = fileTypes[0],
    trackList = '',
    regionsList = '',
    restore
  }: Partial<CueInputState> & { restore?: Snippet } = $props();

  const output = $derived(
    cueGenerator.createWithDiagnostics({ performer, title, fileName, fileType, trackList, regionsList })
  );
  const cue = $derived(output.cue);
  const diagnostics = $derived(output.diagnostics);
  // shown in the output header only: the store, and so the saved cue, keeps the cue and its diagnostics only
  const summary = $derived(trackSummary(output.tracks));

  // a tracklist line and its TRACK block light up together: from a hover over either side, or the tracklist's caret.
  // A hover over the cue wins, then the pointer over the tracklist (a blank line there lights nothing), then the caret
  const trackAtLine = $derived(tracksBySourceLine(output.tracks));
  let cueHover: number | undefined = $state();
  let listPointerLine: number | undefined = $state();
  let caretLine: number | undefined = $state();
  const listLine = $derived(listPointerLine ?? caretLine);
  const active = $derived(cueHover ?? (listLine === undefined ? undefined : trackAtLine.get(listLine)));
  const litLine = $derived(active === undefined ? undefined : output.tracks[active]?.sourceLine);
  // describes the tracklist and the cue (aria-describedby): read with either when it gets focus, never announced as it
  // changes (not a live region: the pointer and the keys change it often)
  const linkedTrack = $derived(linkedTrackDescription(active === undefined ? undefined : output.tracks[active]));
  // each side scrolls to what is lit only when an interaction on the other side lit it: these count those interactions
  // (the tracklist's caret, typed or moved but not pasted, and its pointer onto another line; a hover onto another
  // block). A hover ending, or a paste, changes what is lit without asking either side to scroll
  let revealInCue = $state(0);
  let revealInList = $state(0);
  const onpointerline = (line: number | undefined) => {
    if (line === listPointerLine) return;
    listPointerLine = line;
    if (line !== undefined) revealInCue++;
  };
  const oncaretline = (line: number | undefined, reveal: boolean) => {
    caretLine = line;
    if (reveal) revealInCue++;
  };
  const onhover = (track: number | undefined) => {
    if (track === cueHover) return;
    cueHover = track;
    if (track !== undefined) revealInList++;
  };
  // typing in the tracklist: its caret takes over from the pointer over the cue too
  let cueView: ReturnType<typeof CueView> | undefined = $state();
  // the pointer moving over the tracklist ends a track the arrow keys lit in the cue: the line under it lights up, and
  // its block comes into view (the line may be the one the pointer already lit, under the key's track)
  const onpointermoved = () => {
    if (cueView?.releaseKeys()) revealInCue++;
  };

  $effect(() => {
    cueStore.set({
      input: { performer, title, fileName, fileType, trackList, regionsList },
      output: { cue, diagnostics }
    });
  });

  // the timing warning floats over the bottom of the cue: the cue's box stays put, and its text gets that much more
  // room at the bottom, so its last lines can still be scrolled clear of the warning
  let warningHeight = $state(0);
  // ...and it keeps clear of the cue's scrollbars: inset by their gutters, which come and go with the cue's length,
  // its longest line and the box's size (0 with overlay scrollbars, where the slot lets the pointer through instead)
  let cueBox: HTMLDivElement | undefined = $state();
  let gutter = $state({ right: 0, bottom: 0 });
  const measureGutter = (box: HTMLElement) => {
    const style = getComputedStyle(box);
    const borderX = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    const borderY = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    const right = Math.max(0, box.offsetWidth - box.clientWidth - borderX);
    const bottom = Math.max(0, box.offsetHeight - box.clientHeight - borderY);
    if (right !== gutter.right || bottom !== gutter.bottom) gutter = { right, bottom };
  };
  $effect(() => {
    if (!cueBox) return;
    const box = cueBox;
    const observer = new ResizeObserver(() => measureGutter(box));
    observer.observe(box);
    return () => observer.disconnect();
  });
  // the scrollbars also change with the cue and the room left for the warning
  $effect(() => {
    void cue;
    void warningHeight;
    if (cueBox) measureGutter(cueBox);
  });
</script>

<div class="container">
  <section class="panel panel-left">
    <div class="toolbar">{@render restore?.()}</div>
    <label for="performer">Performer:</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input
      type="text"
      name="performer"
      id="performer"
      autocomplete="off"
      autofocus={true}
      placeholder={placeholders.performer}
      bind:value={performer}
    />
    <label for="title">Title:</label>
    <input type="text" name="title" id="title" autocomplete="off" placeholder={placeholders.title} bind:value={title} />
    <label for="fileName">File name:</label>
    <input
      type="text"
      name="fileName"
      id="fileName"
      autocomplete="off"
      placeholder={placeholders.fileName}
      bind:value={fileName}
    />
    <label for="fileType">File type:</label>
    <select name="fileType" id="fileType" bind:value={fileType}>
      {#each fileTypes as fileType (fileType)}
        <option value={fileType}>{fileType}</option>
      {/each}
    </select>
    <label for="trackList">Tracklist:</label>
    <TracklistField
      bind:value={trackList}
      placeholder={placeholders.trackList}
      {litLine}
      reveal={revealInList}
      {onpointerline}
      {onpointermoved}
      {oncaretline}
      describedby="linked-track"
      ontype={() => cueView?.releasePointer()}
    />
    <label for="regionsList">Timings: <sup><a target="_blank" href="/help">Help</a></sup></label>
    <textarea
      name="regionsList"
      id="regionsList"
      autocomplete="off"
      placeholder={placeholders.regionsList}
      bind:value={regionsList}></textarea>
  </section>
  <section class="panel panel-right">
    <OutputHeader {summary} />
    <div class="output-body">
      <CueView
        bind:this={cueView}
        bind:element={cueBox}
        {cue}
        tracks={output.tracks}
        {active}
        reveal={revealInCue}
        {onhover}
        describedby="linked-track"
        paddingBottom={warningHeight ? `calc(${warningHeight}px + 0.5rem)` : undefined}
      />
      <!-- text, never markup: the track's number and time only -->
      <span id="linked-track" class="visually-hidden">{linkedTrack}</span>
      {#if !cue}
        <!-- the empty cue: what to do, and a dimmed example of what comes out (decorative: not the cue's text) -->
        <div class="empty" data-testid="cue-empty">
          <p id="cue-empty-hint">Paste a tracklist to get its cue here.</p>
          <pre aria-hidden="true">{exampleCue}</pre>
        </div>
      {/if}
      <div
        class="warning-slot"
        bind:clientHeight={warningHeight}
        style:right={`calc(0.5rem + ${gutter.right}px)`}
        style:bottom={`calc(0.5rem + ${gutter.bottom}px)`}
      >
        <TimingWarning
          timingWarning={diagnostics?.timingWarning ?? 'none'}
          durationsConverted={diagnostics?.durationsConverted ?? false}
        />
      </div>
    </div>
  </section>
</div>

<style>
  /* the form and the cue side by side, filling the page's height: the Tracklist and the cue take what is left and
     scroll inside */
  .container {
    flex: 1 1 0;
    min-height: 0;
    margin-top: 1.5rem;
    display: grid;
    gap: 1.5rem;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .panel {
    display: grid;
    row-gap: 0.5rem;
    min-height: 0;
  }
  .panel-left {
    grid-template-columns: 100px minmax(0, 1fr);
    /* the toolbar, four fields, the Tracklist (the rest, at least a few lines), the Timings */
    grid-template-rows: auto repeat(4, auto) minmax(6rem, 1fr) auto;
  }
  /* the row above the fields, level with the cue's header: the quiet Restore button */
  .toolbar {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    min-height: var(--control-height);
  }
  /* the columns are as wide as each other: where the cue's header is too narrow for its copy status beside the actions
     (output-header.svelte, the same 31rem), it adds a line under them; the toolbar keeps the same room under its row,
     so the fields still start level with the cue */
  .panel-left {
    container-type: inline-size;
  }
  @media (min-width: 761px) {
    @container (width < 31rem) {
      .toolbar {
        padding-bottom: calc(0.25rem + 1.25 * var(--font-size-small));
      }
    }
  }
  .panel-right {
    grid-template-rows: auto minmax(0, 1fr);
  }
  /* labels support the fields: smaller and quieter, on the fields' first line */
  label {
    color: var(--color-text-secondary);
    font-size: var(--font-size-label);
    line-height: var(--control-height);
  }
  input,
  select,
  textarea,
  .output-body :global(#cue) {
    box-sizing: border-box;
    min-width: 0;
    margin: 0;
    background-color: var(--color-surface);
    color: var(--color-text-on-surface);
    border: 1px solid var(--color-border-on-surface);
    border-radius: var(--radius);
    resize: none;
  }
  /* an example of the value, dimmer than a value */
  ::placeholder {
    color: var(--color-placeholder);
    opacity: 1;
  }
  input,
  select {
    height: var(--control-height);
    padding: 0 0.625rem;
  }
  select {
    appearance: none;
    padding-right: 2rem;
    cursor: pointer;
    /* a chevron in the ink colour, drawn by two gradients */
    background-image:
      linear-gradient(45deg, transparent 50%, var(--color-text-on-surface) 50%),
      linear-gradient(135deg, var(--color-text-on-surface) 50%, transparent 50%);
    background-position:
      calc(100% - 1rem) 50%,
      calc(100% - 0.6875rem) 50%;
    background-size: 0.3125rem 0.3125rem;
    background-repeat: no-repeat;
  }
  textarea,
  .output-body :global(#cue) {
    font-family: var(--font-mono);
    font-size: var(--font-size-mono);
    line-height: var(--line-height-mono);
  }
  textarea {
    padding: 0.5rem 0.625rem;
  }
  #regionsList {
    height: 10em;
    /* an exported timings file is tab-separated: narrower stops keep its columns on a phone's line */
    tab-size: 4;
  }
  label sup {
    font-size: 0.75em;
    line-height: 0;
    margin-left: 0.125rem;
  }
  /* the rows are 0.5rem apart: a ring 1px off the field stays clear of the next one */
  select:focus-visible,
  textarea:focus-visible,
  input:focus-visible,
  .output-body :global(#cue:focus-visible) {
    outline-offset: 1px;
  }
  /* the cue, and what floats over it: the empty state and the timing warning */
  .output-body {
    position: relative;
    min-height: 0;
  }
  /* read-only by its look: a step below the fields' cream, and the arrow cursor, not the text cursor */
  .output-body :global(#cue) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    background-color: var(--color-surface-readonly);
    cursor: default;
    /* a cue line never wraps: the box scrolls sideways instead */
    white-space: pre;
    overflow-wrap: normal;
    overflow: auto;
  }
  .empty {
    position: absolute;
    inset: 1px;
    padding: 0.5rem 0.625rem;
    overflow: hidden;
    pointer-events: none;
    user-select: none;
    color: var(--color-text-on-surface-secondary);
  }
  .empty p {
    margin: 0 0 0.75rem;
    font-size: var(--font-size-label);
  }
  .empty pre {
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--font-size-mono);
    line-height: var(--line-height-mono);
    opacity: 0.55;
  }
  /* inset by the scrollbars' gutters (set inline); the pointer goes through to the cue but on the warning's link, so
     the cue still scrolls, by wheel or by dragging, under the warning */
  .warning-slot {
    position: absolute;
    right: 0.5rem;
    bottom: 0.5rem;
    left: 0.5rem;
    pointer-events: none;
  }
  /* one column on narrow screens: the form first, the cue after it; the page scrolls */
  @media (max-width: 760px) {
    .container {
      flex: none;
      grid-template-columns: minmax(0, 1fr);
    }
    .panel-left {
      grid-template-columns: 100px minmax(0, 1fr);
      grid-template-rows: none;
    }
    /* 16px: iOS zooms into a field with smaller text on focus */
    textarea,
    .output-body :global(#cue) {
      font-size: var(--font-size-body);
    }
    .output-body {
      height: 24em;
    }
  }
</style>
