<script module lang="ts">
  import { cueGeneratorFactory, fileTypes } from '@cuegenerator-v2/core';
  import { cueStore } from '../stores';
  import type { CueInputState } from '../types';
  import TimingWarning from './timing-warning.svelte';

  const cueGenerator = cueGeneratorFactory();
</script>

<script lang="ts">
  // the initial values; the inputs below edit them in place
  let {
    performer = '',
    title = '',
    fileName = '',
    fileType = fileTypes[0],
    trackList = '',
    regionsList = ''
  }: Partial<CueInputState> = $props();

  const output = $derived(
    cueGenerator.createWithDiagnostics({ performer, title, fileName, fileType, trackList, regionsList })
  );
  const cue = $derived(output.cue);
  const diagnostics = $derived(output.diagnostics);

  $effect(() => {
    cueStore.set({
      input: { performer, title, fileName, fileType, trackList, regionsList },
      output: { cue, diagnostics }
    });
  });
</script>

<div class="container">
  <section class="panel panel-left">
    <label for="performer">Performer:</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input type="text" name="performer" id="performer" autocomplete="off" autofocus={true} bind:value={performer} />
    <label for="title">Title:</label>
    <input type="text" name="title" id="title" autocomplete="off" bind:value={title} />
    <label for="fileName">File name:</label>
    <input type="text" name="fileName" id="fileName" autocomplete="off" bind:value={fileName} />
    <label for="fileType">File type:</label>
    <select name="fileType" id="fileType" bind:value={fileType}>
      {#each fileTypes as fileType (fileType)}
        <option value={fileType}>{fileType}</option>
      {/each}
    </select>
    <label for="trackList">Tracklist:</label>
    <textarea name="trackList" id="trackList" autocomplete="off" bind:value={trackList}></textarea>
    <label for="regionsList">Timings: <sup><a target="_blank" href="/help">Help</a></sup></label>
    <textarea name="regionsList" id="regionsList" autocomplete="off" bind:value={regionsList}></textarea>
  </section>
  <section class="panel panel-right">
    <TimingWarning
      timingWarning={diagnostics?.timingWarning ?? 'none'}
      durationsConverted={diagnostics?.durationsConverted ?? false}
    />
    <textarea id="cue" readonly wrap="off" value={cue}></textarea>
  </section>
</div>

<style>
  .container {
    margin-top: 1.5rem;
    display: grid;
    gap: 1.5rem;
    grid-template-columns: 1fr 1fr;
    height: 100%;
  }
  .panel {
    display: grid;
  }
  .panel-left {
    grid-template-columns: 100px 1fr;
    grid-template-rows: repeat(4, auto) 1fr auto;
    row-gap: 0.5rem;
  }
  .panel-right {
    grid-template-rows: auto 1fr;
  }
  /* labels support the fields: smaller and quieter, on the fields' first line */
  label {
    color: var(--color-text-secondary);
    font-size: var(--font-size-label);
    line-height: var(--control-height);
  }
  input,
  select,
  textarea {
    box-sizing: border-box;
    min-width: 0;
    margin: 0;
    background-color: var(--color-surface);
    color: var(--color-text-on-surface);
    border: 1px solid var(--color-border-on-surface);
    border-radius: var(--radius);
    resize: none;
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
  textarea {
    padding: 0.5rem 0.625rem;
    font-family: var(--font-mono);
    font-size: var(--font-size-mono);
    line-height: var(--line-height-mono);
  }
  #regionsList {
    height: 10em;
  }
  label sup {
    font-size: 0.75em;
    line-height: 0;
    margin-left: 0.125rem;
  }
  /* the rows are 0.5rem apart: a ring 1px off the field stays clear of the next one */
  select:focus-visible,
  textarea:focus-visible,
  input:focus-visible {
    outline-offset: 1px;
  }
  #cue {
    background-image: url(/images/read-only.gif);
    background-position: 50%;
    background-repeat: no-repeat;
    /* a cue line never wraps: the box scrolls sideways instead */
    white-space: pre;
    overflow-wrap: normal;
    overflow-x: auto;
  }
  /* one column on narrow screens: the form first, the cue after it */
  @media (max-width: 760px) {
    .container {
      grid-template-columns: minmax(0, 1fr);
      height: auto;
    }
    .panel-left {
      grid-template-columns: 100px minmax(0, 1fr);
    }
    /* 16px: iOS zooms into a field with smaller text on focus */
    textarea {
      font-size: var(--font-size-body);
    }
    #trackList {
      height: 12em;
    }
    #cue {
      height: 24em;
    }
  }
</style>
